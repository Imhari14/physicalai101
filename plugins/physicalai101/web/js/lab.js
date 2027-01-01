// One world with everything in it: the SO-101, the Microduck and any objects. MuJoCo joins the makers' two robot files,
// so the arm can hand something to the duck and the duck can bump into what the arm put down.
import { Tape } from './dataset.js'; import { NUDGES } from './nudges.js'; import { ArmSim, DuckSim, patchArmXml, patchDuckXml, meshFiles, ARM_READY, ARM_REST, ARM_JOINTS, DUCK_HOME, PHYS_DT, CTRL_DECIM } from './sim.js';
export const START = { x: 0.05, y: 0.42, yaw: -0.5 }, FOOT = { x: 0, y: 0, yaw: 0 }, BEAK = 0.037, SPOT = [0.2, -0.13], REACH = { x: [0.165, 0.3], y: [-0.18, 0.2] }, MAX_ITEMS = 14, MAX_W = 0.065, ROOM = 0.74, AREA = { x: [-1.4, 2.2], y: [-1.6, 1.6] };
const DT = PHYS_DT / 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), f3 = (v) => +v.toFixed(3);

/** Put both robots' files where MuJoCo can read them. Once is enough. */
export function stock(mj, arm, duck) {
  const mk = (p) => { try { mj.FS.mkdir(p); } catch { /* exists */ } }; mk('/lab');
  for (const [d, files] of [['arm', arm], ['duck', duck]]) { mk('/lab/' + d); mk(`/lab/${d}/assets`); for (const [n, x] of Object.entries(files)) mj.FS.writeFile(`/lab/${d}/${n}`, x); }
}
export const armFile = (xml) => patchArmXml(xml).replace('<default class="collision">\n        <geom group="3"/>', '<default class="collision">\n        <geom group="3" conaffinity="5"/>');
/** In the Lab the beak can hold things. The two boxes that only catch a fall let objects through, and two soft pads the size of the real lips take their place. */
const LIP = 'group="3" contype="8" conaffinity="0" friction="1.6 0.03 0.004" condim="6" solref="0.006 1" mass="0"';
export const duckFile = (xml) => patchDuckXml(xml).replace(/(name="fall_(?:bottom_head_shell|jaw)"[^>]*contype=)"4"/g, '$1"16"')
  .replace(/(<body name="bottom_head_shell"[^>]*>)/, `$1<geom name="lip_top" type="box" pos="0 0.0056 -0.061" size="0.038 0.0017 0.015" ${LIP}/><geom name="skull" type="box" pos="0 -0.0175 -0.0209" size="0.043 0.0215 0.056" group="3" contype="8" conaffinity="0" mass="0"/>`)
  .replace(/(<body name="jaw"[^>]*>)/, `$1<geom name="lip_low" type="box" pos="-0.043 -0.0126 -0.0401" size="0.015 0.0018 0.038" ${LIP}/>`); export { meshFiles };

export function sceneXml(items) {
  const mesh = [], body = [];
  for (const it of items) {
    const o = it.obj, m = Math.max(0.004, o.mass), k = o.hulls.length; o.hulls.forEach((h, i) => mesh.push(`<mesh name="${it.id}_${i}" vertex="${Array.from(h, (v) => v.toFixed(5)).join(' ')}"/>`));
    const [a, b, c] = o.size, I = [b * b + c * c, a * a + c * c, a * a + b * b].map((x) => Math.max(1e-7, m * x / 12)); // weight spread like a solid block: simple and steady
    body.push(`<body name="${it.id}" pos="0 0 1"><freejoint name="${it.id}_free"/><inertial pos="0 0 0" mass="${m.toFixed(5)}" diaginertia="${I.map((x) => x.toExponential(4)).join(' ')}"/>${o.hulls.map((_, i) => `<geom name="${it.id}_g${i}" type="mesh" mesh="${it.id}_${i}" group="3" mass="0" contype="1" conaffinity="13" condim="4" friction="0.8 0.02 0.0008" solref="0.005 1"${k > 1 ? ' margin="0"' : ''}/>`).join('')}</body>`);
  }
  return `<mujoco model="lab"><compiler inertiafromgeom="false"/><option timestep="${DT}" cone="elliptic" impratio="10"/><size memory="24M"/>
  <asset><model name="A" file="arm/so101_new_calib.xml"/><model name="D" file="duck/robot_walk.xml"/>${mesh.join('')}</asset>
  <worldbody><geom name="floor" type="plane" size="0 0 0.05" friction="1 0.005 0.0001" contype="5" conaffinity="21"/>
  <geom name="room" type="plane" size="0 0 0.05" pos="0 0 ${-ROOM}" friction="1 0.005 0.0001" contype="2" conaffinity="2"/>
  <frame><attach model="A" body="base" prefix="arm_"/></frame><frame><attach model="D" body="trunk_base" prefix="duck_"/></frame>${body.join('')}</worldbody></mujoco>`;
}

