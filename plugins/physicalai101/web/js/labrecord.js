// The Lab's Record tab: record the arm, let it repeat the job many times, and save it all as a LeRobot dataset.
import { h, icon, toast } from './ui.js'; import { pad } from './controls.js'; import { Tape, CAMS, FPS } from './dataset.js'; import { Cameras, makeScene, buildDataset, saveDataset } from './recorder.js';
const MAX_S = 60, MAX_EPS = 200, cl = (x, a, b) => Math.min(b, Math.max(a, x)), secs = (n) => `${(n / FPS).toFixed(1)} s`;

class Recording {
  constructor() { this.eps = []; this.saved = true; this.grip = null; addEventListener('beforeunload', (e) => { if (this.eps.length && !this.saved) e.preventDefault(); }); }
  open(lab, cache) { this.L = lab; this.cache = cache; this.scene = null; this.job = null; this.task = ''; this.drive = false; }
  close() { this.tape = null; if (this.L) this.L.st.hold = false; if (this.L?.w) { this.L.w.tape = null; this.L.w.stopTrial = true; } this.padOff?.(); this.padOff = null; this.drive = false; this.playing = null; this.L = null; }
  /** The table was rebuilt, so a running recording and the last job no longer fit it. */
  rebuilt() { this.scene = null; this.job = null; if (this.tape) { this.tape = null; this.L.w.tape = null; toast('Recording stopped, because the things on the table changed.'); this.draw(); } }
  get cams() { return (this._cams ??= new Cameras()); }
  view() { return (this.scene ??= makeScene(this.L.w, this.cache)); }
  sentence({ it, to }) { const t = it.label.toLowerCase(); return to === 'hold' ? `Pick up the ${t}` : Array.isArray(to) ? `Move the ${t}` : `Put the ${t} ${this.L.name(to)}`; }
  /** Called for every arm job, so it can be repeated later. */
  did(it, to, start) { this.job = { it, to, start, scene: this.view(), env: { ...this.L.w.env } }; if (!this.typed) this.task = this.sentence(this.job); if (this.L.tab === 'record') this.draw(); }
  /** Which room a recording happens in. With `mix`, every repeat gets a different one. */
  where() { const L = this.L; if (!this.mix) return L.place ? { ...L.place } : null; const s = L.P.starters.filter((x) => !x.gravity), one = s[Math.floor(Math.random() * s.length)], T = one.table === 'none' ? ['none'] : ['oak', 'walnut', 'white', 'steel']; return { id: one.id, turn: Math.random(), table: T[Math.floor(Math.random() * T.length)] }; }
  moved() { if (this.L?.tab !== 'record' || this.saving) return; const L = this.L; this.cams.place(L.place).then(() => { if (this.L === L && !this.playing && !this.saving) this.show(this.view(), L.w.now); }).catch(() => {}); }
  get byHandNow() { return !!this.L && this.drive && this.moving; }
  draw() { this.drawTop(); if (this.L?.tab === 'record') this.L.drawSide(); }
  /** The red button at the top of the Lab, always in view. */
  button(lab) {
    this.top = h('button.btn.rectop', { onclick: () => {
      if (this.L !== lab || !lab.w) { toast('The table is still loading.'); return; } if (this.tape) { this.stop(); return; }
      if (lab.asking) { toast('Your AI is using the table. Press Record when it is done.'); return; }
      try { this.start(); } catch (e) { toast(e.message); return; } if (lab.tab !== 'record') { lab.tab = 'record'; lab.drawSide(); } lab.say('Recording. Click an object and choose Move it, or drive the arm yourself.');
    } }); this.drawTop(); return this.top;
  }
  drawTop() { if (!this.top) return; const on = !!this.tape; this.top.classList.toggle('on', on); this.top.disabled = !!this.saving; this.topClock = on ? h('span', this.tape.seconds.toFixed(1) + ' s') : null; this.top.replaceChildren(h('i'), on ? 'Stop ' : 'Record', ...(on ? [this.topClock] : [])); }

