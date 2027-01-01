// The room: the robot fills the page, and the interface grows out of it.
import * as THREE from '../vendor/three/three.module.js'; import { h, icon, post, toast, madeBy } from './ui.js'; import { loadArm, loadDuck, wilson } from './runtime.js'; import { RobotView } from './stage.js'; import { Eyes } from './eyes.js';
import { VLA, Pilot, meaning } from './vla.js'; import { Expert, randomScene } from './expert.js'; import { ArmSim, CUBE, COLORS, ARM_READY } from './sim.js'; import { Pieces, PARTS, TYPES, partOfBody } from './pieces.js'; import { STEPS, FAR_VIEW, NEAR_VIEW, TOUCH } from './journey.js'; import { Companion } from './companion.js'; import { MotorView } from './motor.js'; import { TakeOut } from './takeout.js'; import { Replay } from './replay.js';
// Separated targets keep the two language and camera comparisons reproducible.
const brainsTable = [[0.22, 0.02, 0.3], [0.27, 0.09, 0], [0.19, 0.1, 0]]; // a table all three brains can manage
const comparisonTable = [[0.245, 0, 0], [0.225, 0.125, 0], [0.195, -0.105, 0]];
/** How close an imagined arm is, as a colour: cold, warmer, hot, very hot. */
const WARMTH = (miss) => (miss > 0.08 ? 0x7d93b8 : miss > 0.04 ? 0xe0a92e : miss > 0.01 ? 0xf0873a : 0xe5484d);
const J = Object.keys(PARTS), wait = (ms) => new Promise((r) => setTimeout(r, ms));
let brain; export const loadBrain = () => (brain ??= VLA.load().catch((e) => { brain = null; throw e; }));

export class Room {
  constructor(main, { S, save, stage, sound, at, onStep, ai }) { Object.assign(this, { main, S, save, stage, sound, at, onStep, ai }); this.flags = {}; this.covered = null; this.saying = ''; this.mode = 'ask'; }
  get awake() { return J.filter((j) => this.S.lessons['part:' + j]).length; }
  mark(id) { if (this.S.lessons[id]) return false; this.S.lessons[id] = { done: true, at: new Date().toISOString() }; this.save(); return true; }

  async open() {
    this.host = h('div.stage.full'); this.caption = h('div.caption'); this.said = h('div.said', { role: 'status', 'aria-live': 'polite' });
    this.input = h('input', { type: 'text', 'aria-label': 'Ask or tell the robot', maxlength: '300', autocomplete: 'off', onfocus: () => this.input.select() }); this.sendB = h('button.send', { type: 'submit', 'aria-label': 'Send' }, icon('send'));
    this.modeB = h('div.mode', { role: 'group', 'aria-label': 'Who are you talking to' }, h('button', { type: 'button', onclick: () => this.setMode('robot') }, 'Robot'), h('button', { type: 'button', onclick: () => this.setMode('ask') }, 'Tutor'));
    this.bar = h('form.askbar', { onsubmit: (e) => { e.preventDefault(); this.submit(); } }, this.modeB, this.input, this.sendB); this.chips = h('div.askchips');
    this.main.replaceChildren(h('div.room.no-chat', this.host, this.caption, (this.foot = h('div.foot', this.said, this.chips, this.bar)))); const st = this.stage; st.show([]); st.setCover(0); st.mount(this.host); st.look({ from: [1.15, 0.62, 0.95], at: [0.16, 0.12, 0], time: 0, orbit: false });
    this.bar.inert = true; this.modeB.hidden = true; this.chips.inert = true; const want = [this.at, new URLSearchParams(location.search).get('step')].find((x) => STEPS.some((s) => s.id === x)); if (!want) { this.introText(); } const ld = h('div.loading', { role: 'status' }, h('i'), 'Unpacking the robot'); this.host.append(ld);
    const [arm, duck] = await Promise.all([loadArm(), loadDuck()]); if (this.dead) return; ld.remove();
    this.warm = duck.canWalk; this.arm = arm; arm.view ??= new RobotView(arm); this.view = arm.view; duck.view2 ??= new RobotView(duck); this.duckView = duck.view2; this.eyes = arm.eyes ??= new Eyes(st.renderer, this.view); this.duck = new Companion(this.duckView, this.sound);
    this.view.place.position.set(0, 0, 0); this.view.place.rotation.z = 0; this.view.marker.visible = false; this.props(); arm.sim.driver = null; arm.pilot = null; arm.onTick = () => this.tick(); st.show([this.view, this.duckView]); this.pieces = new Pieces(this.host.parentElement, this);
    arm.reset({ pose: ARM_READY, cubes: [[0.27, 0.1, 0.2], [0.29, 0.02, 0], [0.2, 0.06, -0.2]] }); this.view.explode(0); this.bar.inert = false; this.chips.inert = false;
    this.view.bodies.forEach((_, b) => b && b < partOfBody.length && this.view.setAlive(b, 1, true));
    this.duck.enter(this.awake || want ? [0.05, 0.47] : [0.3, 0.95], [0.03, 0.46], [0.8, -0.3]); duck.canWalk().then(() => (this.duckWalks = true), () => {}); this.touch(); st.onFrame = (dt) => this.frame(dt);
    if (want) this.S.step = want; this.seat(1.6); if (this.introOn) this.intro(); else this.go(this.resume());
  }
  resume() { return (STEPS.find((s) => s.id === this.S.step) || STEPS.find((s) => !this.S.lessons[s.id]) || STEPS.at(-1)).id; }
  seat(time) { this.stage.look({ from: [0.86, 0.42, 0.62], at: [0.17, 0.1, -0.03], time }); }

  // ---- the opening: the arm comes together, hears a sentence, looks, decides and moves. That is physical AI. ----
  introText() {
    this.introOn = true; const room = this.host.parentElement; room.classList.add('intro');
    this.caption.replaceChildren(h('h1', 'Give AI a body.'), h('p', 'That’s physical AI. Two small robots live on this page. Drive them yourself, learn what makes them move, or let your own AI take over.'), h('div.acts', h('a.btn.primary.big', { href: '#/wander' }, 'Play with the robots', icon('arrow')), h('button.btn.big', { onclick: () => this.begin() }, this.S.lessons.wake ? 'Back to the lessons' : 'Learn how they work')), h('p.free', 'Free, in your browser. No robot needed. ', madeBy())); this.caption.classList.add('in'); this.drawAi();
    this.loopEl = h('div.loop3', ['Look', 'Decide', 'Move'].map((t) => h('span', t))); this.pill = h('div.order', h('span'), h('i', icon('send'))); this.order = h('div.demo', { 'aria-hidden': 'true' }, this.loopEl, this.pill); room.append(this.order);
  }
  drawAi() {}
  async intro() {
    const s = this.arm.sim, still = matchMedia('(prefers-reduced-motion: reduce)').matches, on = () => this.introOn && !this.dead, light = (n) => [...this.loopEl.children].forEach((e, i) => e.classList.toggle('lit', i === n));
    this.step = STEPS[0]; this.finished = true; this.eyesOn(false); this.view.bodies.forEach((_, b) => b && b < partOfBody.length && this.view.setAlive(b, 1, true)); this.arm.reset({ pose: ARM_READY, cubes: [[0.25, 0.09, 0.2], [0.27, 0, 0], [0.19, 0.05, -0.2]] }); this.duck.enter([0.05, 0.8], [0.03, 0.46], [0.8, -0.3]); if (this.early) { this.begin(); return; }
    this.stage.look({ from: [1.35, 0.7, 0.85], at: [0.13, 0.17, -0.02], time: 0, shift: 0.14 }); this.view.explode(still ? 0 : 1.5); this.stage.look({ from: innerWidth > 900 ? [0.98, 0.35, 0.6] : [0.92, 0.36, 0.56], at: [0.14, innerWidth > 900 ? 0.088 : 0.12, -0.01], time: 2.6, shift: 0.14 });
    if (!still) { let t = -0.35; await new Promise((ok) => { this.build = (dt) => { t += Math.min(dt, 0.05); const u = Math.max(0, Math.min(1, t / 1.9)), e = u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2; this.view.explode(1.5 * (1 - e)); if (u >= 1) { this.build = null; ok(); } }; }); } if (!on()) return; this.sound.thud(); this.duck.say('happy');
    const span = this.pill.firstChild, jobs = [['red', 'place'], ['blue', 'lift'], ['green', 'place'], ['blue', 'place']];
    for (let n = 0; on(); n = (n + 1) % jobs.length) {
      const [color, skill] = jobs[n], text = skill === 'place' ? `Put the ${color} cube in the circle` : `Pick up the ${color} cube`; if (this.shown) { light(-1); await this.arm.moveTo(ARM_READY, 0.6, 0.9); if (!on()) return; randomScene(s.goal).forEach((c, i) => s.placeCube(i, c)); s.forward(); this.arm.sync(); this.sound.pop(); await wait(500); } this.shown = true;
      this.order.classList.remove('sent'); this.order.classList.add('on'); for (let i = 1; i <= text.length && on(); i++) { span.textContent = text.slice(0, i); await wait(still ? 0 : 36); } await wait(250); if (!on()) return; this.order.classList.add('sent');
      this.duck.look = s.cubeAt(COLORS.indexOf(color)); light(0); await wait(650); light(1); await wait(650); if (!on()) return; light(2);
      const x = new Expert(s, { color, skill }); let t = 0; await new Promise((ok) => { this.job = ok; s.driver = (dt) => { t += dt; this.duck.look = s.site().p; if (x.done || t > 12) { s.driver = null; this.job = null; ok(); } else x.step(dt); }; }); if (!on()) return; this.duck.look = null; this.duck.say('happy'); await wait(1300);
    }
  }
  skipIntro() { if (!this.introOn) return; this.introOn = false; this.build = null; this.tracing = false; this.path3 = []; this.order?.remove(); this.host.parentElement.classList.remove('intro'); this.finished = false; this.view?.explode(0); this.takeOver(); this.seat(1.6); }
  /** From "look what it can do" to "now you": the demo stops and it is the learner's turn to move the arm. */
  begin() {
    if (!this.arm || !this.step) { this.early = true; return; } this.skipIntro(); this.warm?.().catch(() => {}); const s = this.arm.sim, id = this.S.lessons.wake ? this.resume() : 'wake';
    [[0.27, 0.1, 0.2], [0.29, 0.02, 0], [0.2, 0.06, -0.2]].forEach((c, i) => s.placeCube(i, c)); s.forward(); this.arm.sync(); this.go(id);
  }
  close() { clearTimeout(this.getReady); this.take?.end(true); this.take = null; this.player?.stop(); this.dead = true; this.view && (this.view.marker.visible = false); this.duckView && (this.duckView.world.sim.policyOn = true); this.takeOver(); this.pieces?.off(); this.unprops?.(); this.untouch?.(); clearInterval(this.iv); if (this.arm) { this.arm.onTick = null; this.arm.pilot = null; this.arm.sim.driver = null; this.pilot?.stop(); this.view.explode(0); this.view.bodies.forEach((_, b) => b && b < partOfBody.length && this.view.setAlive(b, 1, true)); } this.stage.onFrame = null; }

