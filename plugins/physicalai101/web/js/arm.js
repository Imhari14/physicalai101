// The page a person's own AI works on: the arm, the duck, and one line that says what is happening.
// The duck is yours to walk with the arrow keys. The AI can move both.
import { h, toast } from './ui.js'; import { loadArm, loadDuck } from './runtime.js'; import { RobotView } from './stage.js'; import { Eyes } from './eyes.js'; import { Pilot } from './vla.js'; import { Room, loadBrain } from './room.js'; import { ARM_READY, CUBE } from './sim.js'; import { stepText } from './replay.js'; import { Companion } from './companion.js'; import { TOUCH } from './journey.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), JOB = 'put the red cube in the circle', GOAL = 'Stack all three cubes in the circle.', START = [0.255, 0.06], OTHERS = [[0.285, -0.065, 0], [0.175, -0.05, 0]];
// The duck and the arm are two simulations drawn in one room, so the duck stays out of the arm's space.
const TABLE = { x: [-0.2, 0.43], y: [-0.29, 0.29] }, ROOM = { x: [-0.6, 0.7], y: [-0.55, 0.85] }, DUCK_HOME = [0.2, 0.4], KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const onTable = (x, y) => x > TABLE.x[0] && x < TABLE.x[1] && y > TABLE.y[0] && y < TABLE.y[1], inRoom = (x, y) => x > ROOM.x[0] && x < ROOM.x[1] && y > ROOM.y[0] && y < ROOM.y[1];
/** Points to walk through so the duck goes round the table and not through it. */
export function wayRound(a, b) {
  const free = (p, q) => { for (let i = 1; i < 40; i++) if (onTable(p[0] + ((q[0] - p[0]) * i) / 40, p[1] + ((q[1] - p[1]) * i) / 40)) return false; return true; }, m = 0.03, C = [[TABLE.x[0] - m, TABLE.y[0] - m], [TABLE.x[1] + m, TABLE.y[0] - m], [TABLE.x[1] + m, TABLE.y[1] + m], [TABLE.x[0] - m, TABLE.y[1] + m]];
  let best = null; const len = (w) => w.reduce((t, p, i) => t + (i ? Math.hypot(p[0] - w[i - 1][0], p[1] - w[i - 1][1]) : 0), 0), go = (w, left) => { const p = w[w.length - 1]; if (free(p, b)) { const r = [...w, b]; if (!best || len(r) < len(best)) best = r; return; } left.forEach((c, i) => free(p, c) && go([...w, c], left.filter((_, k) => k !== i))); }; go([a], C); return best ? best.slice(1) : null;
}
export class ArmPage {
  constructor(main, { stage, sound }) { Object.assign(this, { main, stage, sound }); this.duck = {}; this.held = new Set(); this.spot = [...START]; this.run = 0; this.last = null; }
  skipIntro() {}
  async open() {
    this.host = h('div.stage.full'); this.line = h('div.arm-line', { role: 'status', 'aria-live': 'polite' }); this.root = h('div.armpage', this.host, this.line, this.pads()); this.main.replaceChildren(this.root); const ld = h('div.loading', { role: 'status' }, h('i'), 'Setting up the arm'); this.host.append(ld);
    const st = this.stage; st.show([]); st.mount(this.host); st.setCover(innerWidth > 900 ? 90 : 0); st.look({ from: innerWidth > 900 ? [1.12, 0.56, 0.4] : [2.1, 1.05, 0.5], at: [0.16, 0.02, -0.15], time: 0, orbit: innerWidth <= 900 });
    const [arm, duck] = await Promise.all([loadArm(), loadDuck()]); if (this.dead) return; ld.remove(); this.arm = arm; arm.view ??= new RobotView(arm); const v = (this.view = arm.view); v.explode(0); if (v.alive) v.bodies.forEach((_, b) => b && v.setAlive(b, 1, true)); v.place.position.set(0, 0, 0); v.place.rotation.z = 0; v.marker.visible = false; arm.pilot = null; arm.sim.driver = null; arm.onTick = null; this.eyes = arm.eyes ??= new Eyes(st.renderer, v); duck.view2 ??= new RobotView(duck); this.duckView = duck.view2; this.duck = new Companion(this.duckView, this.sound); this.duck.enter([DUCK_HOME[0], DUCK_HOME[1] + 0.16], DUCK_HOME, [1.2, 0.35]); st.show([v, this.duckView]); st.onFrame = (dt) => this.frame(dt); this.listen();
    arm.sim.reset({ cubes: [[...START, 0], ...OTHERS] }); this.recipe = arm.sim.planPick({ from: [...START, CUBE], yaw: 0 }); this.table0();
    if (!this.line.childElementCount) this.line.replaceChildren(h('span', 'Tell your AI: ', h('b', GOAL)), h('button', { onclick: (e) => navigator.clipboard.writeText(GOAL).then(() => (e.target.textContent = 'Copied'), () => toast(GOAL)) }, 'Copy'));
  }
  close() { this.dead = true; this.run++; this.ears?.abort(); this.takeOver(); this.walked?.(false); if (this.duckView) this.duckView.world.drive(0, 0, 0); if (this.stage) this.stage.onFrame = null; }