  // ---------- one recording ----------
  start() { const w = this.L.w; if (this.L.busy || w.arm.busy) throw new Error('Wait for the arm to finish.'); this.L.select(null); this.L.result(null); this.view(); this.byHand = false; this.playing = null; w.tape = this.tape = new Tape(w); this.L.say(''); this.draw(); }
  stop() {
    const t = this.tape, L = this.L; if (!t) return; if (L.busy) { toast('Wait for the arm to finish.'); return; } this.tape = L.w.tape = null; const c = t.cut(); this.draw(); if (!c) { L.say('The arm did not move, so there is nothing to keep.'); return; }
    const ep = { ...c, task: this.words(), by: this.byHand ? 'you' : 'arm', scene: this.view(), place: this.L.place && { ...this.L.place } }; this.play(ep); const what = this.task.trim() ? null : h('input', { type: 'text', maxlength: '120', placeholder: 'Put the strawberry in the bowl', 'aria-label': 'What was the job?' }), keep = () => { if (what) { if (!what.value.trim()) { toast('Write the job in a few words first. The model learns from them.'); what.focus(); return; } this.task = what.value.trim(); this.typed = true; ep.task = this.words(); } this.add(ep); L.result(null); };
    L.result(h('div', h('p', h('b', `Recorded ${secs(ep.n)}.`), ' Did the arm do the job? Keep only the good ones, because a model copies mistakes too.'), what && h('label.lab-what', 'What was the job?', what), h('div.row2', h('button.btn.primary', { onclick: keep }, 'Keep it'), h('button.btn', { onclick: () => L.result(null) }, 'Throw it away'))));
  }
  words() { return (this.task || 'Move something').trim().slice(0, 120); }
  add(ep) { if (this.eps.length >= MAX_EPS) throw new Error(`That is ${MAX_EPS} recordings. Save them first.`); this.eps.push(ep); this.saved = false; this.draw(); }

  // ---------- the arm repeats a job ----------
  async copies(count, job = this.job, task = this.words()) {
    const L = this.L, w = L.w; if (!job) throw new Error('Let the arm move something first.'); count = cl(Math.round(count), 1, Math.min(50, MAX_EPS - this.eps.length)); if (count < 1) throw new Error(`That is ${MAX_EPS} recordings. Save them first.`);
    return L.job(async () => {
      const bar = h('i'), text = h('p', 'The arm is repeating the job'); w.stopTrial = false; L.say(''); L.result(h('div', text, h('div.bar', bar))); let kept = 0; const key = typeof job.to === 'object' && !Array.isArray(job.to) ? job.to.id : job.to;
      const r = await w.trial({ item: job.it.id, to: key, items: job.scene.items, from: job.start, env: job.env, spread: 0.03, tries: count * 2 + 4, want: count, each: (res, tape) => { const c = res.worked && tape.cut(); if (c) { this.eps.push({ ...c, task, by: 'arm', scene: job.scene, place: this.where() }); kept++; } } }, (n, _, ok) => { bar.style.width = `${(100 * ok) / count}%`; text.textContent = `Kept ${ok} of ${n} tries`; }); if (this.L !== L) return null;
      this.saved = !this.eps.length; const why = Object.entries(r.why).map(([t, n]) => `${t.replace(/\.$/, '')} (${n === 1 ? 'once' : n + ' times'})`).join(', '); L.result(h('div', h('p', h('b', `${kept} new recordings.`), ` It took ${r.n} tries. Things started in a slightly different place each time.${kept < r.n ? ' The failed ones were thrown away.' : ''}`), why && h('p.sub', 'What went wrong: ' + why + '.'))); this.draw(); if (kept) { L.sound.chime(); this.play(this.eps.at(-1)); } return { kept, tries: r.n, what_went_wrong: r.why, recordings_now: this.eps.length };
    });
  }