  // ---- where things are, for threads and the duck's gaze ----
  joint(n) { const s = this.arm.sim, b = s.model.jnt_bodyid[s.id('joint', J[n])], g = this.view.bodies[b].position; return [g.x, g.y, g.z]; }
  camera(k) { return k ? this.wristCam.at() : [0.55, 0, 0.36]; }
  cube(c) { return this.arm.sim.cubeAt(Math.max(0, COLORS.indexOf(c))); }

  /** Things drawn in the scene for the learner only. The robot's own cameras do not see any of it. */
  props() {
    const P = this.view.place, own = new THREE.Group(), blue = 0x2f6fed; own.traverse((o) => (o.userData.ui = true)); P.add(own); const ui = (o) => { o.userData.ui = true; o.raycast = () => {}; return o; }, line = (c, o = 1) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o });
    const camBody = () => { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0x23262d, roughness: 0.5 }); g.add(ui(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 0.014), m))); const l = ui(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.01, 20), m)); l.rotation.x = Math.PI / 2; l.position.z = -0.011; g.add(l); return g; };
    const cone = (f, d) => { const t = Math.tan((f / 2) * Math.PI / 180) * d, c = [[-t, -t, -d], [t, -t, -d], [t, t, -d], [-t, t, -d]], v = []; c.forEach((p, i) => v.push(0, 0, 0, ...p, ...p, ...c[(i + 1) % 4])); return ui(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), line(blue, 0.35))); };
    this.tableCam = camBody(); this.tableCam.position.copy(this.eyes.table.position); this.tableCam.quaternion.copy(this.eyes.table.quaternion); this.tableCam.add(cone(42, 0.11)); own.add(this.tableCam);
    const w = camBody(); w.scale.setScalar(0.8); w.position.copy(this.eyes.wrist.position); w.quaternion.copy(this.eyes.wrist.quaternion); w.add(cone(72, 0.055)); const hand = this.view.bodies[this.arm.sim.model.site_bodyid[this.arm.sim.tcp]]; hand.add(w); this.wristCam = w; w.at = () => { const p = w.getWorldPosition(new THREE.Vector3()); return [p.x, -p.z, p.y]; };
    this.future = Array.from({ length: 16 }, (_, i) => { const o = ui(new THREE.Mesh(new THREE.SphereGeometry(0.0045 - i * 0.00012, 12, 8), new THREE.MeshBasicMaterial({ color: blue, transparent: true, opacity: 0.95 - i * 0.05 }))); o.visible = false; own.add(o); return o; });
    this.trails = new THREE.Group(); own.add(this.trails); this.mine = ui(new THREE.Line(new THREE.BufferGeometry(), line(0xb98500, 0.9))); this.mine.frustumCulled = false; own.add(this.mine); this.path3 = [];
    this.arc = new THREE.Group(); own.add(this.arc);
    this.grip = h('div.grip', { 'aria-hidden': 'true' }, h('i'), h('span', 'Pull me')); this.grip.hidden = true; this.host.append(this.grip);
    this.unprops = () => { P.remove(own); hand.remove(w); this.grip.remove(); };
  }
  /** Pull the arm apart and step back far enough to see all of it. */
  pull(k) { if (this.dead || (!k && !this.view.apart)) return; this.view.explode(k); this.stage.look({ from: [0.86 + 0.42 * k, 0.42 + 0.2 * k, 0.62 + 0.3 * k], at: [0.17, 0.1 + 0.085 * k, -0.03], time: 0.6 }); }
  eyesOn(on) { this.tableCam.visible = on; this.wristCam.visible = on; }

  // ---- the path ----
  go(id) {
    this.take?.end(true); this.take = null; const opened = this.view.apart || 0, before = this.motorOn; if (!this.getReady) this.getReady = setTimeout(() => this.warmMotor(), 1500);
    this.skipIntro();
    const s = STEPS.find((x) => x.id === id) || STEPS[0]; this.step = s; this.flags = {}; this.S.step = s.id; if (location.hash.startsWith('#/home') || !location.hash) history.replaceState(null, '', '#/home/' + s.id); this.finished = false; this.composed = false; this.cueUsed = false; this.sent = ''; this.slid = 0; this.aim = null; this.pulling = false; this.cueMoves = this.moves; this.takeOver(); this.covered = null; if (this.pilot) this.pilot.blind = null; const out = s.id === 'motor' && !before && !matchMedia('(prefers-reduced-motion: reduce)').matches; if (!out) this.pull(0); this.clearTrails(); this.path3 = []; this.asGoal = false; this.duckOn(true); this.setScene(s, out);
    if (s.id === 'duck' && !this.duckWalks) this.duck.enter([0.05, 0.47], [0.03, 0.46], [0.8, -0.3]); // its walking brain is still downloading, so it can't walk in
    this.eyesOn(!!s.pieces?.some((p) => p.type === 'camera')); if (s.robot) this.wakeBrain().catch(() => this.note('The model could not load.', 'Reload the page, then try again.')); this.setMode(s.agent ? 'goal' : s.robot ? 'robot' : 'ask'); this.modeB.hidden = !s.robot; this.host.parentElement.classList.toggle('only-guide', s.id === 'model'); if (s.id !== 'wake' && this.awake < 6) this.wakeAll();
    if (s.id === 'amount') this.arm.reset();
    if (s.id === 'run') { this.arm.reset({ cubes: comparisonTable }); this.saying = ''; }
    this.pieces.live.filter((p) => p.el.dataset.at).forEach((p) => this.pieces.drop(p.key)); // a guided card always starts from its first part
    s.start?.(this); if (!s.start) this.S.lessons.wake && this.arm.sim.site().p[2] < 0.05 && this.arm.moveTo(ARM_READY, 0.6, 1); const begin = () => { this.take = null; if (this.step !== s || this.composed) return; this.say(s.title, s.text); this.pieces.show((s.pieces || []).filter((p) => !p.later)); };
    if (out) { this.caption.replaceChildren(); this.pieces.show([]); this.view.explode(opened); this.stage.fly = null; this.warmMotor().then(() => { if (this.dead || this.step !== s || this.take) return; this.take = new TakeOut({ stage: this.stage, arm: this.view, motor: this.motor, view: s.view, apart: opened, sound: this.sound, say: (t) => this.say(t), done: () => { this.motor.coming = true; begin(); } }); }); } else begin(); this.dots(); this.said.textContent = '';
  }
  /** In a lesson the sentence box and the result of what you did belong in the guide too. */
  asks() { return !!this.step && !this.composed && !this.introOn; }
  say(title, text, more = []) { this.hintEl = h('p.hint2'); this.base = text || ''; this.textEl = h('p.do', this.base); this.caption.replaceChildren(...[h('h1', title), this.textEl, this.hintEl, more.some(Boolean) && h('div.acts', more)].filter(Boolean)); this.caption.classList.remove('in'); void this.caption.offsetWidth; this.caption.classList.add('in'); requestAnimationFrame(() => this.pieces?.place()); }
  dots() { this.onStep?.(); }
  finish() {
    if (this.finished) return; this.finished = true; this.mark(this.step.id); this.sound.chime(); this.duck.say('happy'); this.dots(); const nx = STEPS[STEPS.indexOf(this.step) + 1]; const b = this.step.to ? h('a.btn.primary.big', { href: this.step.to }, this.step.next, icon('arrow')) : nx && h('button.btn.primary.big', { onclick: () => this.go(nx.id) }, this.step.next || 'Keep going', icon('arrow'));
    if (this.step.id === 'wake') { this.closePart(); this.pieces.show([]); this.wakeAll(); this.takeOver(); this.pinch(); }
    if (this.step.id === 'duck') for (const x of [...this.pieces.live]) if (x.spec.type === 'note') this.pieces.drop(x.key); // it is lying down now: do not cover it
    const after = typeof this.step.after === 'function' ? this.step.after(this) : this.step.after;
    if (after) { const [, head, rest] = after.match(/^(.+?[.!?])\s*(.*)$/s); this.say(head, rest, [b]); } else { this.caption.append(h('div.acts', b)); this.pieces.place(); }
    if (!nx) this.caption.append(h('p.free', madeBy())); // the last lesson
  }
  /** What stands on the table: the arm, or one motor taken out of it. The camera moves to whatever the step is about. */
  setScene(s, out) { // `out`: the motor is about to be taken out of the arm, so the arm stays on screen
    const was = !!this.motorOn || !!this.viewed; this.motorOn = !!s.motor; this.viewed = !!s.view; if (s.motor) { this.motor ??= new MotorView(); this.motor.mode(s.motor); } if (!out) this.stage.show(s.id === 'duck' ? [this.duckView] : s.motor ? [this.motor] : ['inside', 'byhand', 'reach', 'how', 'classic'].includes(s.id) ? [this.view] : [this.view, this.duckView]); 
    this.duck.home = s.id === 'duck' ? [0.05, 0.45] : s.motor ? [-0.16, 0.36] : [0.03, 0.46]; if (s.view) { if (!out) this.stage.look({ ...s.view, time: 1.5 }); } else if (was) this.seat(1.5);
    this.view.marker.visible = false; this.ballAt = null; this.light(null); this.bones(null); this.guess = this.swing = null; this.farOut = false; this.clearPlan(); this.input.value = '';
  }
  /** Build the motor and its see-through material while nobody is waiting, so taking it out starts without a pause. */
  warmMotor() {
    return (this.warmed ??= (async () => { this.motor ??= new MotorView(); const st = this.stage, m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ clearcoat: 0.3, transparent: true })); m.visible = false; m.receiveShadow = true; st.scene.add(m); await st.renderer.compileAsync(st.scene, st.camera).catch(() => {}); })());
  }
  duckPart(n) { const s = this.duckView.world.sim, g = this.duckView.bodies[s.id('body', { head: 'bottom_head_shell', body: 'trunk_base', knee: 'leg_left', foot: 'ankle_left' }[n] || 'trunk_base')].position; return [g.x, g.y, g.z]; }
  duckOn(on) { this.duckView.world.sim.policyOn = on; this.duck.onUp = () => this.pieces.live.forEach((p) => p.key === 'duck' && (p.el.querySelectorAll('button')[1].textContent = 'Switch off balance')); }
  pushDuck() { const s = this.duckView.world.sim, a = s.pose.yaw + (Math.random() < 0.5 ? 1.57 : -1.57); s.push(0.38 * Math.cos(a), 0.38 * Math.sin(a)); this.sound.thud(); if (s.policyOn) { this.duck.say('hm'); this.flag('pushed'); } }

  // ---- classical: angles from a place, and a recipe that never looks ----
  /** A soft blue light above a spot, to show where the hand should be. */
  light(p) { if (!this.beam) { this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.075, 40, 1, true), new THREE.MeshBasicMaterial({ color: 0x2f6fed, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })); this.beam.rotation.x = Math.PI / 2; this.beam.userData.ui = true; this.beam.raycast = () => {}; this.view.root.add(this.beam); } this.lightAt = p; this.beam.visible = !!p; if (p) this.beam.position.set(p[0], p[1], 0.064); }
  byHand() { this.arm.reset({ cubes: [[0.255, 0, 0], [0.2, -0.13, 0.2], [0.27, -0.14, 0]], pose: [0, -0.75, 0.55, 1.5708 + 0.2, 0, 0.8] }); this.light([0.255, 0, 0.07]); }
  /** The wrist keeps the fingers pointing at the table, so two angles are enough to think about. */
  handDown() { const t = this.arm.sim.target; this.arm.sim.setTarget(3, 1.5708 - t[1] - t[2]); }
  showReach() { const q = this.arm.sim.ik(this.lightAt); this.takeOver(); this.arm.moveTo(q, 0.8, 1.4).then(() => this.flag('shown')); }
  /** The arm as three stiff links, drawn over the real one. Used to show angles that IK is only thinking about. */
  bones(q, color = 0x2f6fed) {
    if (!q && !this.stick) return; if (!this.stick) { const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthTest: false }), mk = (g) => { const o = new THREE.Mesh(g, mat); o.renderOrder = 20; o.userData.ui = true; o.raycast = () => {}; return o; }; this.stick = new THREE.Group(); this.stick.userData.ui = true; this.stick.mat = mat; this.stick.dots = [0, 1, 2, 3].map(() => mk(new THREE.SphereGeometry(0.0085, 20, 14))); this.stick.rods = [0, 1, 2].map(() => mk(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 12))); this.stick.add(...this.stick.dots, ...this.stick.rods); this.view.root.add(this.stick); }
    this.stick.visible = !!q; this.live3 = q === 'live'; if (!q) return; const P = this.arm.sim.skeleton(this.live3 ? this.arm.sim.joints : q).map((p) => new THREE.Vector3(...p)); this.stick.mat.color.set(color); this.stick.dots.forEach((d, i) => d.position.copy(P[i])); this.stick.rods.forEach((r, i) => { const d = P[i + 1].clone().sub(P[i]); r.scale.y = d.length(); r.position.copy(P[i]).addScaledVector(d, 0.5); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); });
  }
  showBones(on = true) { this.sideView(); this.guess = this.swing = null; this.light([0.255, 0, 0.07]); this.bones(on ? 'live' : null); }
  /** Near the arm, or a step back when the light is out of reach. */
  sideView(far = false) { if (far === !!this.farOut) return; this.farOut = far; this.stage.look({ ...(far ? FAR_VIEW : NEAR_VIEW), time: 1 }); }
  /** The real solver, stopped after every guess. The arm stays put until the last one. */
  startGuess() { this.sideView(); this.swing = null; this.takeOver(); this.byHand(); const s = this.arm.sim, list = []; const q = s.ik(this.lightAt, { trace: list }); this.guess = { i: 0, list: list.slice(0, 1 + list.findIndex((g) => g.miss < 0.001)), q }; this.bones(list[0].q, WARMTH(list[0].miss)); }
  nextGuess() { const g = this.guess; if (!g || g.i >= g.list.length - 1) return; g.i++; const last = g.i === g.list.length - 1; this.swing = { from: g.list[g.i - 1].q, to: g.list[g.i].q, t: 0, color: last ? 0x2f9e63 : WARMTH(g.list[g.i].miss) }; this.sound.tick(); if (last) wait(450).then(() => this.guess === g && this.arm.moveTo(g.q, 0.8, 1.2)).then((ok) => { if (ok !== false && this.guess === g) { g.done = true; this.sound.chime(); this.flag('solved'); } }); }
  /** The imagined arm swings from one guess to the next, so you can see it get closer. */
  swingOn(dt) { const s = this.swing; if (!s) return; s.t = Math.min(1, s.t + dt / 0.45); const k = s.t * s.t * (3 - 2 * s.t); this.bones(s.to.map((v, i) => s.from[i] + (v - s.from[i]) * k), s.color); if (s.t === 1) this.swing = null; }
  tooFar() { this.sideView(true); this.guess = this.swing = null; this.light([0.5, 0, 0.07]); const list = []; this.arm.sim.ik([0.5, 0, 0.07], { trace: list }); const b = list.reduce((a, x) => (x.miss < a.miss ? x : a)); this.bones(b.q, 0xe5484d); return b.miss; }
  // ---- building a classical program: places, angles, path, then the run ----
  planTable() {
    this.arm.reset({ cubes: [[0.25, 0.09, 0], [0.285, -0.02, 0], [0.18, 0.03, 0]] }); const s = this.arm.sim, c = [0.25, 0.09], g = s.goal, a = s.high(...c, 0.1, {}), b = s.ik([...c, 0.014], { seed: a }), d = s.high(g[0], g[1], 0.1, { seed: a }), e = s.ik([g[0], g[1], 0.018], { seed: d }), q = [a, b, d, e];
    this.plan = { q, at: q.map((x) => s.skeleton(x)[3]), start: [...s.target], steps: [[a, 0.8, 1.2], [b, 0.8, 0.9], [b, -0.1, 0.6], [a, -0.1, 0.9], [d, -0.1, 1.3], [e, -0.1, 0.9], [e, 0.8, 0.5], [d, 0.8, 0.8]].map(([x, grip, t]) => ({ q: x, grip, t })) };
  }
  clearPlan() { this.planG?.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); this.planG?.removeFromParent(); this.planG = null; }
  /** Each stage keeps what the last one added: numbers, then poses, then the dotted path. */
  planStage(n) {
    this.takeOver(); this.planTable(); this.clearPlan(); this.bones(null); const G = (this.planG = new THREE.Group()), ui = (o) => { o.userData.ui = true; o.raycast = () => {}; o.renderOrder = 21; return o; }; ui(G); this.view.root.add(G);
    G.pins = this.plan.at.map((p, i) => { const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 96; x.fillStyle = '#2f6fed'; x.beginPath(); x.arc(48, 48, 44, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 56px Inter, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(i + 1, 48, 52); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = ui(new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }))); m.position.set(...p); m.scale.setScalar(0.024); G.add(m); return m; });
    if (n === 2) { const s = this.arm.sim, v = []; let from = this.plan.start; for (const st of this.plan.steps) { if (Math.max(...st.q.slice(0, 4).map((x, i) => Math.abs(x - from[i]))) > 0.02) for (let t = 0; t <= st.t; t += 0.05) { const u = t / st.t, k = u * u * (3 - 2 * u); v.push(s.skeleton([0, 1, 2, 3, 4, 5].map((i) => from[i] + ((st.q[i] ?? from[i]) - from[i]) * k))[3]); } from = [...st.q]; } this.drawPath(v); }
  }
  drawPath(v) { const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0022, 8, 6), new THREE.MeshBasicMaterial({ color: 0x16181d, depthTest: false, transparent: true }), v.length), M = new THREE.Matrix4(); m.userData.ui = true; m.raycast = () => {}; m.renderOrder = 20; m.frustumCulled = false; v.forEach((p, i) => m.setMatrixAt(i, M.makeTranslation(...p))); m.count = 0; this.planG.add(m); this.planG.path = m; this.planG.total = v.length; }
  pointAt(k) { this.planG?.pins.forEach((p, i) => p.scale.setScalar(i === k ? 0.032 : 0.02)); this.bones(this.plan.q[k]); }
  async runPlan() { const step = this.step; this.planStage(2); this.planG.path.count = this.planG.total; const s = this.arm.sim; s.run(this.plan.steps); await this.arm.done(); await wait(300); if (this.dead || this.step !== step || s.program) return; if (s.onGoal(0)) { this.sound.chime(); this.flag('ran'); } else this.note('It missed.', 'Now choose Run it again.'); }
  follow() { this.arm.reset({ cubes: [[0.24, 0.06, 0], [0.19, -0.14, 0.2], [0.285, -0.14, 0]] }); this.ballAt = [0.24, 0.06, CUBE]; this.solving = false; this.arm.moveTo(this.arm.sim.ik([0.24, 0.06, 0.075]), 0.8, 1).then(() => (this.solving = this.step.id === 'reach')); }
  dragBall(e) {
    const o = this.stage.ray(e).ray, t = (CUBE - o.origin.y) / o.direction.y; if (t > 0) this.moveBall(o.origin.x + o.direction.x * t, -(o.origin.z + o.direction.z * t));
  }
  moveBall(x, y) {
    if (!this.solving) return; const s = this.arm.sim; x = Math.max(0.17, Math.min(0.29, x)); y = Math.max(-0.16, Math.min(0.17, y));
    if ([1, 2].some((i) => Math.hypot(s.cubeAt(i)[0] - x, s.cubeAt(i)[1] - y) < 0.04)) return; const q = s.ik([x, y, 0.075]); if (!q) return; this.flags.ball = (this.flags.ball || 0) + Math.hypot(x - this.ballAt[0], y - this.ballAt[1]); this.ballAt = [x, y, CUBE]; s.placeCube(0, [x, y, 0]); s.forward(); this.arm.sync(); s.program = null; for (let i = 0; i < 5; i++) s.setTarget(i, q[i]);
  }
  recipeTable() { this.arm.reset({ cubes: [[0.25, 0.12, 0], [0.275, -0.08, 0], [0.18, -0.025, 0]] }); const s = this.arm.sim, a = s.ik([0.25, 0.12, 0.075]), b = s.ik([0.25, 0.12, 0.014], { seed: a }), c = s.ik([0.25, 0.12, 0.1], { seed: b }); this.steps4 = [{ q: a, grip: 0.8, t: 1.2, name: 'Above' }, { q: b, grip: 0.8, t: 0.9, name: 'Lower' }, { q: b, grip: -0.1, t: 0.6, name: 'Close' }, { q: c, grip: -0.1, t: 0.9, name: 'Lift' }]; }
  async runRecipe() { const s = this.arm.sim, step = this.step; if (s.cubeAt(0)[2] > 0.03) { await this.arm.moveTo(this.steps4[1].q, -0.1, 0.7); await this.arm.moveTo(this.steps4[0].q, 0.8, 0.6); } if (this.step !== step || this.dead) return; this.takeOver(); s.run(this.steps4); await this.arm.done(); await wait(250); if (this.step !== step || this.dead) return; const up = s.cubeAt(0)[2] > 0.05; this.flag(up ? 'recipeWorked' : 'recipeMissed'); if (up) this.sound.chime(); else { this.sound.oops(); this.duck.say('hm'); } }
  async moveRed() { const s = this.arm.sim; await this.arm.moveTo(this.steps4[0].q, 0.8, 0.8); if (!this.step || this.dead) return; const spots = [[0.25, 0.02], [0.2, 0.09], [0.28, 0.04]], p = spots[(this.spot = ((this.spot ?? -1) + 1) % 3)]; s.placeCube(0, [p[0], p[1], 0]); s.forward(); this.arm.sync(); this.sound.pop(); this.duck.look = [...p, 0]; }

  // ---- agentic: the learner's own AI looks, plans and calls these ----
  table() { const s = this.arm.sim, f = (v) => +v.toFixed(3); return { cubes: Object.fromEntries(COLORS.map((c, i) => { const p = s.cubeAt(i), below = COLORS.filter((_, k) => k !== i && Math.hypot(p[0] - s.cubeAt(k)[0], p[1] - s.cubeAt(k)[1]) < 0.02 && p[2] - s.cubeAt(k)[2] > 0.015 && p[2] - s.cubeAt(k)[2] < 0.036)[0]; return [c, { x: f(p[0]), y: f(p[1]), in_circle: s.onGoal(i), ...(s.held === i && { in_the_hand: true }), ...(below && s.held !== i && { on_top_of: below }) }]; })), circle: { x: s.goal[0], y: s.goal[1] }, reach: 'x 0.17 to 0.29 (away from the base), y -0.14 to 0.16 (positive is left). Cubes are 0.024 wide; leave 0.05 between them.' }; }
  async moveCube({ cube, to, x, y }) {
    this.skipIntro(); if (this.motorOn) this.go('agent'); const s = this.arm.sim, i = COLORS.indexOf(cube), k = COLORS.indexOf(String(to || '').replace('on_', '')); if (i < 0) throw new Error('cube must be red, blue or green.'); if (COLORS.some((_, n) => n !== i && this.table().cubes[COLORS[n]].on_top_of === cube)) throw new Error(`Another cube is on top of ${cube}. Move that one first.`);
    const held = s.held; if (held >= 0 && held !== i) throw new Error(`The hand is holding the ${COLORS[held]} cube. Put that down first.`);
    let p, h0 = 0; if (to === 'hold') { if (held === i) return { worked: true, table: this.table() }; p = [0.24, 0]; } else if (to === 'circle') p = s.goal; else if (k >= 0) { if (k === i) throw new Error('A cube cannot go on itself.'); p = s.cubeAt(k); h0 = p[2] + CUBE; } else { if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Give "to", or x and y.'); p = [x, y]; if (x < 0.165 || x > 0.3 || Math.abs(y) > 0.18) throw new Error('That spot is out of reach. Use x 0.17 to 0.29 and y -0.14 to 0.16.'); const hit = COLORS.find((_, n) => n !== i && Math.hypot(s.cubeAt(n)[0] - x, s.cubeAt(n)[1] - y) < 0.04); if (hit) throw new Error(`Too close to the ${hit} cube. Leave 0.05.`); }
    let plan = held === i ? s.planPut({ to: p, h: h0 }) : s.planPick({ from: s.cubeAt(i), yaw: s.yawOf(i), to: p, h: h0 }); if (plan && to === 'hold') plan = plan.slice(0, 4); if (!plan) throw new Error('The arm cannot reach that.'); this.takeOver(); s.active = i; this.duck.look = s.cubeAt(i); s.run(plan); await this.arm.done(); await wait(200);
    const e = s.cubeAt(i), ok = to === 'hold' ? s.held === i : Math.hypot(e[0] - p[0], e[1] - p[1]) < (to === 'circle' ? 0.03 : 0.015) && Math.abs(e[2] - (h0 ? h0 + CUBE : CUBE)) < 0.008; this.duck.look = null; if (ok) { this.sound.wake(i); this.moved1 = true; } else this.sound.oops(); return { worked: ok, table: this.table() };
  }
  async goal(text) {
    if (!this.tutor()) return this.recorded(); if (this.asking) return; if (this.step.id === 'ways' && !this.composed) { this.sameTable(); this.input.value = ''; this.setMode('ask'); this.pieces.drop('further'); } else if (this.step.id !== 'agent') { this.pieces.show([{ type: 'agent', key: 'agentlive', side: 'r' }], { keep: true }); } this.agentClear?.(); this.agentLog?.('“' + text + '”', 'you'); this.agentLog?.('Thinking'); this.asGoal = true; this.moved1 = false; await this.ask(text);
  }
  /** The three brains get the same table each time, so the comparison is fair. */
  /** Without an AI of their own at hand, the visitor watches a recorded run. */
  async recorded() { this.player?.stop(); this.clearTrails(); this.path3 = []; this.pieces.drop('further'); this.agentClear?.(); const r = (this.player = new Replay(this, { line: (t, k) => this.agentLog?.(t, k === 'think' ? '' : k) })), step = this.step, ok = await r.play(); if (ok && this.step === step && !this.dead) { this.sound.chime(); this.flag('agentDone'); } }
  sameTable() { if (this.step.id !== 'ways') return; if (this.asking) throw new Error('Your AI is using the arm. Wait for it to finish.'); this.takeOver(); this.clearTrails(); this.path3 = []; this.arm.reset({ cubes: brainsTable }); }
  async script() { this.sameTable(); await this.moveCube({ cube: 'red', to: 'circle' }); }
  flag(k, v = true) { this.flags[k] = v; }
  answered(ok, p) { if (!ok) { this.sound.oops(); this.duck.say('hm'); return; } this.sound.wake(4); this.duck.say('hi'); const k = this.step.pieces?.includes(p) || this.step.pieces?.some((x) => x.question === p.question) ? this.step.id : null; if (k) this.flag(k); }

  // ---- touching the robot ----
  meet(part, keep) { this.sound.tick(); this.duck.look = this.joint(PARTS[part].n); if (this.current === part && this.pieces.live.some((p) => p.key === 'part')) return; this.current = part; this.pieces.drop('part'); this.pieces.show([{ type: 'part', key: 'part', part, closable: true }], { keep: true }); this.drawArc(part); void keep; }
  moved(part) { const i = PARTS[part].n; this.was ??= {}; this.was[part] ??= this.arm.sim.joints[i]; if (Math.abs(this.arm.sim.target[i] - this.was[part]) > 0.12 && this.mark('part:' + part)) this.wake(part); }
  wake(part) { const b = partOfBody.indexOf(part); this.view.setAlive(b, 1); if (this.awake === 1) this.view.setAlive(1, 1); this.sound.wake(this.awake - 1); if (this.awake === 3) this.duck.say('hi'); }
  wakeAll() { J.forEach((j) => this.mark('part:' + j)); this.view.bodies.forEach((_, b) => b && b < partOfBody.length && this.view.setAlive(b, 1)); }
  drawArc(part) {
    this.arc.clear(); if (!part) return; const s = this.arm.sim, j = s.id('joint', part), b = s.model.jnt_bodyid[j], ax = new THREE.Vector3().fromArray(s.data.xaxis, j * 3), c = new THREE.Vector3().fromArray(s.data.xanchor, j * 3), n = PARTS[part].n, [lo, hi] = s.range[n], q = s.joints[n], out = new THREE.Vector3(), next = b + 1 < s.bodies[0] ? b + 1 : 0;
    if (next) out.fromArray(s.data.xpos, next * 3).sub(c); else out.copy(new THREE.Vector3().fromArray(s.site().p)).sub(c); out.addScaledVector(ax, -out.dot(ax)); if (out.length() < 0.01) out.set(1, 0, 0).addScaledVector(ax, -ax.x); out.normalize().multiplyScalar(part === 'shoulder_pan' ? 0.1 : 0.075); const pts = []; for (let i = 0; i <= 48; i++) pts.push(out.clone().applyAxisAngle(ax, lo + (hi - lo) * (i / 48) - q).add(c));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.0016, 8), new THREE.MeshBasicMaterial({ color: 0x2f6fed, transparent: true, opacity: 0.45 })), knob = new THREE.Mesh(new THREE.SphereGeometry(0.006, 20, 14), new THREE.MeshBasicMaterial({ color: 0x2f6fed })); knob.position.copy(out).add(c); for (const o of [tube, knob]) { o.userData.ui = true; o.raycast = () => {}; } this.arc.add(tube, knob);
  }
  // ---- pulling the arm by its hand, like a real one ----
  handOver() { this.far = 0; this.arm.moveTo(ARM_READY, 0.6, 0.8); }
  /** Where the pointer is, on an upright sheet of glass that faces the camera and goes through the hand. */
  glass(e, p) { const n = this.stage.cam.getWorldDirection(new THREE.Vector3()), at = new THREE.Vector3(p[0], p[2], -p[1]), v = this.stage.ray(e).ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, at), new THREE.Vector3()); return v && [v.x, -v.z, v.y]; }
  /** Turn all the joints so that the hand goes to the pointer, or as near as it can get. */
  pull3(p) {
    const s = this.arm.sim, a = Math.max(-1.5, Math.min(1.5, Math.atan2(p[1], Math.max(0.02, p[0] - 0.039)))), d = Math.max(0.1, Math.min(0.33, Math.hypot(p[0] - 0.039, p[1]))), z = Math.max(0.03, Math.min(0.3, p[2])), list = [], q = s.ik([0.039 + d * Math.cos(a), d * Math.sin(a), z], { down: 0.012, trace: list }) || list.reduce((x, y) => (y.miss < x.miss ? y : x), { miss: 0.05 }).q;
    if (q) for (let i = 0; i < 5; i++) s.setTarget(i, q[i]);
  }
  /** Arrow keys: the hand goes the way the arrow points on the screen. */
  nudgeHand(x, y, dt) {
    const s = this.arm.sim, h0 = s.site().p; if (!this.aim) { this.takeOver(); this.closePart(); this.aim = [...h0]; } this.pulling = true; const M = this.stage.cam.matrixWorld, a = new THREE.Vector3().setFromMatrixColumn(M, 0).multiplyScalar(x).addScaledVector(new THREE.Vector3().setFromMatrixColumn(M, 1), y).multiplyScalar(0.2 * dt);
    const p = this.aim.map((v, k) => v + [a.x, -a.z, a.y][k]), d = Math.hypot(...p.map((v, k) => v - h0[k])), lead = Math.min(1, 0.05 / (d || 1)); this.aim = p.map((v, k) => h0[k] + (v - h0[k]) * lead); this.aim[2] = Math.max(0.03, this.aim[2]); this.pull3(this.aim); this.duck.look = h0; if (x || y) this.far = (this.far || 0) + 40 * dt; if (this.far > 90 && this.step.id === 'wake' && !this.flags.pulled) { this.flag('pulled'); this.sound.wake(2); this.duck.say('hi'); }
  }
  /** The red cube slides on the table: up is away from you, down is nearer. */
  nudgeCube(x, y, dt) {
    const M = this.stage.cam.matrixWorld, r = new THREE.Vector3().setFromMatrixColumn(M, 0).setY(0).normalize(), f = new THREE.Vector3().setFromMatrixColumn(M, 2).setY(0).normalize().multiplyScalar(-1), v = r.multiplyScalar(x).addScaledVector(f, y).multiplyScalar(0.13 * dt), s = this.arm.sim, o = s.cubeAt(0), to = [o[0] + v.x, o[1] - v.z];
    if (this.ballAt) { this.moveBall(...to); return; } const X = Math.max(0.16, Math.min(0.3, to[0])), Y = Math.max(-0.17, Math.min(0.17, to[1])), near = (q) => [1, 2].some((i) => Math.hypot(s.cubeAt(i)[0] - q[0], s.cubeAt(i)[1] - q[1]) < 0.04); if (o[2] > 0.03 || (near([X, Y]) && !near(o))) return;
    this.slid = (this.slid || 0) + Math.hypot(o[0] - X, o[1] - Y); s.placeCube(0, [X, Y, s.yawOf(0)]); s.forward(); this.arm.sync(); this.duck.look = [X, Y, 0];
  }
  nudgeEnd(cube) { this.pulling = false; this.aim = null; if (cube && this.slid > 0.06) { this.slid = 0; this.flag('redMoved'); this.sound.thud(); } }
  /** The sixth joint shows itself: the fingers close and open twice. */
  async pinch() { const step = this.step; for (const g of [-0.1, 0.8, -0.1, 0.8]) { if (this.dead || this.step !== step || this.pulling) return; await this.arm.moveTo([...this.arm.sim.target], g, 0.5); await wait(120); } }
  touch() {
    const el = this.stage.el, ctl = this.stage.controls; let drag = null; el.style.touchAction = 'none';
    const down = (e) => {
      if (e.button || this.take) return; let hit = this.stage.pick(e); if (this.step?.id === 'wake' && !this.introOn && hit?.view !== this.view) { const q = this.stage.screen(this.arm.sim.site().p); if (Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < 52) hit = { view: this.view, body: partOfBody.indexOf('gripper'), point: {} }; } if (this.introOn && hit?.view !== this.duckView) return; if (this.ballAt) { const q = this.stage.screen(this.ballAt); if (Math.hypot(q[0] - e.clientX, q[1] - e.clientY) < 34) { ctl.enabled = false; e.stopImmediatePropagation(); el.setPointerCapture(e.pointerId); drag = { ball: true }; el.style.cursor = 'grabbing'; this.sound.tick(); return; } } if (hit && hit.view === this.motor) return; if (!hit) { if (!this.step.pieces?.length) this.closePart(); return; } ctl.enabled = false; e.stopImmediatePropagation(); el.setPointerCapture(e.pointerId);
      if (hit.view === this.duckView) { this.duck.say(['hi', 'happy', 'hm'][(this.pats = (this.pats || 0) + 1) % 3]); this.duckView.world.sim.data.qvel[2] += 0.55; drag = { duck: true }; }
      else if (hit.cube !== undefined) { this.arm.view.stageDrag = true; drag = { cube: hit.cube, moved: 0 }; this.duck.look = this.arm.sim.cubeAt(hit.cube); this.sound.tick(); }
      else { const part = partOfBody[hit.body] || (hit.body === 1 ? 'shoulder_pan' : null); if (!part) return; const hand = [...this.arm.sim.site().p]; drag = { part, hand, from: this.glass(e, hand), x: e.clientX, y: e.clientY }; el.style.cursor = 'grabbing'; }
    };
    const move = (e) => {
      if (!drag) { if (e.pointerType === 'mouse' && !e.buttons) { const h2 = this.stage.pick(e); el.style.cursor = h2 ? 'grab' : ''; this.hover = h2; } return; }
      if (drag.ball) this.dragBall(e); else if (drag.part) {
        if (!drag.on && (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 || this.step.of === 'classical')) return; const g = drag.from && this.glass(e, drag.hand); if (!g) return; if (!drag.on) { drag.on = this.pulling = true; this.takeOver(); this.closePart(); }
        const to = g.map((v, k) => drag.hand[k] + v - drag.from[k]); this.pull3(to); this.duck.look = this.arm.sim.site().p; const now = [e.clientX, e.clientY]; this.far = (this.far || 0) + (drag.was ? Math.hypot(now[0] - drag.was[0], now[1] - drag.was[1]) : 0); drag.was = now; if (this.far > 90 && this.step.id === 'wake' && !this.flags.pulled) { this.flag('pulled'); this.sound.wake(2); this.duck.say('hi'); } }
      else if (drag.cube !== undefined) { const f = this.stage.floorPoint(e); if (!f) return; const s = this.arm.sim, x = Math.max(0.16, Math.min(0.3, f[0])), y = Math.max(-0.17, Math.min(0.17, f[1])), o = s.cubeAt(drag.cube); if (o[2] > 0.03 || [0, 1, 2].some((i) => i !== drag.cube && Math.hypot(s.cubeAt(i)[0] - x, s.cubeAt(i)[1] - y) < 0.04)) return; drag.moved += Math.hypot(o[0] - x, o[1] - y); s.placeCube(drag.cube, [x, y, s.yawOf(drag.cube)]); s.forward(); this.arm.sync(); this.duck.look = [x, y, 0]; }
    };
    const up = () => { this.pulling = false; if (drag?.part && !drag.on) { if (this.step.id !== 'wake' || this.finished) this.meet(drag.part); } if (drag?.cube !== undefined && drag.moved > 0.03) { if (drag.cube === 0) this.flag('redMoved'); this.sound.thud(); if (this.pilot?.on) this.flags.nudged = true; } drag = null; el.style.cursor = ''; setTimeout(() => (ctl.enabled = !this.dead)); };
    el.addEventListener('pointerdown', down, true); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); this.stage.controls.enabled = true; this.untouch = () => { el.removeEventListener('pointerdown', down, true); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.style.cursor = ''; };
  }
  closePart() { this.pieces.drop('part'); this.current = null; this.arc.clear(); this.duck.look = null; }

  // ---- moving the arm ----
  takeOver() { this.pilot?.stop(); if (this.arm) { this.arm.pilot = null; this.arm.sim.driver = null; this.arm.sim.program = null; this.arm.waiters.splice(0).forEach((f) => f()); } this.gripTiming = null; this.tracing = false; this.job?.(null); this.job = null; this.future?.forEach((o) => (o.visible = false)); }
  fresh() { this.takeOver(); this.arm.reset({ cubes: randomScene(this.arm.sim.goal), pose: ARM_READY }); this.path3 = []; this.said.textContent = ''; this.sound.pop(); }
  /** Moves wait for each other, so quick clicks do not cut one short. Leaving the step drops the rest. */
  hand(kind) { const at = this.step; return (this.moves = (this.moves || Promise.resolve()).catch(() => {}).then(() => (this.step === at && !this.dead ? this.handMove(kind) : null))); }
  async handMove(kind) {
    const s = this.arm.sim, c = s.cubeAt(0), p = s.site().p, near = Math.hypot(c[0] - p[0], c[1] - p[1]); this.takeOver(); this.duck.look = c;
    const go = async (q, g, t) => { if (!q) { toast('The arm can’t reach that far.'); return; } await this.arm.moveTo(q, g, t); };
    if (kind === 'above') await go(s.ik([c[0], c[1], 0.075], { yaw: s.yawOf(0) }), s.target[5], 1); else if (kind === 'lower') await go(near < 0.03 ? s.ik([c[0], c[1], 0.014], { yaw: s.yawOf(0) }) : s.ik([p[0], p[1], 0.02]), 0.8, 1.1); else if (kind === 'close') { await go([...s.target], -0.1, 0.6); this.sound.thud(); } else if (kind === 'lift') { const r = s.target[4], q = s.ik([p[0], p[1], 0.1]); if (q) q[4] = r; await go(q, s.target[5], 1); }
    if (this.step.id !== 'policy' || this.dead) return;
    const [x, y, z] = s.site().p, red = s.cubeAt(0);
    if (red[2] > 0.045) { this.flag('byHand'); this.said.textContent = ''; return; }
    const distance = Math.round(Math.hypot(red[0] - x, red[1] - y) * 100);
    this.said.textContent = distance > 2 ? `The fingers are about ${distance} cm off to the side. Aim above red.`
      : z > 0.035 ? 'The fingers are still above the cube. Lower them around it.'
      : s.target[5] > 0.1 ? 'Look between the fingers. Is red lined up for a grip?'
      : 'The fingers closed. Lift to find out if they caught red.';
  }
  teach(o = {}) {
    this.skipIntro();
    this.takeOver();
    const sim = this.arm.sim;
    if (o.fresh !== false) this.arm.reset({ cubes: randomScene(sim.goal) });
    const x = new Expert(sim, { color: o.color || COLORS[(Math.random() * 3) | 0], skill: o.skill || 'place' });
    this.path3 = []; this.tracing = true;
    const timing = this.gripTiming = { time: 0, guess: null, grip: null };
    return new Promise(ok => {
      this.job = ok;
      sim.driver = dt => {
        timing.time += dt;
        this.duck.look = sim.site().p;
        if (!x.done && timing.time < 14) {
          x.step(dt);
          if (x.phase === 'Grip') timing.grip ??= timing.time;
          this.said.textContent = timing.guess === null ? 'Recording · ' + (x.phase || '').toLowerCase() : 'Prediction saved';
          return;
        }
        sim.driver = null; this.tracing = false; this.gripTiming = null;
        this.said.textContent = '';
        if (x.done) {
          this.flag('teacher', 1);
          if (timing.guess !== null && timing.grip !== null) {
            const delta = timing.guess - timing.grip;
            this.note(Math.abs(delta) < 0.1 ? 'Within a tenth of a second!' :
              `You called it ${Math.abs(delta).toFixed(1)} s ${delta < 0 ? 'early' : 'late'}.`,
              `The teacher closed at ${timing.grip.toFixed(1)} s.`);
          }
        } else this.note('The teacher missed.', 'Try another table.');
        this.job = null;
        ok({ done: x.done });
      };
    });
  }
  async wakeBrain() { if (this.pilot) return this.pilot; if (!this.S.brainNote) this.said.textContent = 'Loading the model into your browser'; const v = await loadBrain(); if (this.dead) return null; this.brainInfo = v.info; this.pilot ??= new Pilot(this.arm.sim, this.eyes, v); this.pilot.onError = (e) => toast(e.message); this.S.brainNote = true; if (this.said.textContent.startsWith('Loading')) this.said.textContent = ''; return this.pilot; }
  /** Give the model a sentence and watch what happens. Resolves with a plain report. */
  async tell(text, comparison = null, guided = false) {
    this.skipIntro();
    const step = this.step, P = await this.wakeBrain();
    if (!P || this.dead || this.step !== step) return null;
    this.takeOver();
    if (comparison !== null || (guided && !this.composed && step.id === 'run')) {
      this.arm.reset({ cubes: comparisonTable });
      this.covered = comparison === 1 ? 1 : null;
    }
    this.lifted = 0; this.flags.elapsed = 0;
    const s = this.arm.sim, m = meaning(text); this.saying = text; if ((m?.skill === 'place' && [0, 1, 2].some((i) => s.onGoal(i))) || [0, 1, 2].some((i) => { const c = s.cubeAt(i); return c[0] < 0.15 || c[0] > 0.31 || Math.abs(c[1]) > 0.18 || c[2] > 0.03; })) this.arm.reset({ cubes: randomScene(s.goal), pose: ARM_READY });
    P.blind = null; P.start(text); P.blind = this.covered; this.arm.pilot = P; this.tracing = true; this.path3 = []; const odd = P.said.words.filter((w) => !w.known).map((w) => w.t), before = [0, 1, 2].map((i) => s.cubeAt(i)); this.said.replaceChildren(...P.said.words.map((w) => h('span.word' + (w.known ? '' : '.odd'), w.t))); this.sound.tick(); let t = 0, held = 0;
    return new Promise((ok) => {
      const end = (r) => { this.watch = null; this.job = null; this.tracing = false; if (r) { P.stop(); this.arm.pilot = null; this.future.forEach((o) => (o.visible = false)); r.unknown_words = odd; r.seconds = +t.toFixed(1); this.result(r, m);
        if (comparison !== null) {
          const pair = this.flags.pair ??= [null, null];
          pair[comparison] = r.worked ? 'lifted' : 'missed';
        } } ok(r || { stopped: true }); }; this.job = () => end(null);
      this.watch = (dt) => { t += dt; this.flags.elapsed = Math.floor(t); const c = m ? COLORS.indexOf(m.color) : -1, up = [0, 1, 2].findIndex((i) => s.cubeAt(i)[2] > 0.055), good = m && (m.skill === 'place' ? s.onGoal(c) && s.joints[5] > 0.5 && s.site().p[2] > 0.045 : up === c); held = good ? held + dt : 0; if (held > 0.5) end({ worked: true, text }); else if (up >= 0 && up !== c && (m || t > 2)) { this.lifted = (this.lifted || 0) + dt; if (this.lifted > 0.6) { this.lifted = 0; end({ worked: false, text, happened: `It picked up the ${COLORS[up]} cube.` }); } } else if (t > (m ? 15 : 10)) { const touched = [0, 1, 2].filter((i) => Math.hypot(s.cubeAt(i)[0] - before[i][0], s.cubeAt(i)[1] - before[i][1]) > 0.015).map((i) => COLORS[i]); end({ worked: false, text, happened: touched.length ? `It moved the ${touched.join(' and ')} cube but didn’t finish.` : 'It never got hold of a cube.' }); } else this.lifted = up >= 0 && up !== c ? this.lifted : 0; };
    });
  }
  result(r, m) {
    if (m && this.step.id === 'run') {
      const results = this.flags.colors ??= new Map();
      results.set(m.color, r.worked ? 'done' : r.happened?.startsWith('It picked up') ? 'wrong cube' : 'missed');
    }
    if (r.worked) { this.duck.say('happy'); this.sound.chime(); this.note(`Done in ${r.seconds} seconds.`, this.covered !== null ? 'It managed even with a camera covered.' : ''); }
    else { this.duck.say('sad'); this.sound.oops(); const why = this.covered !== null ? ` It couldn’t use the ${this.covered ? 'wrist' : 'table'} camera.` : r.unknown_words.length ? ` It never learned the word “${r.unknown_words[0]}”.` : !m ? ' Your sentence didn’t name one cube it knows.' : ''; this.note(r.happened, why.trim()); }
  }
  note(a, b) { this.said.replaceChildren(h('b', a), b ? ' ' + b : ''); }
  /** Many quick tries on a hidden copy of the table, with the same cameras and the same model. */
  async testModel({ tries = 10, sentence, cover = this.covered } = {}, onTry) {
    const P0 = await this.wakeBrain(), s = new ArmSim(this.arm.sim.mj, this.arm.sim.model), e = Object.create(this.eyes); e.sim = s; e.px = new Uint8Array(this.eyes.px.length); const P = new Pilot(s, e, P0.vla); P.live = false; let k = 0;
    try { for (let n = 0; n < tries && !this.dead; n++) { const text = sentence || `${n % 2 ? 'pick up' : 'put'} the ${COLORS[n % 3]} cube${n % 2 ? '' : ' in the circle'}`, m = meaning(text); if (!m) throw new Error('Name one cube: red, blue or green.'); const c = COLORS.indexOf(m.color); s.reset({ cubes: randomScene(s.goal) }); P.start(text); P.blind = cover; let ok = false; for (let i = 0; i < 600 && !ok; i++) { await P.tick(); s.tick(); ok = m.skill === 'place' ? s.onGoal(c) && s.joints[5] > 0.5 : s.cubeAt(c)[2] > 0.055; if (i % 25 === 0) await wait(0); } if (ok) k++; onTry?.(ok, n); this.sound.tick(); } } finally { P.stop(); s.data.delete(); s.scratch.delete(); }
    return { successes: k, trials: tries, rate_pct: Math.round((100 * k) / tries), likely_range_pct: wilson(k, tries).map((x) => Math.round(x * 100)), camera_covered: cover === null ? 'none' : cover ? 'wrist' : 'table' };
  }
  button(a, first) {
    const act = {
      predict: () => {
        if (!this.gripTiming) return this.note('Start the lift first.', 'Then call the grip as the fingers approach red.');
        this.gripTiming.guess ??= this.gripTiming.time;
      },
      demo: () => this.recordOne(),
      base: () => this.meet('shoulder_pan'),
      gripper: () => this.meet('gripper'),
      shift: () => {
        const s = this.arm.sim;
        s.placeCube(0, [0.24, s.cubeAt(0)[1] > 0 ? -0.1 : 0.1, 0]);
        s.forward(); this.arm.sync(); this.flag('redMoved');
      },
      both: () => this.tell('pick up the red cube', 0),
      blind: () => this.tell('pick up the red cube', 1),
      above: () => this.hand('above'), lower: () => this.hand('lower'), close: () => this.hand('close'), lift: () => this.hand('lift'), teacher: () => this.teach(this.step.id === 'teacher' && !this.composed ? { color: 'red', skill: 'lift' } : {}), new_table: () => this.fresh(), say: () => { this.sameTable(); this.input.value = a.value; this.setMode('robot'); return this.tell(a.value); }, cover: () => { const v = +a.value; this.covered = this.covered === v ? null : v; if (this.pilot?.on) this.pilot.blind = this.covered; this.sound.tick(); this.note(this.covered === null ? 'Both cameras can see.' : `The ${v ? 'wrist' : 'table'} camera is covered.`, this.covered === null ? '' : 'Now tell the robot what to do.'); }, go: () => this.go(a.value), push: () => this.pushDuck(), balance: () => { const s = this.duckView.world.sim; this.duckOn(!s.policyOn); this.sound.tick(); b.textContent = s.policyOn ? 'Switch off balance' : 'Switch on balance'; }, script: () => this.script(), goal: () => this.goal(a.value), ask: () => this.ask(a.value) }[a.do]; if (!act) throw new Error(`Unknown button action "${a.do}".`);
    if (['both', 'blind'].includes(a.do)) {
      const b = h('button.btn' + (first ? '.primary' : ''), { onclick: async () => {
        const buttons = b.parentElement.querySelectorAll('button');
        buttons.forEach(el => el.disabled = true);
        try { await act(); } catch (e) { toast(e.message); }
        finally { buttons.forEach(el => el.disabled = false); }
      } }, a.label);
      return b;
    }
    const b = h('button.btn' + (first && a.do !== 'cover' && !['close'].includes(a.do) ? '.primary' : ''), { onclick: async () => { try { await act(); } catch (e) { toast(e.message); } } }, a.label); return b;
  }

  // ---- pictures of practice ----
  /** One recording made here, then the many others behind it, then the question they lead to. */
  async recordOne() {
    const step = this.step, here = () => !this.dead && this.step === step; this.clearTrails(); const r = await this.teach({ color: 'red' }); if (!here() || !r?.done) return;
    this.note('That’s one recording.', 'The lines show 60 more. Our model learned from 1,994.'); this.pieces.drop('demo'); this.pieces.show(step.pieces.filter((p) => p.later), { keep: true }); this.showTrails();
  }
  /** Ask the model for one plan without moving the arm, so its parts show real values. */
  /** The colour in the last sentence given to the model, or nothing when it named none. */
  get wanted() { return meaning(this.saying || 'pick up the red cube')?.color; }
  async openModel() {
    this.arm.reset({ cubes: comparisonTable }); const step = this.step; try { const P = await this.wakeBrain(); if (!P || this.step !== step) return; P.start(this.saying || 'pick up the red cube'); await P.think(); P.stop(); } catch { this.note('The model could not load.', 'Reload the page, then try again.'); }
  }
  clearTrails() { this.trails.children.forEach((o) => { o.geometry.dispose(); o.material.dispose(); }); this.trails.clear(); this.growing = null; }
  async showTrails() {
    const s = new ArmSim(this.arm.sim.mj, this.arm.sim.model), id = this.step.id, hex = [0xe5484d, 0x2f6fed, 0x2f9e63];
    try { for (let n = 0; n < 60 && !this.dead && this.step.id === id; n++) { s.reset({ cubes: randomScene(s.goal) }); const x = new Expert(s, { color: COLORS[n % 3], skill: 'place' }), v = []; for (let i = 0; i < 400 && !x.done; i++) { x.step(0.02); s.tick(); if (i % 4 === 0) v.push(...s.site().p); } const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: hex[n % 3], transparent: true, opacity: 0.35 })); l.raycast = () => {}; l.userData.ui = true; this.trails.add(l); if (n % 6 === 0) this.sound.tick(); await wait(12); } } finally { s.data.delete(); s.scratch.delete(); }
  }

  // ---- every tick and every frame ----
  tick() { const s = this.arm.sim; this.watch?.(0.02); if (this.tracing) { this.path3.push(...s.site().p); if (this.path3.length > 3000) this.path3.splice(0, 300); } }
  frame(dt) {
    this.build?.(dt); this.swingOn(dt); { const G = this.planG; if (G?.path && G.path.count < G.total) G.path.count = Math.min(G.total, G.path.count + Math.max(1, Math.round(dt * 70))); } if (this.live3 && this.stick?.visible) this.bones('live');
    const s = this.arm.sim; this.duck.frame(dt); this.pieces.frame(); 
    const g = s.joints[5]; if (this.pilot?.on && this.gWas > 0.5 && g < 0.4) this.sound.thud(); this.gWas = g;
    { const on = TOUCH && this.step?.id === 'wake' && !this.finished && !this.composed && !this.introOn && !this.pulling; this.grip.hidden = !on; if (on) { const p = this.stage.screen(s.site().p), r = this.host.getBoundingClientRect(); this.grip.style.transform = `translate(${p[0] - r.left}px, ${p[1] - r.top}px)`; } }
    if (this.current && this.pieces.live.some((p) => p.key === 'part')) this.drawArc(this.current); else if (this.current) this.closePart();
    if (this.path3.length > 6) { this.mine.geometry.dispose(); this.mine.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(this.path3, 3)); this.mine.visible = true; } else this.mine.visible = false;
    if (this.pilot?.on) { const L = this.pilot.last; this.duck.look = s.site().p; if (L && L !== this.drawn) { this.drawn = L; const m = s.scratch; for (let k = 0; k < 16; k++) { for (let i = 0; i < 6; i++) m.qpos[s.q[i]] = L.actions[k * 6 + i]; s.mj.mj_kinematics(s.model, m); this.future[k].position.set(...s.site(m).p); this.future[k].visible = true; } } }
    if (this.step?.id === 'duck' && this.duckView.world.sim.fallen && !this.flags.fell) this.flag('fell'); if (this.hintEl && this.step && !this.composed && !this.introOn) { const t = this.finished && !['break', 'run'].includes(this.step.id) ? '' : this.step.hint?.(this) || ''; const now = !this.finished && t ? t : this.base, extra = this.finished ? t : ''; if (this.textEl.textContent !== now || this.hintEl.textContent !== extra) { const next = this.textEl.textContent !== now; this.textEl.textContent = now; this.hintEl.textContent = extra; if (next) { this.textEl.classList.remove('changed'); void this.textEl.offsetWidth; this.textEl.classList.add('changed'); } this.pieces.place(); } if (!this.finished && this.step.done(this)) this.finish(); }
  }

  // ---- the one input ----
  setMode(m) { this.mode = m; [...this.modeB.children].forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (m === 'robot')))); this.input.placeholder = m === 'robot' ? 'Tell the robot: pick up the red cube' : m === 'goal' ? 'Give your AI a goal for the arm' : 'Ask anything, in your own words'; this.bar.classList.toggle('to-robot', m === 'robot');
    const c = m === 'goal' ? ['Put all three cubes in a row', 'Stack green on blue', 'Keep only the red cube in the circle'] : m === 'robot' && this.step.id === 'run' ? COLORS.map(color => 'pick up the ' + color + ' cube') : m === 'robot' ? ['put the red cube in the circle', 'pick up the blue block', 'please grab the green one'] : ['What is an actuator?', 'What is the difference between classical and agentic?', 'What can Microduck do?']; this.chips.replaceChildren(...c.map((t) => h('button', { type: 'button', onclick: () => { this.input.value = t; this.submit(); } }, t))); }
  submit() { const t = this.input.value.trim(); if (!t) { this.input.focus(); return; } if (this.mode === 'robot') { this.sent = t; this.input.blur(); this.tell(t, null, true).catch((e) => toast(e.message)); } else { this.input.value = ''; if (this.mode === 'goal') this.goal(t); else this.ask(t); } }
  async ask(text) {
    if (this.asking) { await post('/api/chat/stop').catch(() => {}); return; } const pick = this.tutor(); if (!pick) { this.compose({ title: 'No tutor yet.', text: 'Connect Claude, ChatGPT or an open model, and it can build answers around the robot.', pieces: [{ type: 'links', title: 'Connect one', links: [{ title: 'Open Setup', text: 'It takes a minute', url: '#/setup' }] }] }); return; }
    this.asking = text; this.didCompose = false; this.duck.thinking = true; this.duck.say('hm'); this.room?.(); this.host.parentElement.classList.add('thinking'); this.note(`${pick.name} is working on it`, ''); this.sendB.replaceChildren(icon('stop')); this.sendB.setAttribute('aria-label', 'Stop');
    try { await post('/api/chat', { client: this.S.client, ...pick.body, message: this.asGoal ? 'GOAL: ' + text : text, context: this.describe() }); } catch (e) { this.answerEnd(e.message); }
  }
  event(e) { if (this.asGoal && e.type === 'tool') { const a = e.input || {}, t = { page_state: 'Looked at the table', look_at_table: 'Looked at the table', move_cube: a.to === 'hold' ? `Picking up ${a.cube}` : `Moving ${a.cube} ${a.to === 'circle' ? 'to the circle' : /^on_/.test(a.to || '') ? 'onto ' + a.to.slice(3) : 'to a free spot'}` }[e.name]; if (t) this.agentLog?.(t); } if (e.type === 'text') this.lastText = e.text; else if (e.type === 'tool' && !this.didCompose) { const t = { arm_move_joints: 'Moving the arm', run_model: 'Trying the model', test_model: 'Testing it many times', compose: 'Building the view', computer_check: 'Checking your computer', find_resources: 'Looking in the library' }[e.name]; if (t) this.note(t, ''); } else if (e.type === 'done') this.answerEnd(e.error); }
  answerEnd(err) { const q = this.asking; this.asking = null; this.duck.thinking = false; this.host.parentElement.classList.remove('thinking'); this.sendB.replaceChildren(icon('send')); this.sendB.setAttribute('aria-label', 'Send'); if (this.asGoal) { this.asGoal = false; const t = err || (this.lastText || 'Done').replace(/[*`#]/g, '').slice(0, 220); this.agentLog?.(t, err ? 'bad' : 'end'); this.said.textContent = ''; this.duck.say(err ? 'sad' : 'happy'); if (!err && this.moved1) this.flag('agentDone'); if (this.step.id === 'ways' && !this.composed) this.pieces.show(this.step.pieces, { keep: true }); this.lastText = ''; return; } if (err) { this.note(err, ''); this.duck.say('sad'); } else { this.said.textContent = ''; if (!this.didCompose && this.lastText) this.compose({ title: q, text: this.lastText.replace(/[*`#]/g, '').slice(0, 420) }); this.duck.say('hi'); } this.lastText = ''; }
  /** The tutor's way to draw: a caption and up to four pieces, checked before anything changes on screen. */
  compose({ title, text = '', pieces = [] }) {
    if (!Array.isArray(pieces)) throw new Error('pieces must be a list.'); if (pieces.length > 4) throw new Error('Use four pieces at most.'); const P = pieces.map((p) => ({ ...p })); for (const p of P) { if (!TYPES.includes(p.type)) throw new Error(`Unknown piece "${p.type}". Use: ${TYPES.join(', ')}.`); if (p.part && !PARTS[p.part]) throw new Error('part must be one of ' + J.join(', ')); if (p.type === 'choice' && !(p.options?.length > 1 && p.options[p.answer])) throw new Error('A choice needs options and the index of the right answer.'); if (p.type === 'bars' && !p.bars?.every((b) => Number.isFinite(b.value))) throw new Error('bars need {label, value}.'); if (p.type === 'buttons' && !p.actions?.length) throw new Error('buttons need actions.'); if (p.type === 'links' && !p.links?.every((l) => /^(https:|#)/.test(l.url))) throw new Error('links need https urls.'); if (p.type === 'part' && !p.part) throw new Error('Say which part.'); p.key = 'c' + (this.cn = (this.cn || 0) + 1); }
    this.skipIntro(); this.composed = true; this.didCompose = true; this.eyesOn(P.some((p) => p.type === 'camera')); if (P.some((p) => ['flow', 'score'].includes(p.type))) { this.modeB.hidden = false; this.wakeBrain().catch(() => {}); } const back = h('button.btn', { onclick: () => this.go(this.step.id) }, icon('back'), 'Back to my path'); this.say(String(title || '').slice(0, 90), String(text).slice(0, 420), [back]); this.pieces.show(P); const f = P.find((p) => p.part); if (f) this.duck.look = this.joint(PARTS[f.part].n); return { shown: P.map((p) => p.type) };
  }
  describe() { return `the room with the SO-101 arm. Current step: "${this.step.title}" (${this.step.text})${this.finished ? ', done' : ''}. Parts woken: ${this.awake} of 6. Floating pieces now: ${this.pieces.live.map((p) => p.spec.type + (p.spec.part ? ' ' + p.spec.part : '')).join(', ') || 'none'}. Last sentence told to the robot model: "${this.saying || 'none yet'}".`; }
  state() { return { step: this.step.id, steps: STEPS.map((s) => ({ id: s.id, title: s.title, done: !!this.S.lessons[s.id] })), arm: this.arm.state(), cubes_m: Object.fromEntries(COLORS.map((c, i) => [c, this.arm.sim.cubeAt(i).map((v) => +v.toFixed(3))])), model: this.brainInfo ? { parameters: this.brainInfo.parameters, demonstrations: this.brainInfo.demonstrations, words: this.brainInfo.words.slice(2), evidence: this.brainInfo.evidence } : 'not loaded yet', covered_camera: this.covered === null ? 'none' : this.covered ? 'wrist' : 'table' }; }
}