  // ---- the duck ----
  pads() { const b = (k, t, l) => h('button', { 'aria-label': l, 'data-k': k, onpointerdown: (e) => { e.preventDefault(); this.held.add(k); }, onpointerup: () => this.held.delete(k), onpointerleave: () => this.held.delete(k), onpointercancel: () => this.held.delete(k) }, t); return h('div.duck-keys', { role: 'group', 'aria-label': 'Walk the duck' }, h('span', TOUCH ? 'Walk the duck' : 'Arrow keys walk the duck'), h('div', b('left', '←', 'Turn left'), b('up', '↑', 'Walk'), b('down', '↓', 'Walk backwards'), b('right', '→', 'Turn right'))); }
  listen() { this.ears = new AbortController(); const o = { signal: this.ears.signal }; addEventListener('keydown', (e) => { const k = KEYS[e.code]; if (!k || e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; e.preventDefault(); this.held.add(k); }, o); addEventListener('keyup', (e) => this.held.delete(KEYS[e.code]), o); addEventListener('blur', () => this.held.clear(), o); }
  frame(dt) {
    const d = this.duck, w = this.duckView.world, p = w.sim.pose, c = w.sim.command, H = this.held; d.frame(Math.min(dt || 0.016, 0.05));
    if (H.size && !w.sim.fallen) { this.walked?.(false); c[0] = (H.has('up') - H.has('down')) * 0.38; c[1] = 0; c[2] = (H.has('left') - H.has('right')) * 1.3; d.home = [p.x, p.y]; d.walking = d.turning = false; d.face = [p.x + Math.cos(p.yaw), p.y + Math.sin(p.yaw)]; }
    if (c[0]) { const s = Math.sign(c[0]) * 0.09, x = p.x + s * Math.cos(p.yaw), y = p.y + s * Math.sin(p.yaw); if ((onTable(x, y) && !onTable(p.x, p.y)) || (!inRoom(x, y) && inRoom(p.x, p.y))) c[0] = 0; }
    if (this.walked) { const g = this.way[0], near = Math.hypot(g[0] - p.x, g[1] - p.y) < (this.way.length > 1 ? 0.07 : 0.055); if (near) { this.way.shift(); if (this.way.length) d.home = this.way[0]; else this.walked(true); } else if (performance.now() > this.until) this.walked(false); }
  }
  async moveDuck({ do: what, x, y }) {
    const w = this.duckView.world; if (what === 'quack') { this.duck.say('happy'); await wait(900); }
    else if (what === 'push') { const a = w.sim.pose.yaw + 1.57; w.sim.push(0.38 * Math.cos(a), 0.38 * Math.sin(a)); this.sound.thud(); await wait(2200); return { still_standing: !w.sim.fallen, duck: this.duckAt() }; }
    else {
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Give x and y.'); if (onTable(x, y)) throw new Error('That spot belongs to the arm. Keep the duck outside x -0.2 to 0.43, y -0.29 to 0.29.'); if (!inRoom(x, y)) throw new Error('Too far. Use x -0.55 to 0.65 and y -0.5 to 0.8.');
      this.walked?.(false); const p = w.sim.pose, way = wayRound([p.x, p.y], [x, y]); if (!way) throw new Error('The duck found no way there.'); this.way = way; this.duck.home = way[0]; this.duck.face = [0.2, 0]; this.until = performance.now() + 45e3;
      const ok = await new Promise((r) => { this.walked = (v) => { this.walked = null; if (!v) this.duck.home = [w.sim.pose.x, w.sim.pose.y]; r(v); }; }); return { arrived: ok, duck: this.duckAt() };
    }
    return { duck: this.duckAt() };
  }
  duckAt() { const s = this.duckView.world.sim, p = s.pose; return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), standing: !s.fallen }; }
  say(t, kind = '') { this.line.replaceChildren(h('span', t)); this.line.dataset.kind = kind; }
  table0() { this.arm.reset({ cubes: [[...this.spot, 0], ...OTHERS], pose: ARM_READY }); }
  takeOver() { if (!this.arm) return; this.arm.sim.program = null; this.pilot?.stop(); this.arm.pilot = null; this.arm.onTick = null; this.arm.waiters.splice(0).forEach((f) => f()); this.ended?.(null); this.ended = null; }
  /** A tool call from the person's own AI, coming in through the plug-in. */
  async tool(name, a) {
    this.say(stepText(name, a), 'live');
    if (name === 'reset_table') { this.run++; this.takeOver(); this.spot = [...START]; this.table0(); return this.table(); }
    if (name === 'run_brain') return this.brain(a); if (name === 'move_duck') { const r = await this.moveDuck(a); if (r.arrived === false) this.say('The duck stopped on the way.', 'bad'); return r; } if (name === 'look_at_table') return { ...this.table(), duck: this.duckAt() };
    if (name !== 'move_cube') return this.table();
    this.run++; const r = await this.moveCube(a), up = Object.values(r.table.cubes).filter((q) => q.on_top_of).length; if (!r.worked) this.say('Missed. It can try again.', 'bad'); else if (up === 2) { this.say('All three are stacked.', 'ok'); this.sound.chime(); } return r;
  }
  async brain({ brain: id, x, y }) {
    if (!['rules', 'learned'].includes(id)) throw new Error('brain must be rules or learned.'); this.takeOver(); const n = ++this.run; if (Number.isFinite(x) && Number.isFinite(y)) this.spot = [Math.max(0.175, Math.min(0.285, x)), Math.max(-0.01, Math.min(0.13, y))]; this.table0(); const moved = Math.hypot(this.spot[0] - START[0], this.spot[1] - START[1]) > 0.01; let ok;
    if (id === 'rules') { this.say('Repeats the written steps', 'live'); this.arm.sim.run(this.recipe); await this.arm.done(); await wait(400); ok = this.arm.sim.onGoal(0); } else ok = await this.look(n);
    if (n !== this.run || this.dead || ok === null) throw new Error('Stopped, because something else was started.'); ok ? this.sound.chime() : this.sound.oops(); this.say(ok ? 'It worked.' : 'It missed the cube.', ok ? 'ok' : 'bad'); this.last = { brain: id, cube_was: moved ? 'moved away from the place the rules know' : 'at the start', worked: ok }; return { ...this.last, table: this.table() };
  }
  async look(n) {
    this.say('Loads the small model', 'live'); const v = await loadBrain(); if (n !== this.run) return null; const P = (this.pilot = new Pilot(this.arm.sim, this.eyes, v)), s = this.arm.sim; this.say('Looks, moves a little, looks again', 'live'); P.start(JOB); P.blind = null; this.arm.pilot = P; let t = 0, held = 0;
    const ok = await new Promise((done) => { this.ended = done; P.onError = (e) => { toast(e.message); done(false); }; this.arm.onTick = () => { t += 0.02; held = s.onGoal(0) && s.joints[5] > 0.5 && s.site().p[2] > 0.045 ? held + 0.02 : 0; if (held > 0.4) done(true); else if (t > 15) done(false); }; }); if (n !== this.run) return null; this.ended = null; P.stop(); this.arm.pilot = null; this.arm.onTick = null; return ok;
  }
  state() { return { page: 'robot arm', ...this.table(), duck: this.duckAt(), last_brain: this.last }; }
}
// The same table and the same careful move the lessons use.
ArmPage.prototype.table = Room.prototype.table; ArmPage.prototype.moveCube = Room.prototype.moveCube;