  // ---------- saving ----------
  async save(name) {
    const L = this.L; if (!this.eps.length) throw new Error('There is nothing to save yet.'); if (this.saving) throw new Error('It is still being saved.'); const eps = [...this.eps], bar = h('i'), text = h('p', 'Drawing the camera pictures'); this.saving = true; this.playing = null; let stop = false; const st = L.st; st.hold = true; // the graphics chip draws the recordings instead
    const card = (el) => { if (this.L) this.L.result(el); else toast(el.textContent.slice(0, 160)); }; L.say(''); card(h('div', text, h('div.bar', bar), h('button.btn', { onclick: () => (stop = true) }, 'Cancel'))); this.draw(); const t0 = performance.now();
    try {
      const files = await buildDataset(this.cams, name, eps, (k) => { bar.style.width = `${k * 96}%`; const left = ((performance.now() - t0) / 1000 / Math.max(k, 0.02)) * (1 - k); text.textContent = k > 0.06 ? `Drawing the camera pictures, about ${Math.max(1, Math.round(left))} s left` : 'Drawing the camera pictures'; }, () => stop, (n) => { const e = this.eyes?.[CAMS.indexOf(n)]; if (e?.isConnected) e.getContext('2d').drawImage(this.cams.canvas, 0, 0, e.width, e.height); }); if (!files) { this.L?.result(null); return null; }
      text.textContent = 'Writing the files'; const d = await saveDataset(name, files); this.saved = this.eps.length === eps.length; const cmd = `lerobot-train --dataset.repo_id=local/${d.name} --dataset.root="${d.path}" --policy.type=act --policy.push_to_hub=false --output_dir=outputs/${d.name}`; const copy = (t, m) => async () => { try { await navigator.clipboard.writeText(t); toast(m); } catch { toast('The browser did not allow copying.'); } };
      card(h('div', h('p', h('b', 'Saved. '), `${eps.length} ${eps.length === 1 ? 'recording' : 'recordings'}, ${(d.bytes / 1e6).toFixed(0) || 1} MB, in LeRobot format.`), h('p.lab-path', d.path), h('div.row2', h('button.btn.primary', { onclick: copy(d.path, 'Folder copied.') }, 'Copy the folder path'), h('button.btn', { onclick: copy(cmd, 'Command copied. Run it where LeRobot is installed.') }, 'Copy the training command')))); L.sound.chime(); return { folder: d.path, recordings: eps.length, frames: eps.reduce((s, e) => s + e.n, 0), megabytes: Math.round(d.bytes / 1e6), training_command: cmd };
    } catch (e) { this.L?.result(null); throw e; } finally { st.hold = false; this.saving = false; this.draw(); }
  }

