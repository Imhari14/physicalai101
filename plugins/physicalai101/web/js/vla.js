// The small vision-language-action model: two pictures + a sentence + joint angles in, the next 1.6 seconds of movement out.
import { COLORS } from './sim.js';
export const wordsOf = (text) => text.toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean);
export class VLA {
  static async load(url = '/models/so101-tiny-vla') {
    const v = new VLA(), [info, bytes] = await Promise.all([fetch(url + '.json').then((r) => r.json()), fetch(url + '.onnx').then((r) => { if (!r.ok) throw new Error('The model file is missing.'); return r.arrayBuffer(); })]);
    v.info = info; v.bytes = bytes.byteLength; v.ix = new Map(info.words.map((w, i) => [w, i])); v.wait = new Map(); v.n = 0;
    v.worker = new Worker('/js/vla-worker.js', { type: 'module' }); v.worker.onmessage = ({ data }) => { const p = v.wait.get(data.id); v.wait.delete(data.id); data.error ? p.no(new Error(data.error)) : p.ok(data); }; v.worker.onerror = (e) => { for (const p of v.wait.values()) p.no(new Error(e.message || 'The model stopped.')); v.wait.clear(); };
    await v.ask({ load: bytes }, [bytes]); return v;
  }
  ask(m, move = []) { const id = ++this.n; return new Promise((ok, no) => { this.wait.set(id, { ok, no }); this.worker.postMessage({ ...m, id }, move); }); }
  /** Words the model has never seen are marked, not hidden. */
  read(text) { const w = wordsOf(text).slice(0, this.info.length); return { words: w.map((t) => ({ t, known: this.ix.has(t) })), ids: [...w.map((t) => this.ix.get(t) ?? 1), ...Array(this.info.length).fill(0)].slice(0, this.info.length) }; }
  run(px, ids, joints) { return this.ask({ px: px.slice(), words: ids, joints }); }
}
/** What the sentence asks for, used only to score the result. The model never gets this. */
export function meaning(text) { const w = wordsOf(text), c = COLORS.filter((x) => w.includes(x)); return c.length === 1 ? { color: c[0], skill: w.some((x) => ['circle', 'ring', 'target', 'goal'].includes(x)) ? 'place' : 'lift' } : null; }

/** Lets the model drive the arm: look, plan 1.6 s, follow the plan, look again before it runs out. */
export class Pilot {
  constructor(sim, eyes, vla) { this.sim = sim; this.eyes = eyes; this.vla = vla; this.every = 15; this.live = true; this.stop(); }
  start(text) { this.said = this.vla.read(text); this.plans = []; this.t = 0; this.next = 0; this.on = true; this.run = (this.run || 0) + 1; this.sim.program = null; this.last = null; this.blind = null; }
  stop() { this.on = false; this.plans = []; this.run = (this.run || 0) + 1; }
  async think() {
    const at = this.t, run = this.run, q = this.sim.joints, px = this.eyes.look(); if (this.blind !== null) for (let y = 0; y < 96; y++) for (const c of this.blind === 2 ? [0, 1] : [this.blind]) px.fill(40, (y * 192 + c * 96) * 4, (y * 192 + c * 96 + 96) * 4);
    this.busy = true; try { const r = await this.vla.run(px, this.said.ids, q); if (run !== this.run) return; this.plans.push({ at, a: r.actions }); if (this.plans.length > 3) this.plans.shift(); this.last = { ...r, px: this.eyes.px, q }; this.onThink?.(this.last); } finally { this.busy = false; }
  }
  /** Before every 20 ms tick. */
  async tick() {
    if (!this.on) return; if (this.t >= this.next && !this.busy) { this.next = this.t + this.every; this.asked = this.t; const p = this.pending = this.think(); if (!this.live || !this.plans.length) await p; else p.catch((e) => { this.stop(); this.onError?.(e); }); if (!this.on) return; }
    // The arm may run at most 0.08 s past its last look, so a slow computer slows the scene instead of spoiling the grip.
    if (this.busy && this.t - this.asked >= 4) { await this.pending.catch(() => {}); if (!this.on) return; }
    this.t++; let W = 0; const g = [0, 0, 0, 0, 0, 0];
    this.plans.forEach((p, k) => { const u = (this.t - p.at) / 5 - 1, i = Math.max(0, Math.floor(u)), f = Math.max(0, Math.min(1, u - i)); if (i > 14) return; const w = [0.12, 0.3, 1][k + 3 - this.plans.length]; W += w; for (let j = 0; j < 6; j++) g[j] += w * (p.a[i * 6 + j] * (1 - f) + p.a[(i + 1) * 6 + j] * f); });
    if (W) for (let j = 0; j < 6; j++) this.sim.setTarget(j, g[j] / W);
  }
}