export class LabWorld {
  constructor(mj, policy, pick = null) {
    this.mj = mj; this.pick = pick; this.foot = { ...FOOT }; this.home = { ...START }; this.carry = null; this.hands = null; this.mouthful = null; this.mouthTo = 0; this.kind = 'lab'; this.stock = policy; this.brain = { name: 'Walk and balance', by: 'Pollen Robotics', run: policy, scale: 1, kind: 'walk' }; this.items = []; this.env = { gravity: 9.81, grip: 1, speed: 1 };
    this.acc = 0; this.waiters = []; this.onTick = null; this.onBuild = null; this.duckOn = true; this.goTo = null; this.steps = 0; this.bounds = null; this.edgeT = 0; this.feelT = 0; this.touched = null; this.build([]);
  }
  // ---------- building ----------
  /** Rebuild the world with a new list of things, keeping everything else where it was. */
  build(items) {
    const { mj } = this, old = this.model && { arm: this.arm.joints, ctrl: [...this.arm.target], duck: this.duck.data.qpos.slice(this.duck.q0, this.duck.q0 + 7), dj: this.duck.q.map((q) => this.duck.data.qpos[q]), last: this.duck.last.slice(), cmd: this.duck.command.slice(), at: new Map(this.items.map((i) => [i.id, this.data.qpos.slice(i.q, i.q + 7)])) };
    mj.FS.writeFile('/lab/scene.xml', sceneXml(items)); const model = mj.MjModel.from_xml_path('/lab/scene.xml'), data = new mj.MjData(model);
    if (this.model) { this.stopAll(); this.arm.scratch.delete(); this.data.delete(); this.model.delete(); }
    this.model = model; this.data = data; this.arm = new ArmSim(mj, model, { data, prefix: 'arm_' }); this.duck = new DuckSim(mj, model, { data, prefix: 'duck_' }); this.arm.speed = 1.6; this.carry = null; this.setArm(this.foot); this.lips = ['lip_top', 'lip_low'].map((n) => this.duck.id('geom', n));
    this.items = items; for (const it of items) { it.body = mj.mj_name2id(model, 1, it.id); it.q = model.jnt_qposadr[model.body_jntadr[it.body]]; it.v = model.jnt_dofadr[model.body_jntadr[it.body]]; it.geoms = it.obj.hulls.map((_, i) => mj.mj_name2id(model, 5, `${it.id}_g${i}`)); }
    this.base = { fr: model.geom_friction.slice(), t: model.geom_contype.slice(), a: model.geom_conaffinity.slice() }; this.off = new Set(); const pads = ['pad_fixed', 'pad_moving'].map((n) => this.arm.id('geom', n)); this.pads = pads;
    const d = data; mj.mj_resetData(model, d); const pose = old?.arm || ARM_READY; pose.forEach((v, i) => { d.qpos[this.arm.q[i]] = v; }); this.arm.target = old?.ctrl || [...ARM_READY]; this.arm.target.forEach((v, i) => (d.ctrl[this.arm.a[i]] = v));
    this.duck.stand(this.home); if (old) { d.qpos.set(old.duck, this.duck.q0); this.duck.q.forEach((q, i) => (d.qpos[q] = old.dj[i])); this.duck.last.set(old.last); this.duck.command.set(old.cmd); }
    for (const it of items) { const was = old?.at.get(it.id); if (was) d.qpos.set(was, it.q); else this.place(it, it.start); }
    if (this.mouthful && !items.includes(this.mouthful)) { this.mouthful = null; this.mouthTo = 0; } this.firm();
    this.setEnv(); mj.mj_forward(model, d); this.now = this.snap(); this.prev = this.now; this.acc = 0; this.onBuild?.();
  }
  /** Stand an object on the floor (or on whatever is already there). */
  place(it, [x, y, yaw = 0], z) { if (this.off?.has(it)) this.mask(it, false); const h = z ?? this.topAt(x, y, it) + it.obj.size[2] / 2 + 0.002; this.data.qpos.set([x, y, h, Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)], it.q); this.data.qvel.fill(0, it.v, it.v + 6); }
  topAt(x, y, skip) { let top = 0; for (const o of this.items) { if (o === skip || o.q === undefined) continue; const p = this.at(o); if (!p || p[2] > 0.6) continue; const s = o.obj.size; if (Math.hypot(p[0] - x, p[1] - y) < Math.max(s[0], s[1]) / 2 * (o.obj.hollow ? 0.6 : 0.9)) top = Math.max(top, o.obj.hollow ? 0.02 : p[2] + s[2] / 2); } return top; }
  setEnv(e = {}) {
    for (const [k, [a, b]] of Object.entries({ gravity: [0, 25], grip: [0.03, 2] })) if (Number.isFinite(e[k])) this.env[k] = clamp(e[k], a, b); if (Number.isFinite(e.speed)) this.env.speed = clamp(e.speed, 0.1, 1);
    this.model.opt.gravity[2] = -this.env.gravity; const fr = this.base.fr.slice(); for (let g = 0; g < this.model.ngeom; g++) if (!this.pads.includes(g)) fr[g * 3] *= this.env.grip; this.model.geom_friction.set(fr); return { ...this.env };
  }
  weigh(it, kg) { const m = this.model, k = clamp(kg, 0.002, 5) / m.body_mass[it.body]; m.body_mass[it.body] *= k; for (let i = 0; i < 3; i++) m.body_inertia[it.body * 3 + i] *= k; it.obj = { ...it.obj, mass: clamp(kg, 0.002, 5) }; this.mj.mj_setConst(m, this.arm.scratch); }

  // ---------- running ----------
  snap() { return { p: Float32Array.from(this.data.xpos), q: Float32Array.from(this.data.xquat) }; }
  get sim() { return this; }
  id(kind, name) { return this.arm.id(kind, name); }
  get alpha() { return this.paused ? 1 : Math.min(1, this.acc / 0.02); }
  async advance(dt) {
    if (this.paused || this.running) return; this.running = true;
    try { this.acc = Math.min(this.acc + dt * this.env.speed, 0.1); while (this.acc >= 0.02) { this.acc -= 0.02; const m = this.model; await this.tick(); if (m !== this.model) break; this.prev = this.now; this.now = this.snap(); this.onTick?.(); } } finally { this.running = false; }
  }
  async tick() {
    const { duck, arm, model } = this;
    if (this.carry) this.hover(); if (this.goTo) this.steer(); else if (this.hands) this.byHand(); this.data.ctrl[duck.mouth] = this.mouthTo; const b = this.brain; if (b.command) b.command(duck.command, (this.brainT = (this.brainT || 0) + 0.02), this);
    if (this.duckOn) { const o = duck.observe(); const a = await b.run(o); if (model !== this.model) return; for (let i = 0; i < 14; i++) { duck.last[i] = a[i]; this.data.ctrl[duck.a[i]] = DUCK_HOME[i] + a[i] * b.scale; } }
    const was = arm.busy; arm.control(); for (let i = 0; i < CTRL_DECIM * 2; i++) this.mj.mj_step(model, this.data); this.steps += CTRL_DECIM * 2; this.time = (this.time || 0) + 0.02; this.tape?.step();
    if (was && !arm.busy) this.waiters.splice(0).forEach((f) => f());
    if (this.grab) this.pullTo(this.grab);
    if (this.touched && ++this.feelT % 3 === 0) this.feel(); if (this.mouthful && this.steps % 80 === 0) this.stillHeld();
    if (this.bounds && ++this.edgeT % 5 === 0) this.edges();
    if (this.carry?.who === 'duck') this.down = 0; else if (duck.fallen || this.off.has('duck')) { if (this.mouthful) this.lose(); this.down = (this.down || 0) + 0.02; if (this.down > 2.5 && !this.stayDown) { this.down = 0; const p = this.off.has('duck') ? this.home : duck.pose; if (this.off.has('duck')) this.mask('duck', false); duck.stand(p); duck.last.fill(0); this.brainT = 0; } } else this.down = 0;
  }
  /** The table has edges when `bounds` is set. Whatever goes past them stops touching the table and falls to the floor of the room. */
  edges() {
    const [x0, x1, y0, y1] = this.bounds, look = (key, x, y, z) => { const out = x < x0 || x > x1 || y < y0 || y > y1, was = this.off.has(key); if (out && !was) this.mask(key, true); else if (!out && was && z > 0) { this.mask(key, false); this.lost?.delete(key); } if (was && z < -ROOM * 0.6 && !(this.lost ??= new Set()).has(key)) { this.lost.add(key); this.onFall?.(key); } };
    for (const i of this.items) { const p = this.at(i); look(i, ...p); } const d = this.duck, q = this.data.qpos; if (this.carry?.who !== 'duck') look('duck', q[d.q0], q[d.q0 + 1], q[d.q0 + 2]);
  }
  mask(key, off) {
    const m = this.model, t = m.geom_contype.slice(), a = m.geom_conaffinity.slice(), own = key === 'duck' ? Array.from({ length: m.ngeom }, (_, g) => g).filter((g) => m.geom_bodyid[g] >= this.duck.trunk && m.geom_bodyid[g] < this.duck.trunk + 16) : key.geoms; for (const g of own) if (this.base.t[g] || this.base.a[g]) { t[g] = off ? 2 : this.base.t[g]; a[g] = off ? 2 : this.base.a[g]; }
    m.geom_contype.set(t); m.geom_conaffinity.set(a); if (off) this.off.add(key); else { this.off.delete(key); this.lost?.delete(key); }
  }
  inBounds(x, y, gap = 0.1) { const b = this.bounds; return b ? [clamp(x, b[0] + gap, b[1] - gap), clamp(y, b[2] + gap, b[3] - gap)] : [x, y]; }
  stopAll() { if (this.arm) this.arm.program = null; this.goTo?.end?.(false); this.goTo = null; this.pecked?.(); this.waiters.splice(0).forEach((f) => f()); this.duck?.command.fill(0, 0, 3); }
  run(plan) { this.arm.run(plan); return new Promise((r) => this.waiters.push(r)); }
  wait(s) { const end = (this.time || 0) + s, w = this; return new Promise((r) => { const t = setInterval(() => { if ((w.time || 0) >= end || w.dead) { clearInterval(t); r(); } }, 15); }); }

  // ---------- where things are ----------
  at(it) { const q = it.q; return [...this.data.qpos.slice(q, q + 3)]; }
  axes(it) { const [w, x, y, z] = this.data.qpos.slice(it.q + 3, it.q + 7); return [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]]; }
  /** The object's real outline as it lies now: how tall, how narrow, and which way it is narrowest. */
  outline(it) {
    const A = this.axes(it), P = []; for (const h of it.obj.hulls) for (let i = 0; i < h.length; i += 3) P.push([0, 1, 2].map((c) => A[0][c] * h[i] + A[1][c] * h[i + 1] + A[2][c] * h[i + 2])); let lo = 1e9, hi = -1e9; for (const p of P) { lo = Math.min(lo, p[2]); hi = Math.max(hi, p[2]); }
    let best = { w: 1e9 }, round = 0; const look = (a) => { const c = Math.cos(a), s = Math.sin(a); let l = 1e9, u = -1e9; for (const p of P) { const v = p[0] * c + p[1] * s; l = Math.min(l, v); u = Math.max(u, v); } if (u - l < best.w - 1e-5) best = { w: u - l, a, mid: (l + u) / 2 }; round = Math.max(round, u - l); };
    for (let k = 0; k < 24; k++) look(k * Math.PI / 24); const a0 = best.a; for (let k = -8; k <= 8; k++) look(a0 + k * 0.0164);
    const c = -Math.sin(best.a), s = Math.cos(best.a); let l = 1e9, u = -1e9; for (const p of P) { const v = p[0] * c + p[1] * s; l = Math.min(l, v); u = Math.max(u, v); } best.side = u - l;
    return { lo, hi, h: hi - lo, w: best.w, a: best.a, mid: best.mid, side: best.side, long: round };
  }
  get held() { const g = this.arm.site().p; if (this.arm.target[5] > 1.2) return null; const touch = this.touching(); return this.items.find((it) => { const p = this.at(it), o = this.outline(it); return p[2] + o.lo > 0.012 && touch.has(it) && Math.hypot(p[0] - g[0], p[1] - g[1]) < Math.max(0.04, o.long / 2); }) || null; }
  /** Objects that both fingers are touching. */
  touching(pads = this.pads) { const c = this.data.contact, n = this.data.ncon, hit = new Map(), own = new Map(); for (const it of this.items) for (const g of it.geoms) own.set(g, it); for (let i = 0; i < n; i++) { const k = c.get(i), a = k.geom1, b = k.geom2; for (const [x, y] of [[a, b], [b, a]]) { const p = pads.indexOf(x), it = own.get(y); if (p >= 0 && it) hit.set(it, (hit.get(it) || 0) | (1 << p)); } k.delete?.(); } return new Set([...hit].filter(([, v]) => v === 3).map(([k]) => k)); }
  /** In it, or lying on something that is in it. */
  within(a, b) { return this.inside(a, b) || (b.obj.hollow && this.items.some((c) => c !== a && c !== b && this.inside(c, b) && this.on(a, c))); }
  inside(a, b) { const p = this.at(a), q = this.at(b); return b.obj.hollow && Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.min(b.obj.size[0], b.obj.size[1]) / 2 * 0.85 && p[2] < q[2] + b.obj.size[2] / 2 + a.obj.size[2] / 2; }
  on(a, b) { if (a === b) return false; const p = this.at(a), q = this.at(b), oa = this.outline(a), ob = this.outline(b); return Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(ob.long, 0.02) / 2 && Math.abs(p[2] + oa.lo - (q[2] + ob.hi)) < 0.008; }
  onSpot(it) { const p = this.at(it), s = this.spot; return Math.hypot(p[0] - s[0], p[1] - s[1]) < 0.045 && p[2] + this.outline(it).lo < 0.01; }

  // ---------- where the robots stand ----------
  /** The arm can stand anywhere. Its own forward is +x, so these two turn a point in front of the arm into a place in the world and back. */
  world(x, y) { const f = this.foot, c = Math.cos(f.yaw), s = Math.sin(f.yaw); return [f.x + c * x - s * y, f.y + s * x + c * y]; }
  local(x, y) { const f = this.foot, c = Math.cos(f.yaw), s = Math.sin(f.yaw), a = x - f.x, b = y - f.y; return [c * a + s * b, c * b - s * a]; }
  get spot() { return this.world(...SPOT); }
  setArm({ x, y, yaw = 0 }, z = 0) { const b = this.arm.id('body', 'base'), m = this.model; m.body_pos.set([x, y, z], b * 3); m.body_quat.set([Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)], b * 4); this.foot = this.arm.foot = { x, y, yaw }; }
  get moved() { const f = this.foot; return Math.hypot(f.x, f.y) > 0.005 || Math.abs(f.yaw) > 0.01; }
  /** While a robot is carried by the pointer it touches nothing. */
  ghost(who, on) { const m = this.model, root = who === 'arm' ? this.arm.id('body', 'base') : this.duck.trunk, t = m.geom_contype.slice(), a = m.geom_conaffinity.slice(); for (let g = 0; g < m.ngeom; g++) if (m.body_rootid[m.geom_bodyid[g]] === root) { t[g] = on ? 0 : this.base.t[g]; a[g] = on ? 0 : this.base.a[g]; } m.geom_contype.set(t); m.geom_conaffinity.set(a); }
  pickUp(who) {
    this.stopAll(); if (who === 'duck') { if (this.off.has('duck')) this.mask('duck', false); if (this.brain.kind !== 'walk') this.setBrain(null); if (this.mouthful) this.lose(); } const p = who === 'arm' ? this.foot : this.duck.pose; if (who === 'arm') this.arm.target = [...ARM_REST.slice(0, 5), 0.6]; this.carry = { who, x: p.x, y: p.y, yaw: p.yaw, at: { x: p.x, y: p.y, z: who === 'arm' ? 0 : 0.12 } }; this.ghost(who, true);
  }
  hover() {
    const c = this.carry, a = c.at, up = c.who === 'arm' ? 0.05 : 0.2, k = 0.3; a.x += (c.x - a.x) * k; a.y += (c.y - a.y) * k; a.z += (up - a.z) * k; if (c.who === 'arm') { this.setArm({ x: a.x, y: a.y, yaw: c.yaw }, a.z); return; }
    const d = this.duck, q = this.data.qpos, v = this.data.qvel; q.set([a.x, a.y, a.z, Math.cos(c.yaw / 2), 0, 0, Math.sin(c.yaw / 2)], d.q0); v.fill(0, d.v0, d.v0 + 6);
  }
  /** Let go of a robot: it lands on the nearest clear patch and stays there. The arm lands folded, so it cannot hit what stands around it. */
  setDown() {
    const c = this.carry; if (!c) return null; this.carry = null; this.ghost(c.who, false); const [x, y] = this.clear(c.who, c.x, c.y), far = Math.hypot(x - c.x, y - c.y) > 0.03; if (c.who === 'arm') { this.setArm({ x, y, yaw: c.yaw }); const d = this.data, a = this.arm, fold = [...ARM_REST.slice(0, 5), 0.6]; fold.forEach((v, i) => { d.qpos[a.q[i]] = d.ctrl[a.a[i]] = v; d.qvel[this.model.jnt_dofadr[a.id('joint', ARM_JOINTS[i])]] = 0; }); a.target = fold; this.mj.mj_forward(this.model, d); if (this.roomAhead()) this.resetArm(); } else { this.home = { x, y, yaw: c.yaw }; this.duck.last.fill(0); this.duck.stand(this.home); } return { who: c.who, x, y, far };
  }
  /** Is there room to unfold, or does something tall stand right in front? */
  roomAhead() { const tall = [...this.items.filter((i) => { const p = this.at(i); return p[2] < 0.6 && p[2] + this.outline(i).hi > 0.07; }).map((i) => [this.at(i), Math.max(i.obj.size[0], i.obj.size[1]) / 2]), [[this.duck.pose.x, this.duck.pose.y], 0.06]]; return tall.every(([p, r]) => { const [x, y] = this.local(p[0], p[1]); return x < 0 || Math.hypot(Math.max(0, x - 0.26), y) > r + 0.09; }); }
  /** Move a robot at once, without carrying it. */
  stand(who, { x, y, yaw = 0 }) { this.pickUp(who); Object.assign(this.carry, { x, y, yaw }); return this.setDown(); }
  clear(who, x, y) { const no = this.blocked(null, who === 'arm' ? 0.12 : 0.075, who), [X, Y] = this.inBounds(clamp(x, ...AREA.x), clamp(y, ...AREA.y), 0.11); for (let r = 0; r < 1; r += 0.02) for (let k = 0, n = r ? Math.ceil(r * 100) + 6 : 1; k < n; k++) { const p = [X + r * Math.cos(k / n * 6.2832), Y + r * Math.sin(k / n * 6.2832)]; if (!no(...p)) return p; } return [X, Y]; }
  /** Both robots back where they started. */
  goHome(home = START) { this.home = { ...home }; if (this.carry) this.setDown(); this.setArm(FOOT); this.resetDuck(); }

  // ---------- the arm ----------
  /** How the fingers should take hold of something, or why they cannot. */
  grip(it) {
    const o = this.outline(it), [x, y, z] = this.at(it), cx = x + Math.cos(o.a) * o.mid, cy = y + Math.sin(o.a) * o.mid; if (o.w > MAX_W) return { no: `It is ${(o.w * 100).toFixed(1)} cm across. The fingers can hold about ${MAX_W * 100} cm.` };
    const top = z + o.hi, low = Math.max(0.012, Math.min(z + (o.lo + o.hi) / 2, top - 0.004)), h = Math.max(low, top - (o.w > 0.045 ? 0.036 : 0.05)); // no deeper than the fingers are long
    const open = clamp(0.3 + o.w * 17, 0.7, 1.45); return { x: cx, y: cy, h, yaw: o.a, turn: o.side / o.w > 1.15 ? Math.PI : Math.PI / 2, open, top, shift: Math.max(0, o.w / 2 - 0.0145) };
  }
  /** Which way the fingers open, seen from above, for a set of joint angles. */
  across(q) { const a = this.arm, s = a.scratch; a.skeleton(q); const k = a.tcp * 9, x = s.site_xmat[k], y = s.site_xmat[k + 3], n = Math.hypot(x, y) || 1; return [x / n, y / n]; }
  planLift(it, jitter = [0, 0]) {
    const g = this.grip(it); if (g.no) return g; const a = this.arm, x = g.x + jitter[0], y = g.y + jitter[1], o = { yaw: g.yaw, turn: g.turn, tol: 0.002 };
    // One finger is fixed and the other swings. For wide things the whole hand moves over, so the fixed finger lands beside the object.
    let at = a.ik([x, y, g.h], { ...o, seed: a.target }); if (at && g.shift) for (let k = 0; k < 2 && at; k++) { const u = this.across(at); g.sx = -u[0] * g.shift; g.sy = -u[1] * g.shift; at = a.ik([x + g.sx, y + g.sy, g.h], { ...o, seed: at }); }
    const X = x + (g.sx || 0), Y = y + (g.sy || 0), above = at && a.high(X, Y, Math.max(0.085, g.top + 0.05), { ...o, seed: at }, g.top + 0.012), up = at && a.high(X, Y, 0.13, { ...o, seed: at }, g.h + 0.03); if (!above || !up) return { no: 'The arm cannot reach it there.' }; above[4] = up[4] = at[4];
    return { g, plan: [{ name: 'Reach above it', q: above, grip: g.open, t: 1.2 }, { name: 'Lower', q: at, grip: g.open, t: 0.9 }, { name: 'Close the fingers', q: at, grip: -0.12, t: 0.8 }, { name: 'Lift', q: up, grip: -0.12, t: 1 }] };
  }
  planDrop(it, to, top) {
    const a = this.arm, p = this.at(it), s = a.site().p, o = this.outline(it), off = s[2] - p[2], dx = s[0] - p[0], dy = s[1] - p[1], z = top - o.lo + off + 0.004, tx = to[0] + dx, ty = to[1] + dy, yaw0 = a.joints[4] - a.joints[0];
    const put = a.ik([tx, ty, z], { seed: a.joints, tol: 0.005 }), over = put && a.high(tx, ty, Math.max(z + 0.05, 0.12), { seed: put, tol: 0.005 }, z + 0.018); if (!over) return { no: 'The arm cannot put it down there.' };
    for (const q of [put, over]) q[4] = clamp(yaw0 + q[0], ...a.range[4]); const g = this.grip(it), open = clamp((g.open || 1) + 0.1, 0.7, 1.5), back = [...over]; back[4] = over[4];
    return { plan: [{ name: 'Carry', q: over, grip: -0.12, t: 1.4 }, { name: 'Lower', q: put, grip: -0.12, t: 0.9 }, { name: 'Let go', q: put, grip: open, t: 0.6 }, { name: 'Back away', q: back, grip: open, t: 0.8 }] };
  }
  async lift(it, jitter) {
    this.busyCheck(); if (this.held === it) return { worked: true }; if (this.held) return { worked: false, why: `The hand already holds the ${this.held.label}. Put it down first.` }; const p = this.planLift(it, jitter); if (p.no) return { worked: false, why: p.no };
    await this.run(p.plan); await this.wait(0.35); const ok = this.held === it; if (ok) return { worked: true }; const away = this.at(it); await this.run([{ name: 'Open', grip: 0.8, t: 0.4 }]); return { worked: false, why: away[2] > 0.05 ? 'It slipped as the arm lifted.' : 'It slipped out of the fingers.' };
  }
  /** to: [x, y] | 'spot' | another item */
  async put(it, to, jitter) {
    const other = typeof to === 'object' && !Array.isArray(to) ? to : null; if (other === it) return { worked: false, why: 'Something cannot go on itself.' };
    if (this.held !== it) { const r = await this.lift(it, jitter); if (!r.worked) return r; }
    const xy = to === 'spot' ? this.spot : other ? this.at(other).slice(0, 2) : to, top = other ? (other.obj.hollow ? this.at(other)[2] + other.obj.size[2] / 2 - 0.01 : this.at(other)[2] + this.outline(other).hi) : this.topAt(xy[0], xy[1], it), p = this.planDrop(it, xy, top); if (p.no) return { worked: false, why: p.no };
    await this.run(p.plan); await this.wait(0.7); if (this.held === it) return { worked: false, why: 'It stuck to the fingers.' };
    const e = this.at(it), ok = other ? (other.obj.hollow ? this.within(it, other) : this.on(it, other)) : to === 'spot' ? this.onSpot(it) : Math.hypot(e[0] - xy[0], e[1] - xy[1]) < 0.035; return ok ? { worked: true } : { worked: false, why: other ? (other.obj.hollow ? 'It did not land inside.' : 'It fell off.') : 'It rolled or landed away from the spot.' };
  }
  busyCheck() { if (this.arm.busy) throw new Error('The arm is still moving.'); }

  // ---------- the duck ----------
  /** Walk to a place, round whatever stands in the way. `skip` is a thing it may bump into. */
  async walk(x, y, { timeout = 40, near = 0.06, skip, straight } = {}) {
    [x, y] = this.inBounds(clamp(x, ...AREA.x), clamp(y, ...AREA.y), 0.12); this.goTo?.end?.(false); this.duckOn = true; if (this.brain.kind !== 'walk') this.setBrain(null); const until = (this.time || 0) + timeout, legs = straight ? [[x, y]] : this.findWay([x, y], skip, 0.15) || this.findWay([x, y], skip, 0.12) || this.findWay([x, y], skip, 0.095) || [[x, y]], me = (this.walkN = (this.walkN || 0) + 1);
    for (let i = 0; i < legs.length; i++) { const ok = await new Promise((r) => { this.goTo = { x: legs[i][0], y: legs[i][1], near: i < legs.length - 1 ? 0.05 : near, until, end: r }; }); if (!ok || me !== this.walkN) return false; } return true;
  }
  /** Which floor the duck must keep off: a patch around every thing, and around the arm. */
  blocked(skip, room = 0.12, who = 'duck') {
    const boxes = []; for (const it of this.items) { if (it === skip) continue; if (it === this.mouthful) continue; const p = this.at(it), o = this.outline(it); if (p[2] + o.hi < 0.012 || p[2] + o.lo > 0.3) continue; const c = Math.cos(o.a), s = Math.sin(o.a); boxes.push({ x: p[0], y: p[1], c, s, u0: o.mid - o.w / 2, u1: o.mid + o.w / 2, v: o.side / 2 }); }
    const hand = this.arm.site().p, F = this.foot, D = this.duck.pose, near = (x, y, r) => { if (who === 'arm' ? Math.hypot(x - D.x, y - D.y) < 0.07 + r : Math.hypot(x - F.x, y - F.y) < 0.09 + r || Math.hypot(x - hand[0], y - hand[1]) < 0.05 + r) return true; for (const b of boxes) { const dx = x - b.x, dy = y - b.y, u = dx * b.c + dy * b.s, v = -dx * b.s + dy * b.c, eu = Math.max(b.u0 - u, u - b.u1, 0), ev = Math.max(Math.abs(v) - b.v, 0); if (Math.hypot(eu, ev) < r) return true; } return false; };
    return (x, y) => { const B = this.bounds; if (B ? x < B[0] + 0.09 || x > B[1] - 0.09 || y < B[2] + 0.09 || y > B[3] - 0.09 : x < AREA.x[0] || x > AREA.x[1] || y < AREA.y[0] || y > AREA.y[1]) return true; return near(x, y, room); };
  }
  /** The shortest way over a grid of small squares, then straightened. `room` is how far the middle of the duck stays from things. Null when there is no such way. */
  findWay(to, skip, room) {
    const p = this.duck.pose, S = 0.04, [x0, x1] = AREA.x, [y0, y1] = AREA.y, W = Math.round((x1 - x0) / S) + 1, H = Math.round((y1 - y0) / S) + 1, no = this.blocked(skip, room), shut = new Uint8Array(W * H), cell = (x, y) => clamp(Math.round((x - x0) / S), 0, W - 1) + W * clamp(Math.round((y - y0) / S), 0, H - 1), at = (i) => [x0 + (i % W) * S, y0 + Math.floor(i / W) * S];
    const clear = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(d / 0.02); let out = !no(a[0], a[1]); for (let i = 0; i <= n; i++) { const hit = no(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); if (hit && out) return false; if (!hit) out = true; } return true; }; // starting too close to something is fine, as long as it walks away from it
    const from = [p.x, p.y]; if (no(...to)) return null; if (clear(from, to)) return [to]; for (let i = 0; i < W * H; i++) shut[i] = no(...at(i)) ? 1 : 0;
    const a = cell(...from), goal = cell(...to), best = new Float32Array(W * H).fill(1e9), back = new Int32Array(W * H).fill(-1), open = new Set([a]), gx = goal % W, gy = Math.floor(goal / W), far = (i) => Math.hypot((i % W) - gx, Math.floor(i / W) - gy), key = new Float32Array(W * H).fill(1e9); best[a] = 0; key[a] = far(a); let found = false;
    while (open.size) { let i = -1, k = 1e9; for (const o of open) if (key[o] < k) { k = key[o]; i = o; } open.delete(i); if (i === goal) { found = true; break; } const cx = i % W, cy = Math.floor(i / W); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy, j = nx + ny * W; if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= H || (shut[j] && j !== goal && !(shut[i] && best[i] < 5))) continue; const c = best[i] + Math.hypot(dx, dy) + (shut[j] ? 3 : 0); if (c < best[j] - 1e-4) { best[j] = c; back[j] = i; key[j] = c + far(j); open.add(j); } } }
    if (!found) return null; const cells = []; for (let i = goal; i !== -1 && i !== a; i = back[i]) cells.unshift(at(i)); cells[cells.length - 1] = to; const way = []; let here = from; for (let i = 0; i < cells.length;) { let j = cells.length - 1; while (j > i && !clear(here, cells[j])) j--; way.push((here = cells[j])); i = j + 1; } return way.length ? way : [to];
  }
  /** Walk to several points in order and keep track of what it touches on the way. */
  async route(points, onPoint) {
    const t0 = this.time || 0; this.touched = new Set(); let n = 0; for (const p of points) { if (!(await this.walk(p[0], p[1], { near: 0.07 }))) break; n++; onPoint?.(n); if (this.dead) break; } const touched = [...this.touched].map((i) => i.label), fell = this.duck.fallen; this.touched = null; const all = n === points.length;
    return { worked: all && !touched.length, points: `${n} of ${points.length}`, seconds: Math.round((this.time || 0) - t0), touched, ...(!(all && !touched.length) && { why: fell ? 'It fell over.' : !all ? `It reached ${n} of ${points.length} points.` : `It touched the ${touched.join(' and the ').toLowerCase()}.` }) };
  }
  /** Notes which things the duck is touching. */
  feel() { const c = this.data.contact, n = this.data.ncon, m = this.model, t = this.duck.trunk, duck = (g) => m.geom_bodyid[g] >= t && m.geom_bodyid[g] < t + 16; for (let i = 0; i < n; i++) { const k = c.get(i), a = k.geom1, b = k.geom2; k.delete?.(); const o = duck(a) ? b : duck(b) ? a : -1; if (o < 0) continue; const it = this.items.find((x) => x.body === m.geom_bodyid[o]); if (it) this.touched.add(it); } }
  steer() {
    if (this.goTo.h !== undefined) { this.poised(this.goTo); return; } const g = this.goTo, p = this.duck.pose, c = this.duck.command, dx = g.x - p.x, dy = g.y - p.y, d = Math.hypot(dx, dy), e = wrap(Math.atan2(dy, dx) - p.yaw);
    if (d < g.near || (this.time || 0) > g.until) { this.goTo = null; c.fill(0, 0, 3); g.end(d < g.near); return; } if (Math.abs(e) < 0.16) g.go = true; if (Math.abs(e) > (d < 0.15 ? 0.5 : 0.3)) g.go = false; // turn on the spot first, then walk
    if (!g.go) { g.spin = (g.spin || 0) + 0.02; if (g.spin > 4 && d < 0.3) { Object.assign(g, { h: Math.atan2(dy, dx), loose: 5, n: 0 }); return; } } // it drifts a little while turning and can end up circling the spot: finish with small nudges
    c[0] = g.go ? 0.38 : 0; c[1] = 0; c[2] = clamp(e * 3, -1.4, 1.4); if (!g.go && Math.abs(c[2]) < 1.15) c[2] = 1.15 * Math.sign(e); // anything slower and it just stands there
  }
  /** Walk through where the object is. Small things slip between its feet, so it aims one foot at them and tries again if it misses. */
  async bump(it) {
    const from = this.at(it); let m = 0, side = 1;
    for (let k = 0; k < 3 && m < 0.03; k++, side = -side) { const p = this.at(it), s = this.duck.pose, d = Math.hypot(p[0] - s.x, p[1] - s.y) || 1, u = [(p[0] - s.x) / d, (p[1] - s.y) / d], w = this.outline(it).w < 0.06 ? 0.026 * side : 0; if (!(await this.walk(p[0] + u[0] * 0.2 - u[1] * w, p[1] + u[1] * 0.2 + u[0] * w, { near: 0.07, timeout: 16, straight: true })) && this.dead) break; await this.wait(0.5); const q = this.at(it); m = Math.hypot(q[0] - from[0], q[1] - from[1]); if (this.duck.fallen) break; }
    return { worked: m >= 0.03, moved_cm: Math.round(m * 100), ...(m < 0.03 && { why: this.duck.fallen ? 'The duck fell over.' : 'The duck could not move it. It may be too heavy, or it slipped between its feet.' }) };
  }
  // ---------- driving by hand ----------
  /** hands: [forward -1..1, turn -1..1]. It speeds up and slows down gently, and stops at the edge of the place. */
  byHand() {
    const c = this.duck.command, [f, t] = this.hands, p = this.duck.pose; let v = 0.4 * f; const nx = p.x + Math.cos(p.yaw) * v, ny = p.y + Math.sin(p.yaw) * v, out = (a, [l, u], b) => (a < l && b < a) || (a > u && b > a); this.atEdge = out(p.x, AREA.x, nx) || out(p.y, AREA.y, ny); if (this.atEdge) v = 0;
    c[0] += clamp(v - c[0], -0.05, 0.05); c[1] = 0; c[2] += clamp(1.3 * t - c[2], -0.2, 0.2); if (!f && !t) { if (Math.abs(c[0]) < 0.06) c[0] = 0; if (Math.abs(c[2]) < 0.21) c[2] = 0; }
  }

  // ---------- the beak ----------
  /** MuJoCo lets things creep slowly out of a grip. This extra pass stops that; it is only on while the beak holds something. */
  firm() { this.model.opt.noslip_iterations = this.mouthful || this.brain.kind === 'pick' ? 4 : 0; }
  beakFit(it) {
    const o = this.outline(it), p = this.at(it); if (o.w > BEAK) return { no: `It is ${(o.w * 100).toFixed(1)} cm across. The beak opens about ${(BEAK * 100).toFixed(1)} cm.` }; if (p[2] + o.lo > 0.02) return { no: 'It is not on the floor.' }; if (o.h < 0.014) return { no: 'It is too flat for the beak.' }; if (it.obj.mass > 0.12) return { no: `It weighs ${Math.round(it.obj.mass * 1000)} g. That is too heavy for the beak.` };
    return { x: p[0] + Math.cos(o.a) * o.mid, y: p[1] + Math.sin(o.a) * o.mid, a: o.a, w: o.w, round: o.side / o.w < 1.25, d: 0.081 - o.w / 2 };
  }
  stillHeld() { const it = this.mouthful, p = this.at(it), k = this.lips[0] * 3, g = this.data.geom_xpos; if (Math.hypot(p[0] - g[k], p[1] - g[k + 1], p[2] - g[k + 2]) > 0.05 + Math.max(...it.obj.size) / 2) this.lose(true); }
  lose(slipped) { const it = this.mouthful; this.mouthful = null; this.mouthTo = 0; this.firm(); if (slipped && it) this.onSlip?.(it); }
  /** The makers' own trained move: beak to the floor and up again. We pause it at the bottom while the beak closes, and bend the knees a little more than it asks, because here it stops two centimetres short. */
  async peck({ open = 0.52, shut = -0.087 } = {}) {
    if (typeof this.pick !== 'function') throw new Error('The pick-up brain is not loaded.'); const run = this.pick, LOW = 1.15, HOLD = 0.8; this.goTo?.end?.(false); this.goTo = null;
    await new Promise((done) => { let bend = 0; this.setBrain({ name: 'Reach down', by: 'Pollen Robotics', scale: 1, kind: 'pick', run: async (o) => { const r = Float32Array.from(await run(o)); r[3] += 0.34 * bend; r[12] -= 0.34 * bend; r[2] -= 0.1 * bend; r[11] += 0.1 * bend; return r; }, command: (c, T) => { const t = T < LOW ? T : T < LOW + HOLD ? LOW : T - HOLD, a = Math.min(0.7, t / 4) * 6.28319; c.fill(0); c[0] = Math.cos(a); c[1] = Math.sin(a); bend = clamp(Math.min((t - 0.4) / 0.5, (2.1 - t) / 0.3), 0, 1); this.mouthTo = T < 1.3 ? open : shut; if (T >= 3.6) this.pecked?.(); } }); this.pecked = () => { this.pecked = null; done(); }; this.firm(); });
    if (this.brain.kind === 'pick') this.setBrain(null); this.firm();
  }
  /** Walk up to something, line up the beak and pick it up. Up to three goes. */
  async take(it) {
    if (this.mouthful === it) return { worked: true }; if (this.mouthful) return { worked: false, why: `The beak already holds the ${this.mouthful.label.toLowerCase()}.` }; let why = '';
    for (let n = 0; n < 3; n++) {
      const f = this.beakFit(it); if (f.no) return { worked: false, why: f.no }; const s = this.duck.pose, no = this.blocked(it, 0.095), here = Math.atan2(f.y - s.y, f.x - s.x), turns = f.round ? Array.from({ length: 12 }, (_, k) => here + k * Math.PI / 6) : [f.a, f.a + Math.PI];
      const ways = turns.map((h) => { const u = [Math.cos(h), Math.sin(h)], P = [f.x - u[0] * (f.d + 0.09), f.y - u[1] * (f.d + 0.09)], G = [f.x - u[0] * f.d, f.y - u[1] * f.d]; return { h, P, G, bad: no(...P) || no(...G), far: Math.hypot(P[0] - s.x, P[1] - s.y) + 0.12 * Math.abs(wrap(h - s.yaw)) }; }).filter((x) => !x.bad).sort((a, b) => a.far - b.far); if (!ways.length) return { worked: false, why: `Other things are in the way.${this.beside(it)}` };
      const go = ways[Math.min(f.round ? n : 0, ways.length - 1)]; if (!(await this.walk(...go.P, { near: 0.04, timeout: 30 }))) return { worked: false, why: this.duck.fallen ? 'The duck fell over.' : 'The duck did not get there.' };
      if (!(await this.poise(go.G[0], go.G[1], go.h))) { why = this.duck.fallen ? 'The duck fell over.' : 'The duck could not line up with it.'; if (this.dead || this.stopped) break; continue; }
      await this.peck(); if (this.dead) break; if (this.touching(this.lips).has(it) && this.at(it)[2] > 0.06) { this.mouthful = it; this.mouthTo = -0.087; this.firm(); await this.wait(0.5); if (this.mouthful === it) return { worked: true, tries: n + 1 }; } this.mouthTo = 0; why = 'It slipped out of the beak.'; if (this.stopped) break;
    }
    return { worked: false, why };
  }
  /** Small careful steps until the duck stands exactly at a point, facing exactly one way. */
  poise(x, y, h, { timeout = 24, loose = 1 } = {}) { this.stopped = false; const until = (this.time || 0) + timeout; return new Promise((r) => { this.goTo = { x, y, h, until, loose, n: 0, end: r }; }); }
  poised(g) {
    const p = this.duck.pose, c = this.duck.command, now = this.time || 0; if (now > g.until || this.duck.fallen) { this.goTo = null; c.fill(0, 0, 3); g.end(false); return; }
    const off = wrap(g.h - p.yaw); if (g.turn ?? Math.abs(off) > 0.5) { g.turn = Math.abs(off) > 0.22; c[0] = c[1] = 0; c[2] = g.turn ? 1.3 * Math.sign(off) : 0; g.rest = 40; if (!g.turn) g.turn = false; return; } g.turn = false; // facing the wrong way: turn first
    if (g.n > 0) { g.n--; c.set(g.cmd, 0); if (!g.n) { c.fill(0, 0, 3); g.rest = 45; } return; } c.fill(0, 0, 3); if ((g.rest ??= 40) > 0) { g.rest--; return; } // one nudge, then wait until it stands still again
    const miss = (x, y, h) => { const k = Math.cos(h), s = Math.sin(h), dx = g.x - x, dy = g.y - y; return Math.hypot((k * dx + s * dy) / 0.005, (k * dy - s * dx) / 0.013, wrap(g.h - h) / 0.12) / g.loose; }, after = ([, , , , f, l, t], [x, y, h]) => { const k = Math.cos(h), s = Math.sin(h); return [x + (k * f - s * l) / 1000, y + (s * f + k * l) / 1000, h + t / 1000]; };
    const at = [p.x, p.y, p.yaw], e = miss(...at); if (g.was && Math.hypot(at[0] - g.was[0], at[1] - g.was[1], (at[2] - g.was[2]) / 4) < 0.0015) (g.dud ??= new Set()).add(g.a); g.was = at; if (e < 1) { this.goTo = null; g.end(true); return; } let best = null; for (const a of NUDGES) { if (g.dud?.has(a)) continue; const q = after(a, at), one = miss(...q); if (!best || one < best.e) best = { e: one, a }; for (const b of NUDGES) { const two = miss(...after(b, q)) + 0.25; if (two < best.e) best = { e: two, a }; } } // the best one or two nudges from here
    g.a = best.a; g.cmd = best.a.slice(0, 3); g.n = best.a[3];
  }
  /** The arm folds away, so the duck has room to come close. */
  fold() { return this.run([{ name: 'Fold', q: ARM_REST.slice(0, 5), grip: 0.6, t: 1 }]); }
  /** Put down what the beak holds, gently, where the duck stands. */
  async putDown() { const it = this.mouthful; if (!it) return { worked: false, why: 'The beak is empty.' }; this.mouthful = null; await this.peck({ open: -0.087, shut: 0.4 }); this.mouthTo = 0; this.firm(); await this.wait(0.3); const p = this.at(it); return { worked: p[2] < 0.05, x: f3(p[0]), y: f3(p[1]) }; }
  /** Pick something up, carry it and put it down at a point. */
  async fetch(it, x, y) {
    if (x === undefined) { const f = this.freeSpots(it)[0]; if (!f) return { worked: false, why: 'There is no free spot the arm can reach. Move something away first.' }; ({ x, y } = f); }
    const full = () => ({ worked: false, why: 'There is no room to put it down there.', free_spots: this.freeSpots(it) }); if (!this.landings(it, x, y).length) return full(); // ask before walking, not after
    const t = await this.take(it); if (!t.worked) return t; const ways = this.landings(it, x, y); if (!ways.length) return full();
    const g = ways[0], ok = (await this.walk(...g.P, { near: 0.05 })) && this.mouthful === it && (await this.poise(...g.P, g.h, { loose: 4 })); if (this.mouthful !== it) return { worked: false, why: 'It dropped it on the way.' }; if (!ok) return { worked: false, why: 'The duck did not get there.' }; await this.putDown(); const p = this.at(it), d = Math.hypot(p[0] - x, p[1] - y); await this.stepBack(); return d < 0.07 ? { worked: true, off_cm: +(d * 100).toFixed(1) } : { worked: false, why: `It landed ${Math.round(d * 100)} cm away.` };
  }
  /** Where the duck could stand to put something down at a point, nearest first. */
  landings(it, x, y) { const s = this.duck.pose, no = this.blocked(it, 0.095), D = 0.075; return Array.from({ length: 16 }, (_, k) => k * Math.PI / 8).map((h) => ({ h, P: [x - Math.cos(h) * D, y - Math.sin(h) * D] })).filter((w) => !no(...w.P)).map((w) => ({ ...w, far: Math.hypot(w.P[0] - s.x, w.P[1] - s.y) + 0.12 * Math.abs(wrap(w.h - Math.atan2(y - s.y, x - s.x))) })).sort((a, b) => a.far - b.far); }
  /** Up to three places on the ground with room around them, where the duck can come and the arm can take over. The roomiest first. */
  freeSpots(it) {
    const out = [], half = this.outline(it).w / 2; for (const room of [0.05, 0.035, 0.022]) { const no = this.blocked(it, half + room), all = []; for (let u = 0.17; u < 0.25; u += 0.02) for (let v = -0.13; v < 0.165; v += 0.02) { if (Math.hypot(u, v) > 0.27) continue; const [x, y] = this.world(u, v); if (!no(x, y)) all.push({ x, y, far: Math.hypot(u - 0.23, v) }); }
      for (const p of all.sort((a, b) => a.far - b.far)) { if (out.length > 2) return out; if (out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.05) || !this.landings(it, p.x, p.y).length || !this.arm.ik([p.x, p.y, 0.015], { seed: this.arm.target, tol: 0.004 })) continue; out.push({ x: f3(p.x), y: f3(p.y) }); } } return out;
  }
  beside(it) { const c = this.at(it), k = this.items.filter((i) => i !== it && i !== this.mouthful).map((i) => [Math.hypot(this.at(i)[0] - c[0], this.at(i)[1] - c[1]), i]).sort((a, b) => a[0] - b[0])[0]; return k && k[0] < 0.25 ? ` The ${k[1].label.toLowerCase()} is closest.` : ''; }
  async stepBack() { this.hands = [-1, 0]; await this.wait(0.9); this.hands = null; this.duck.command.fill(0, 0, 3); }
  setBrain(b) { this.goTo?.end?.(false); this.goTo = null; this.duck.command.fill(0); this.duck.last.fill(0); this.brainT = 0; this.pecked?.(); this.brain = b || { name: 'Walk and balance', by: 'Pollen Robotics', run: this.stock, scale: 1, kind: 'walk' }; this.duckOn = true; }
  resetDuck() { if (this.off.has('duck')) this.mask('duck', false); if (this.mouthful) this.lose(); this.setBrain(this.brain.kind === 'pick' ? null : this.brain); this.duck.stand(this.home); this.mj.mj_forward(this.model, this.data); this.sync(); }
  resetArm() { this.arm.program = null; this.waiters.splice(0).forEach((f) => f()); return this.run([{ name: 'Rest', q: ARM_READY.slice(0, 5), grip: 0.6, t: 1.1 }]); }
  sync() { this.now = this.snap(); this.prev = this.now; }
  /** Dragging with the pointer: a soft pull towards a point, so physics still applies. */
  pullTo({ it, x, y, z }) { const p = this.at(it), v = this.data.qvel, k = [x - p[0], y - p[1], z - p[2]].map((d) => clamp(d * 14, -1.4, 1.4)); for (let i = 0; i < 3; i++) v[it.v + i] = k[i]; for (let i = 3; i < 6; i++) v[it.v + i] *= 0.7; }

  // ---------- trying the same thing many times ----------
  /** Repeat one job from slightly different starts, in a copy of this world. */
  /** With `each`, every try is recorded and handed over, other things move a little too, and it stops after `want` successes. */
  async trial({ item, to, tries = 10, spread = 0.012, items = this.items, from, env = this.env, foot = this.foot, want = Infinity, each }, onProgress, breathe = () => new Promise((r) => setTimeout(r))) {
    const w = new LabWorld(this.mj, this.stock), res = { ok: 0, n: 0, why: {} }; w.duckOn = false; w.stayDown = true;
    try {
      w.foot = { ...foot }; w.build(items.map((i) => ({ ...i }))); w.setEnv(env); const start = from || new Map(items.map((i) => [i.id, i.home || this.data.qpos.slice(i.q, i.q + 7)])), shift = each ? w.scatter(start, item, spread) : null;
      for (let n = 0; n < tries && res.ok < want; n++) { if (each && this.stopTrial) break;
        const d = w.data; w.mj.mj_resetData(w.model, d); const rest = ARM_READY.map((v, i) => (each && i < 5 ? v + (Math.random() - 0.5) * 0.14 : v)), moved = shift?.(); rest.forEach((v, i) => { d.qpos[w.arm.q[i]] = v; d.ctrl[w.arm.a[i]] = v; }); w.arm.target = rest; w.arm.program = null; w.duck.stand({ x: -4, y: 4 });
        for (const i of w.items) { const q = [...start.get(i.id)]; if (moved) { const [x, y] = moved.get(i.id); q[0] += x; q[1] += y; } if (i.id === item) { if (!moved) { q[0] += (Math.random() - 0.5) * 2 * spread; q[1] += (Math.random() - 0.5) * 2 * spread; } const a = (Math.random() - 0.5) * 1.2, [c, s] = [Math.cos(a / 2), Math.sin(a / 2)], [qw, qx, qy, qz] = q.slice(3); q.splice(3, 4, c * qw - s * qz, c * qx - s * qy, c * qy + s * qx, c * qz + s * qw); } d.qpos.set(q, i.q); } w.mj.mj_forward(w.model, d); w.time = 0; w.tape = each ? new Tape(w) : null;
        const it = w.items.find((i) => i.id === item), dest = typeof to === 'string' && to !== 'spot' && to !== 'hold' ? w.items.find((i) => i.id === to) : to; let r = null, k = 0;
        w.wait = (s) => new Promise((ok) => { w.timer = { end: w.time + s, ok }; }); const step = async () => { while (!r && k++ < 900) { await w.tick(); if (w.timer && w.time >= w.timer.end) { const t = w.timer; w.timer = null; t.ok(); } await null; if (k % 60 === 0) await breathe(); } };
        const job = (dest === 'hold' ? w.lift(it) : w.put(it, dest)).then((x) => (r = x)); await step(); w.stopAll(); if (w.timer) { w.timer.ok(); w.timer = null; } if (!r) r = { worked: false, why: 'It took too long.' }; const tape = w.tape; w.tape = null; each?.(r, tape); res.n++; if (r.worked) res.ok++; else res.why[r.why] = (res.why[r.why] || 0) + 1; onProgress?.(res.n, tries, res.ok); await breathe(); void job;
      }
    } finally { w.dead = true; w.arm.scratch.delete(); w.data.delete(); w.model.delete(); }
    return res;
  }
  /** New starting places: everything moves a little, nothing overlaps, and things that rest on each other stay put. */
  scatter(start, item, spread) {
    const own = this.items, lies = (i) => start.get(i.id)[2] - i.obj.size[2] / 2 > 0.012, still = new Set(own.filter(lies)); if (still.size) own.forEach((o) => { if ([...still].some((s) => s !== o && Math.hypot(start.get(s.id)[0] - start.get(o.id)[0], start.get(s.id)[1] - start.get(o.id)[1]) < Math.max(...o.obj.size) / 2)) still.add(o); });
    const r = (i) => Math.max(i.obj.size[0], i.obj.size[1]) / 2, one = (i) => { if (still.has(i)) return [0, 0]; const s = start.get(i.id), k = i.id === item ? spread : Math.min(spread, 0.015), f = () => (Math.random() - 0.5) * 2 * k; if (i.id !== item) return [f(), f()]; const [lx, ly] = this.local(s[0], s[1]), [X, Y] = this.world(clamp(lx + f(), Math.min(lx, REACH.x[0]), Math.max(lx, REACH.x[1] - 0.01)), clamp(ly + f(), Math.min(ly, REACH.y[0]), Math.max(ly, REACH.y[1]))); return [X - s[0], Y - s[1]]; };
    const gap = (a, b, ma, mb) => { const p = start.get(a.id), q = start.get(b.id); return Math.hypot(p[0] + ma[0] - q[0] - mb[0], p[1] + ma[1] - q[1] - mb[1]); };
    return () => { for (let t = 0; t < 60; t++) { const m = new Map(own.map((i) => [i.id, one(i)])); if (own.every((a, n) => own.every((b, k) => k <= n || gap(a, b, m.get(a.id), m.get(b.id)) >= Math.min(gap(a, b, [0, 0], [0, 0]), r(a) + r(b) + 0.004)))) return m; } return new Map(own.map((i) => [i.id, [0, 0]])); };
  }
  reaches(p) { const [x, y] = this.local(p[0], p[1]); return Math.hypot(x, y) < 0.36 && x > 0.12; }
  state() {
    const p = this.duck.pose, held = this.held; return { objects: this.items.map((i) => { const c = this.at(i), o = this.outline(i), under = this.items.find((k) => k !== i && k !== held && (this.inside(i, k) || this.on(i, k))); return { id: i.id, what: i.label, x: f3(c[0]), y: f3(c[1]), size_cm: i.obj.size.map((s) => +(s * 100).toFixed(1)), weight_g: Math.round(i.obj.mass * 1000), narrowest_cm: +(o.w * 100).toFixed(1), arm_can_reach: this.reaches(c) && (this.held === i || this.grip(i).no ? true : !this.planLift(i).no), ...(i.obj.hollow && { can_hold_things: true }), ...(held === i && { in_the_hand: true }), ...(this.mouthful === i && { in_the_beak: true }), ...(!this.beakFit(i).no && { beak_can_hold: true }), ...(this.onSpot(i) && { in_circle: true }), ...(under && { [this.inside(i, under) ? 'inside' : 'on_top_of']: under.id }) }; }),
      circle: { x: f3(this.spot[0]), y: f3(this.spot[1]) }, arm: { x: f3(this.foot.x), y: f3(this.foot.y), heading_deg: Math.round(this.foot.yaw * 57.3) }, duck: { x: f3(p.x), y: f3(p.y), heading_deg: Math.round(p.yaw * 57.3), fallen: this.duck.fallen, brain: this.brain.name }, world: { gravity: this.env.gravity, floor_grip: this.env.grip }, reach: 'Seen from where the arm stands, facing its heading, it reaches 0.17 to 0.29 m forward and from 0.15 right to 0.18 left. arm_can_reach says it for each object. Its fingers can hold things up to about 6.5 cm across. The duck can walk anywhere.' };
  }
  dispose() { this.dead = true; this.stopAll(); this.arm.scratch.delete(); this.data.delete(); this.model.delete(); }
}