  // ---------- pictures ----------
  show(scene, pose) { if (!this.eyes?.[0].isConnected) return; this.cams.pose(scene, pose); this.cams.r.shadowMap.needsUpdate = true; CAMS.forEach((n, i) => { this.cams.draw(n); this.eyes[i].getContext('2d').drawImage(this.cams.canvas, 0, 0, this.eyes[i].width, this.eyes[i].height); }); }
  async play(ep) { this.playing = { ep, t0: 0 }; await this.cams.place(ep.place).catch(() => {}); if (this.playing?.ep !== ep) return; this.playing.t0 = performance.now(); const go = () => { const p = this.playing; if (!p || p.ep !== ep || this.saving) return; const i = Math.floor(((performance.now() - p.t0) / 1000) * FPS); if (i >= ep.n) { this.playing = null; this.moved(); return; } if (i % 2 === 0) this.show(ep.scene, ep.pose[i]); requestAnimationFrame(go); }; go(); }
  frame() {
    const w = this.L.w; if (this.tape) { for (const c of [this.clock, this.topClock]) if (c) c.textContent = this.tape.seconds.toFixed(1) + ' s'; if (this.tape.seconds > MAX_S && !this.L.busy) { toast(`A recording can be ${MAX_S} seconds long.`); this.stop(); } }
    if (this.grip !== null && !w.arm.busy) { const g = w.arm.target[5], d = cl(this.grip - g, -0.04, 0.04); w.arm.setTarget(5, g + d); if (Math.abs(this.grip - g) < 0.005) this.grip = null; } if (!this.playing && !this.saving && this.L.tab === 'record' && w.steps % 32 === 0) this.show(this.view(), w.now);
  }
  /** Open the hand if it is closed, close it if it is open. */
  toggle() { const a = this.L.w.arm; if (!a.busy) { this.byHand = true; this.grip = (this.grip ?? a.target[5]) > 0.35 ? -0.12 : 1.2; } }
  hand(also = {}) {
    let p = null, r0 = 0; const w = this.L.w, a = () => w.arm, K = (ic, label, hint, area) => ({ icon: ic, label, short: label, hint, area });
    const P = pad({ ArrowUp: K('up', 'Away', 'Up arrow', '1/2'), ArrowLeft: K('left', 'Left', 'Left arrow', '2/1'), ArrowDown: K('down', 'Closer', 'Down arrow', '2/2'), ArrowRight: K('right', 'Right', 'Right arrow', '2/3'), KeyW: K('up', 'Raise', 'W', '1/4'), KeyS: K('down', 'Lower', 'S', '2/4'), KeyQ: K('turnl', 'Turn', 'Q', '1/1'), KeyE: K('turnr', 'Turn', 'E', '1/3') },
      { step: (k, dt) => { if (a().busy) return; this.byHand = this.moving = true; if (!p) { p = [...a().site().p]; r0 = a().target[4] - a().target[0]; } const v = 0.1 * dt, n = [...p]; const c = this.L.st, dx = c.controls.target.x - c.camera.position.x, dy = c.camera.position.z - c.controls.target.z, m = Math.hypot(dx, dy) || 1, up = (k.has('ArrowUp') - k.has('ArrowDown')) * v / m, side = (k.has('ArrowRight') - k.has('ArrowLeft')) * v / m; n[0] += dx * up + dy * side; n[1] += dy * up - dx * side; // as seen on the screen
         n[2] = Math.max(0.012, n[2] + (k.has('KeyW') - k.has('KeyS')) * v); r0 += (k.has('KeyQ') - k.has('KeyE')) * 1.2 * dt; const q = a().ik(n); if (!q) return; p = n; for (let i = 0; i < 4; i++) a().setTarget(i, q[i]); a().setTarget(4, r0 + q[0]); }, stop: () => { p = null; this.moving = false; }, also });
    this.padOff = P.off; const g = (v) => () => { if (!w.arm.busy) { this.byHand = true; this.grip = v; } }; const key = (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return; if (e.code === 'KeyO') g(1.2)(); if (e.code === 'KeyC') g(-0.12)(); }; addEventListener('keydown', key); this.padOff = () => { P.off(); removeEventListener('keydown', key); };
    return h('div.lab-pad', P.el, h('div.row2', h('button.btn', { title: 'O', onclick: g(1.2) }, 'Open'), h('button.btn', { title: 'C', onclick: g(-0.12) }, 'Close')), h('p.sub', 'Arrow keys move the hand, W and S raise and lower it, Q and E turn it. Space: fingers.'));
  }

