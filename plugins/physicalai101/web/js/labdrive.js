// Taking over in the Lab: drive the arm or the duck with the keys, and drag a whole robot somewhere else.
import { h, toast } from './ui.js'; import { pad } from './controls.js'; import { rec } from './labrecord.js';
const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey, NUM = { Numpad8: 'ArrowUp', Numpad2: 'ArrowDown', Numpad4: 'ArrowLeft', Numpad6: 'ArrowRight' };

export class Driver {
  constructor(lab) { this.L = lab; this.who = null; this.el = h('div.lab-drive', { hidden: true }); this.bar = h('div.lab-views', { role: 'group', 'aria-label': 'Drive a robot' }); this.draw(); }
  draw() { this.bar.replaceChildren(...[['arm', 'Drive the arm'], ['duck', 'Drive the duck']].map(([k, t]) => h('button', { 'aria-pressed': String(this.who === k), onclick: () => this.set(this.who === k ? null : k) }, t))); }
  /** 'arm', 'duck' or null to hand the controls back. */
  set(who) {
    const L = this.L, w = L.w; if (!w) return; this.off?.(); this.off = null; if (this.who === 'duck') { w.hands = null; w.duck.command.fill(0, 0, 3); } if (this.who) w.items.forEach((i) => (i.home = null)); this.who = null; rec.drive = false; L.st.follow = null;
    if (who && L.asking) { toast('Your AI is working here.'); who = null; } document.activeElement?.blur?.(); L.foot.classList.toggle('driving', !!who); this.el.hidden = !who; if (!who) { this.el.replaceChildren(); this.draw(); return; }
    this.who = who; L.select(null); L.result(null); L.say(''); const ac = new AbortController(), done = h('button.btn', { onclick: () => this.set(null) }, 'Done'); let el;
    if (who === 'arm') { el = rec.hand(NUM); rec.drive = true; this.off = () => { ac.abort(); rec.padOff?.(); rec.padOff = null; }; }
    else {
      if (w.brain.id) { L.home = null; w.setBrain(null); if (L.tab === 'duck') L.drawSide(); } w.stayDown = false; w.hands = [0, 0]; const K = (icon, label, short, hint, area) => ({ icon, label, short, hint, area });
      const P = pad({ ArrowUp: K('up', 'Walk', 'Walk', 'Up arrow', '1/2'), ArrowLeft: K('turnl', 'Turn left', 'Turn', 'Left arrow', '2/1'), ArrowDown: K('down', 'Walk backwards', 'Back', 'Down arrow', '2/2'), ArrowRight: K('turnr', 'Turn right', 'Turn', 'Right arrow', '2/3') }, { step: (k) => { if (this.who !== 'duck') return; w.hands = [k.has('ArrowUp') - k.has('ArrowDown'), k.has('ArrowLeft') - k.has('ArrowRight')]; if (w.goTo && L.busy !== 'walk') { w.stopped = true; w.goTo.end(false); w.goTo = null; } }, stop: () => { if (w.hands) w.hands = [0, 0]; }, also: { ...NUM, KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight' } });
      this.beakBtn = h('button.btn.primary', { title: 'Space bar', onclick: (e) => { e.currentTarget.blur(); this.beak(); } }, 'Pick up'); el = h('div.lab-pad.duck', P.el, h('div.row2', this.beakBtn, h('button.btn', { title: 'Q', onclick: (e) => { e.currentTarget.blur(); L.sound.quack('happy'); } }, 'Quack')), h('p.sub', 'Arrow keys walk and turn. Space uses the beak: pick up, put down.')); this.off = () => { P.off(); ac.abort(); }; this.follow();
    }
    addEventListener('keydown', (e) => { if (typing(e) || e.repeat) { if (e.code === 'Space' && !typing(e)) e.preventDefault(); return; } if (e.code === 'Space') { e.preventDefault(); if (who === 'duck') this.beak(); else rec.toggle(); } if (e.code === 'KeyQ' && who === 'duck') L.sound.quack('happy'); }, { signal: ac.signal });
    if (!L.tour) el.querySelector('.row2').append(done); this.el.replaceChildren(el); this.draw();
  }
  /** The camera walks along with the duck. */
  follow() { const L = this.L, st = L.st; if (this.who !== 'duck' || !L.view) return; const p = L.w.duck.pose, d = st.camera.position.clone().sub(st.controls.target), far = Math.min(1.35, Math.max(0.7, d.length())); d.setLength(far); if (d.y < 0.42) d.y = 0.42; st.look({ from: [p.x + d.x, d.y + 0.08, -p.y + d.z], at: [p.x, 0.0, -p.y], time: 0.9 }); st.follow = { bodies: [null, L.view.bodies[L.w.duck.trunk]] }; }
  frame() { if (this.beakBtn && this.who === 'duck') { const t = this.L.w.mouthful ? 'Put it down' : 'Pick up'; if (this.beakBtn.textContent !== t) this.beakBtn.textContent = t; } if (this.who === 'duck' && this.L.w.atEdge && !this.told) { this.told = true; this.L.say('That is as far as this place goes.'); } if (!this.L.w.atEdge) this.told = false; }
  /** What the beak could take from here: the nearest small thing, within a few steps. */
  near() { const w = this.L.w, p = w.duck.pose, d = (i) => { const a = w.at(i); return Math.hypot(a[0] - p.x - 0.07 * Math.cos(p.yaw), a[1] - p.y - 0.07 * Math.sin(p.yaw)); }; return w.items.filter((i) => d(i) < 0.4).sort((a, b) => !!w.beakFit(a).no - !!w.beakFit(b).no || d(a) - d(b))[0]; }
  beak() {
    const L = this.L, w = L.w; if (L.busy) return; L.tour?.tick('beak'); if (w.mouthful) { L.act(() => L.doDuck({ do: 'drop' })); return; } const it = this.near(); if (!it) { L.act(async () => { L.say('Nothing close enough. Walk up to something small.'); await w.peck(); w.mouthTo = 0; }); return; }
    const f = w.beakFit(it); if (f.no) { L.say(`The ${it.label.toLowerCase()} won’t fit. ${f.no}`, 'bad'); return; } L.act(() => L.doDuck({ do: 'pick', it }));
  }

  // ---------- dragging a whole robot ----------
  /** Which robot a body of the simulation belongs to. */
  whose(body) { const w = this.L.w, r = body > 0 ? w.model.body_rootid[body] : -1; return r === w.duck.trunk ? 'duck' : r === w.arm.id('body', 'base') ? 'arm' : null; }
  get why() { const L = this.L; return rec.tape ? 'Stop the recording first.' : L.asking ? 'Your AI is working here.' : L.busy || (L.w.arm.busy && L.w.arm.phase !== 'Rest') ? 'Wait for this one to finish.' : ''; }
  lift(who, p) {
    const L = this.L, w = L.w, at = who === 'arm' ? w.foot : w.duck.pose; if (this.why) { toast(this.why); return false; } if (who === 'arm') this.set(null); L.select(null); w.items.forEach((i) => (i.home = null)); L.home = null; w.pickUp(who); this.off0 = [at.x - p[0], at.y - p[1]]; L.sound.pop(); L.say('Let go to put it down. Q and E turn it.');
    const ac = (this.turning = new AbortController()); addEventListener('keydown', (e) => { if (typing(e) || !w.carry) return; if (e.code === 'KeyQ') w.carry.yaw += 0.2; if (e.code === 'KeyE') w.carry.yaw -= 0.2; }, { signal: ac.signal }); return true;
  }
  drag(p) { const c = this.L.w.carry; if (!c || !p) return; [c.x, c.y] = this.L.w.inBounds(...this.L.clampTo(p[0] + this.off0[0], p[1] + this.off0[1]), 0.11); this.L.aimAt = [c.x, c.y, 0.085]; }
  drop() { const L = this.L; this.turning?.abort(); L.aimAt = null; const r = L.w.setDown(); if (!r) return; this.settled(r.who); L.sound.thud(); if (r.who === 'duck') L.sound.quack('hi'); L.say(r.far ? 'Something was in the way, so it stands right next to it.' : ''); }
  /** A robot has a new place. */
  settled(who) { const L = this.L; if (who === 'arm') { rec.rebuilt(); rec.moved(); } L.w.sync(); }
  /** Turn the arm with a slider: it lifts a little, turns, and stands again when the slider rests. */
  turn(yaw) { const w = this.L.w; if (this.why && !this.t) { toast(this.why); return; } if (!w.carry) w.pickUp('arm'); w.carry.yaw = yaw; clearTimeout(this.t); this.t = setTimeout(() => { this.t = null; if (this.L.dead) return; w.setDown(); this.settled('arm'); }, 380); }
  close() { this.set(null); clearTimeout(this.t); this.turning?.abort(); if (this.L.w?.carry) this.L.w.setDown(); }
}