  // ---------- the tab ----------
  panel() {
    const L = this.L, busy = (f) => () => f().catch((e) => { L.say(''); toast(e.message); }), eye = (t) => { const c = h('canvas', { width: 240, height: 180 }); return [c, h('figure', c, h('figcaption', t))]; }, [a, fa] = eye('Front camera'), [b, fb] = eye('Wrist camera'); this.eyes = [a, b]; const S = (t, ...x) => h('section', h('h3', t), ...x);
    const task = h('input', { type: 'text', maxlength: '120', value: this.task, placeholder: 'Put the strawberry in the bowl', 'aria-label': 'The job in words', oninput: () => { this.task = task.value; this.typed = !!task.value.trim(); } }), name = h('input', { type: 'text', maxlength: '60', value: this.name || 'so101-lab', 'aria-label': 'Name of the dataset', oninput: () => (this.name = name.value) }), total = this.eps.reduce((s, e) => s + e.n, 0);
    setTimeout(() => this.moved());
    return [h('div.lab-eyes', fa, fb), S('The job in words', task),
      S('Record it', h('p.sub', 'Press Record. Then click an object and choose Move it, or drive the arm yourself.'), h('div.row2', this.tape ? h('button.btn.recbtn.on', { onclick: () => this.stop() }, h('i'), 'Stop ', (this.clock = h('span', this.tape.seconds.toFixed(1) + ' s'))) : h('button.btn.primary.recbtn', { disabled: this.saving, onclick: () => { try { this.start(); } catch (e) { toast(e.message); } } }, h('i'), 'Record'), h('button.btn', { onclick: () => L.driver.set('arm') }, 'Drive it yourself'))),
      S('Let the arm repeat it', this.job ? h('p.sub', `Last job: ${this.sentence(this.job).toLowerCase()}. It starts a little differently each time, and only the tries that work are kept.`) : h('p.sub', 'Let the arm move something first. Then it can repeat that job for you.'), this.job && h('div.row2', [10, 25, 50].map((n) => h('button.btn', { disabled: !!this.tape || this.saving, onclick: busy(() => this.copies(n)) }, `${n} times`))), h('label.lab-check', h('input', { type: 'checkbox', checked: !!this.mix, onchange: (e) => (this.mix = e.currentTarget.checked) }), 'A different room each time'), h('p.sub', 'A model that has seen many rooms is less confused by a new one.')),
      S(`Your recordings${this.eps.length ? ` (${this.eps.length})` : ''}`, this.eps.length ? [h('p.sub', `${Math.round(total / FPS)} seconds in all. They stay here until you close this page.`), h('div.lab-eps', this.eps.map((e, i) => h('div.lab-saved', h('button', { title: 'Watch it', onclick: () => this.play(e) }, `${i + 1}. ${e.task}`, h('small', secs(e.n))), h('button.x', { 'aria-label': `Delete recording ${i + 1}`, disabled: this.saving, onclick: () => { this.eps.splice(i, 1); this.saved = !this.eps.length; this.draw(); } }, icon('close')))))] : h('p.sub', 'Nothing yet.')),
      this.eps.length ? S('Save for LeRobot', h('form.lab-hf', { onsubmit: (e) => { e.preventDefault(); busy(() => this.save(name.value.trim() || 'so101-lab'))(); } }, name, h('button.btn.primary', { type: 'submit', disabled: this.saving || !!this.tape }, 'Save dataset')), h('p.sub', 'It is saved on this computer only, as joint positions and two camera videos.')) : null];
  }
  /** For the learner's AI. */
  async tool(a, item) {
    const L = this.L; if (a.do === 'list') return { recordings: this.eps.length, seconds: Math.round(this.eps.reduce((s, e) => s + e.n, 0) / FPS), tasks: [...new Set(this.eps.map((e) => e.task))], saved: this.saved };
    if (a.do === 'save') { const name = String(a.name || 'so101-lab'); if (!this.eps.length) throw new Error('There are no recordings yet. Use do: "repeat" first.'); if (this.saving) throw new Error('It is still being saved.'); const n = this.eps.length; this.save(name).catch((e) => { L.say(e.message, 'bad'); }); return { started: true, recordings: n, note: 'The page is now drawing the videos and shows the folder when it is done. This can take a few minutes. Do not call save again.' }; }
    if (a.do !== 'repeat') throw new Error('do: repeat, save or list'); const it = item(a.object), to = !a.to || a.to === 'hold' ? 'hold' : a.to === 'circle' ? 'spot' : item(a.to), w = L.w; if (w.held) throw new Error('The hand is holding something. Put it down first.'); const start = new Map(w.items.map((i) => [i.id, w.data.qpos.slice(i.q, i.q + 7)])), job = { it, to, start, scene: this.view(), env: { ...w.env } }; this.job = job; if (a.mix_rooms !== undefined) this.mix = !!a.mix_rooms; this.typed = !!a.task; this.task = a.task ? String(a.task).slice(0, 120) : this.sentence(job); L.tab = 'record'; this.draw(); return this.copies(a.count || 10);
  }
}
export const rec = new Recording();
