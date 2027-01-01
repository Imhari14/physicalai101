// The inside of a joint: a DC motor, gears, a weight, a sensor and a small controller. Drawn and simulated here, not a copy of one product.
import * as THREE from '../vendor/three/three.module.js';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), PAIR = 3, SPIN = 24, STALL = 0.15, STEP = 0.048;

/** The numbers behind the picture. Kept apart from the drawing so it can be tested. */
export class MotorSim {
  constructor() { this.reset(); }
  reset(mode = 'spin') { this.mode = mode; this.volts = 0; this.pairs = mode === 'spin' ? 0 : mode === 'lift' ? 0 : 3; this.rotor = 0; this.angle = 0; this.weight = mode === 'lift' ? 1 : 0; this.sensor = false; this.goal = 0; this.burst = 0; this.knock = 0; }
  get ratio() { return PAIR ** this.pairs; }
  setPairs(n) { this.pairs = n; this.angle = 0; }
  /** Without a sensor the best you can do is run the motor for a guessed time. A tired battery or a stiffer joint changes where that ends. */
  runFor(seconds, strength = 1) { this.angle = 0; this.sensor = false; this.burst = seconds; this.strength = strength; }
  useSensor(on) { this.sensor = on; this.burst = 0; }
  /** What the controller works with: how far there still is to go. */
  get left() { return this.goal - this.angle; }
  push(way = 1) { this.knock = 0.22; this.way = way; }
  step(dt) {
    if (this.mode === 'spin') { this.rotor += this.volts * 7 * dt; this.speed = this.volts; return; }
    if (this.mode === 'servo') this.volts = this.sensor ? this.knock > 0 ? 0 : clamp(this.left * 5, -1, 1) : this.burst > 0 ? this.strength : 0;
    const before = this.angle, n = 12, h = dt / n;
    for (let i = 0; i < n; i++) { const load = this.weight * Math.sin(this.angle) / (STALL * this.ratio); this.angle = clamp(this.angle + (SPIN / this.ratio) * (this.volts - load) * h, this.mode === 'servo' ? -0.2 : 0, 2.7); }
    if (this.burst > 0) this.burst -= dt;
    if (this.knock > 0) { this.angle = clamp(this.angle + this.way * 3.2 * dt, -0.2, 2.7); this.knock -= dt; }
    this.rotor += (this.angle - before) * this.ratio * (this.pairs % 2 ? -1 : 1); this.speed = (this.angle - before) * this.ratio / dt / SPIN;
  }
  get lifted() { return this.weight > 0 && this.angle > Math.PI / 2; }
}

function gearShape(r, teeth) {
  const s = new THREE.Shape(), d = 0.0034; for (let i = 0; i < teeth; i++) for (const [f, rr] of [[0, r - d / 2], [0.22, r - d / 2], [0.32, r + d / 2], [0.68, r + d / 2], [0.78, r - d / 2]]) { const a = ((i + f) / teeth) * Math.PI * 2; s[i || f ? 'lineTo' : 'moveTo'](rr * Math.cos(a), rr * Math.sin(a)); }
  s.closePath(); if (r > 0.02) for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2, p = new THREE.Path(); p.absarc(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, r * 0.2, 0, Math.PI * 2, true); s.holes.push(p); } return s;
}
const extrude = (shape, depth, bevel = 0.0006) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 });
const arcShape = (r0, r1, a0, a1) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, a0, a1, false); s.absarc(0, 0, r0, a1, a0, true); s.closePath(); return s; };

export class MotorView {
  constructor() {
    this.sim = new MotorSim(); this.bodies = []; const M = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 0.3, clearcoatRoughness: 0.4, ...o });
    this.world = { kind: 'motor', sim: { busy: false }, advance: (dt) => this.sim.step(Math.min(dt, 0.05)), reset() {}, onTick: null };
    this.root = new THREE.Group(); this.root.rotation.x = -Math.PI / 2; this.place = new THREE.Group(); this.place.position.set(0.12, -0.03, 0.135); this.place.rotation.z = -0.1; this.place.scale.setScalar(1.12); this.root.add(this.place); this.marker = { visible: false };
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0))), ax = (g, x = 0) => { g.quaternion.copy(turn); g.position.x = x; return g; }; // draw in a flat y-z plane, extruded along x
    const mesh = (geo, mat, parent) => { const o = new THREE.Mesh(geo, mat); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }, flat = (parent, x) => { const g = new THREE.Group(); ax(g, x); parent.add(g); return g; };
    const steel = M(0xaeb5bf, { metalness: 0.55, roughness: 0.35 }), dark = M(0x23262d), red = M(0xe5484d), blue = M(0x2f6fed), brass = M(0xe0b04a, { metalness: 0.35, roughness: 0.4 }), white = M(0xf7f8fa);
    // motor: an open steel can, two fixed magnets and a rotor with three coils
    const can = flat(this.place, -0.17); mesh(extrude(arcShape(0.052, 0.0555, Math.PI * 1.03, Math.PI * 2.42), 0.108), steel, can);
    // the front of the case, closed at first so it is plainly one motor, then lifted away
    this.cover = new THREE.Group(); this.place.add(this.cover); const lid = flat(this.cover, -0.17); mesh(extrude(arcShape(0.052, 0.0555, Math.PI * 0.42, Math.PI * 1.03), 0.108), M(0xaeb5bf, { metalness: 0.55, roughness: 0.35 }), lid); this.end = flat(this.cover, -0.062); mesh(extrude(arcShape(0.008, 0.0555, 0, Math.PI * 2), 0.004), M(0x8b929d, { metalness: 0.5 }), this.end); this.back = flat(this.place, -0.172); mesh(extrude(arcShape(0.0001, 0.0555, 0, Math.PI * 2), 0.003), dark, this.back); this.open = 1;
    const mags = (this.mags = flat(this.place, -0.16)); mesh(extrude(arcShape(0.041, 0.051, Math.PI * 0.03, Math.PI * 0.39), 0.085), red, mags); mesh(extrude(arcShape(0.041, 0.051, Math.PI * 1.03, Math.PI * 1.39), 0.085), blue, mags);
    this.rotor = new THREE.Group(); this.place.add(this.rotor); const rod = mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.2, 24), steel, this.rotor); rod.rotation.z = Math.PI / 2; rod.position.x = -0.085; mesh(extrude(arcShape(0.0001, 0.011, 0, Math.PI * 2), 0.018), brass, flat(this.rotor, -0.176)); this.poles = [];
    for (let i = 0; i < 3; i++) { const p = new THREE.Group(); p.rotation.x = (i / 3) * Math.PI * 2; this.rotor.add(p); const face = flat(p, -0.152), tip = M(0xc9ced6, { emissiveIntensity: 0.9 }); mesh(extrude(arcShape(0.031, 0.0375, Math.PI / 2 - 0.72, Math.PI / 2 + 0.72), 0.07), tip, face);
      const stem = mesh(new THREE.BoxGeometry(0.07, 0.012, 0.026), steel, p); stem.position.set(-0.117, 0, 0.018); const cu = M(0xc8703a, { metalness: 0.4, roughness: 0.35 }); for (let k = 0; k < 6; k++) { const c = mesh(new THREE.TorusGeometry(0.0135, 0.0022, 10, 40), cu, p); c.scale.set(2.95, 0.95, 1); c.position.set(-0.117, 0, 0.0105 + k * 0.0037); } this.poles.push({ tip, a: (i / 3) * Math.PI * 2 }); }
    // gears: each small wheel turns a wheel with three times as many teeth
    const big = extrude(gearShape(0.036, 30), 0.011), small = extrude(gearShape(0.012, 10), 0.014); this.gears = [];
    this.pinion = new THREE.Group(); this.place.add(this.pinion); mesh(small, brass, flat(this.pinion, -0.036));
    for (let k = 1; k <= 3; k++) { const g = new THREE.Group(); g.position.set(0, k * STEP, 0); this.place.add(g); const x = -0.034 + (k - 1) * 0.016; mesh(big, k === 3 ? white : k === 2 ? brass : white, flat(g, x)); const s = k < 3 && mesh(small, brass, flat(g, x + 0.014)); const r = mesh(new THREE.CylinderGeometry(0.0036, 0.0036, 0.05, 20), steel, g); r.rotation.z = Math.PI / 2; r.position.x = x + 0.012; this.gears.push({ g, s }); }
    // the joint's output: a lever, with a weight on it when there is something to lift
    this.arm = new THREE.Group(); this.place.add(this.arm); const hub = mesh(extrude(arcShape(0.0001, 0.014, 0, Math.PI * 2), 0.012), dark, flat(this.arm, 0.022)); void hub; const beam = mesh(new THREE.BoxGeometry(0.009, 0.013, 0.088), M(0xfdc010), this.arm); beam.position.set(0.028, 0, -0.044);
    this.load = mesh(new THREE.BoxGeometry(0.034, 0.034, 0.034), M(0xf08a24), this.arm); this.load.position.set(0.028, 0, -0.092);
    // sensor and controller
    this.sense = new THREE.Group(); this.place.add(this.sense); this.disc = new THREE.Group(); this.sense.add(this.disc); const d = flat(this.disc, 0.037); mesh(extrude(arcShape(0.0001, 0.0105, 0, Math.PI), 0.005), red, d); mesh(extrude(arcShape(0.0001, 0.0105, Math.PI, Math.PI * 2), 0.005), blue, d);
    this.board = mesh(new THREE.BoxGeometry(0.09, 0.055, 0.004), M(0x1f7a4d), this.place); this.board.position.set(-0.1, 0.13, -0.07); this.chip = mesh(new THREE.BoxGeometry(0.02, 0.02, 0.005), dark, this.board); this.chip.position.z = 0.004;
    const wire = new THREE.CatmullRomCurve3([[0.048, 3 * STEP, 0], [0.06, 3 * STEP + 0.05, -0.02], [-0.02, 3 * STEP + 0.045, -0.05], [-0.066, 0.14, -0.053]].map((v) => new THREE.Vector3(...v))); this.wire = mesh(new THREE.TubeGeometry(wire, 40, 0.0017, 8), M(0x2f6fed), this.place);
    // the dial shows where the joint was told to go
    this.dial = new THREE.Group(); this.place.add(this.dial); const ring = flat(this.dial, 0.012); mesh(extrude(arcShape(0.098, 0.1, -Math.PI / 2, Math.PI * 0.32), 0.001, 0.0001), M(0xb7bec8), ring).castShadow = false; this.aim = new THREE.Group(); this.dial.add(this.aim); const t = mesh(new THREE.BoxGeometry(0.004, 0.005, 0.03), M(0x2f6fed), this.aim); t.position.set(0.013, 0, -0.105);
    // a yellow pointer and an arrow, so the way the rod turns is easy to see
    const yellow = M(0xfdc010), ptr = mesh(new THREE.BoxGeometry(0.004, 0.007, 0.024), yellow, this.rotor); ptr.position.set(0.013, 0, 0.012); this.ptr = ptr;
    this.way = new THREE.Group(); this.way.position.x = 0.016; this.place.add(this.way); const arc = flat(this.way, 0); mesh(extrude(arcShape(0.034, 0.0375, Math.PI * 0.12, Math.PI * 0.88), 0.002, 0.0002), M(0x16181d), arc); const tip = mesh(new THREE.ConeGeometry(0.0075, 0.015, 20), M(0x16181d), arc); tip.position.set(Math.cos(Math.PI * 0.9) * 0.0358, Math.sin(Math.PI * 0.9) * 0.0358, 0.001); tip.rotation.z = Math.PI * 0.95;
    const inside = this.place.children.filter((o) => ![this.arm, this.dial, this.way].includes(o)); this.guts = new THREE.Group(); this.place.add(this.guts); this.guts.add(...inside);
    // the battery stands beside the motor. Its two wires stay where they are; the battery is what turns round.
    this.batt = new THREE.Group(); this.batt.position.set(-0.09, 0.2, 0); this.place.add(this.batt); const cell = mesh(new THREE.BoxGeometry(0.05, 0.088, 0.066), M(0x2b2f38), this.batt); cell.position.z = -0.074; const band = mesh(new THREE.BoxGeometry(0.0508, 0.0888, 0.02), M(0xf08a24), this.batt); band.position.z = -0.094;
    for (const [y, plus] of [[-0.024, true], [0.024, false]]) { const c = M(plus ? 0xe5484d : 0xf7f8fa), post = mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.012, 24), steel, this.batt); post.rotation.x = Math.PI / 2; post.position.set(0, y, -0.036); for (const x of [0.0262, -0.0262]) { const bar = mesh(new THREE.BoxGeometry(0.002, 0.018, 0.0045), c, this.batt); bar.position.set(x, y, -0.062); if (plus) { const up = mesh(new THREE.BoxGeometry(0.002, 0.0045, 0.018), c, this.batt); up.position.set(x, y, -0.062); } } }
    const P = [[-0.09, 0.176, -0.03], [-0.09, 0.224, -0.03]], T = [[-0.085, 0.054, 0.02], [-0.135, 0.054, 0.012]], vec = (v) => new THREE.Vector3(...v), wires = [new THREE.CatmullRomCurve3([P[0], [-0.09, 0.172, 0.005], [-0.085, 0.115, 0.03], T[0]].map(vec)), new THREE.CatmullRomCurve3([T[1], [-0.135, 0.11, 0.055], [-0.1, 0.2, 0.045], P[1]].map(vec))];
    this.leads = new THREE.Group(); this.place.add(this.leads); this.tubes = wires.map((c) => mesh(new THREE.TubeGeometry(c, 48, 0.0022, 10), M(0x8b929d), this.leads).geometry); this.arrive = 1; for (const t of T) { const e = mesh(new THREE.BoxGeometry(0.01, 0.008, 0.01), brass, this.leads); e.position.set(...t); }
    this.flow = wires.flatMap((c) => Array.from({ length: 6 }, (_, i) => { const m = mesh(new THREE.SphereGeometry(0.0048, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb800 }), this.leads); m.castShadow = m.receiveShadow = false; return { m, c, u: i / 6 }; })); this.run = 0;
    // the black block everything ends up in
    this.box = new THREE.Group(); this.box.position.set(-0.05, 0.05, 0); this.place.add(this.box); const rr = new THREE.Shape(), w = 0.0585, hh = 0.0325, r = 0.006; rr.moveTo(-w + r, -hh); rr.lineTo(w - r, -hh); rr.quadraticCurveTo(w, -hh, w, -hh + r); rr.lineTo(w, hh - r); rr.quadraticCurveTo(w, hh, w - r, hh); rr.lineTo(-w + r, hh); rr.quadraticCurveTo(-w, hh, -w, hh - r); rr.lineTo(-w, -hh + r); rr.quadraticCurveTo(-w, -hh, -w + r, -hh);
    this.skin = M(0x1b1d22, { transparent: true, roughness: 0.5 }); for (const [x, d] of [[-0.0455, 0.029], [-0.0155, 0.043], [0.0285, 0.017]]) mesh(extrude(rr, d, 0.001), this.skin, flat(this.box, x));
    this.root.traverse((o) => (o.userData.motor = true)); this.mode('spin');
  }
  mode(m) { this.open = m === 'spin' ? 0 : 1; this.t = 0; this.sim.reset(m === 'pack' ? 'servo' : m); this.kind = m; this.plugged = false; this.amount = 0.7; this.lift = 1; this.turned = 0; this.turnTo = 0; this.pack = 0; this.packTo = 0; if (m === 'pack') { this.sim.sensor = true; } if (m === 'servo') this.sim.goal = Math.PI / 2; this.update(); }
  /** Connect the battery, or take it off, turn it round and connect it again. */
  plug() { this.plugged = true; } flip() { this.turnTo += Math.PI; }
  battery(dt) {
    const turning = this.turnTo - this.turned > 0.001; if (turning && this.lift > 0.98) this.turned = Math.min(this.turnTo, this.turned + dt * 6); const want = this.plugged && !turning ? 0 : 1; this.lift += clamp(want - this.lift, -dt * 4, dt * 4);
    this.batt.position.z = -0.022 * this.lift; this.batt.rotation.z = this.turned; const side = Math.round(this.turned / Math.PI) % 2 ? 1 : -1; this.sim.volts = this.plugged && !turning && this.lift < 0.02 ? side * this.amount : 0;
    this.run += -this.sim.volts * dt * 0.7; for (const f of this.flow) { f.m.visible = this.sim.volts !== 0; f.c.getPoint((((f.u + this.run) % 1) + 1) % 1, f.m.position); }
  }
  update() {
    const now = performance.now(), dt = Math.min(0.05, (now - (this.last || now)) / 1000); this.last = now; if (this.open < 1 && !this.closed) { this.t += dt; const u = Math.max(0, Math.min(1, (this.t - 1.5) / 1.3)); this.open = u; } const e = this.open * this.open * (3 - 2 * this.open); this.cover.visible = e < 0.999; this.cover.position.set(e * 0.12, -e * 0.13, e * 0.13); this.cover.traverse((o) => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = 1 - e; } });
    const s = this.sim, k = s.pairs, spin = this.kind === 'spin', servo = !spin && this.kind !== 'lift', sensed = s.sensor; if (spin) this.battery(dt);
    if (this.arrive > 0 && this.arrive < 1 || this.coming) { this.arrive = Math.min(1, this.arrive + dt / 0.7); if (this.arrive === 1) this.coming = false; } const r = this.arrive, up = 1 - (1 - r) ** 3; // the battery comes after the motor, then its wires grow across
    this.batt.scale.setScalar(Math.max(0.001, up)); this.tubes.forEach((g, i) => { const N = g.index.count, c = Math.round(N / 6 * up) * 6; g.setDrawRange(i ? 0 : N - c, c); });
    this.ptr.visible = spin && r > 0; this.batt.visible = this.leads.visible = spin && r > 0; this.way.visible = spin && Math.abs(s.volts) > 0.05; this.way.scale.y = s.volts > 0 ? 1 : -1; this.rotor.rotation.x = s.rotor; this.pinion.rotation.x = s.rotor; this.pinion.visible = k > 0;
    this.gears.forEach(({ g, s: sm }, i) => { g.visible = i < k; g.rotation.x = (s.rotor / PAIR ** (i + 1)) * (i % 2 ? 1 : -1) + (i % 2 ? 0 : Math.PI / 30); if (sm) sm.visible = i + 1 < k; });
    this.pack += clamp(this.packTo - this.pack, -dt * 0.5, dt * 0.5); const q = this.pack * this.pack * (3 - 2 * this.pack), z = 1 - 0.58 * q; this.guts.scale.setScalar(z); this.guts.position.set((-0.05 + 0.065 * 0.42) * q, (0.05 - 0.065 * 0.42) * q, 0); this.guts.visible = this.pack < 0.999; this.box.visible = this.pack > 0.45; this.skin.opacity = clamp((this.pack - 0.45) / 0.45, 0, 1);
    const oy = k * STEP * (1 - q) + 0.0832 * q, ox = -0.024 * q; this.arm.visible = !spin; this.arm.position.set(ox, oy, 0); this.dial.position.set(ox, oy, 0); this.arm.rotation.x = s.angle; this.load.visible = s.weight > 0; this.dial.visible = servo; this.sense.visible = servo && sensed; this.sense.position.y = k * STEP; this.disc.rotation.x = s.angle; this.board.visible = this.wire.visible = servo && sensed; this.aim.rotation.x = s.goal;
    // a coil becomes the kind of magnet that is pushed by one fixed magnet and pulled by the other
    const v = s.volts, on = Math.min(1, Math.abs(v) * 1.2); for (const p of this.poles) { const side = Math.sin(Math.PI / 2 + p.a + s.rotor - 0.66) * Math.sign(v || 1), c = side > 0 ? 0xe5484d : 0x2f6fed; p.tip.color.set(0xc9ced6).lerp(new THREE.Color(c), on * Math.min(1, Math.abs(side) * 2.2)); p.tip.emissive.set(c); p.tip.emissiveIntensity = 0.25 * on * Math.min(1, Math.abs(side) * 2); }
  }
  /** A named part, in the arm's coordinates. */
  at(name) {
    this.root.updateWorldMatrix(true, true); const k = this.sim.pairs * STEP, a = this.sim.angle, out = { lever: [0.03, 0.07 * Math.sin(a), -0.07 * Math.cos(a)], load: [0.03, 0.09 * Math.sin(a), -0.09 * Math.cos(a)] }[name], fixed = { battery: [-0.063, 0.2, -0.06], block: [-0.03, 0.03, 0.034] }[name];
    const v = out ? this.arm.localToWorld(new THREE.Vector3(out[0], 0, -Math.hypot(out[1], out[2]))) : fixed ? this.place.localToWorld(new THREE.Vector3(...fixed)) : this.guts.localToWorld(new THREE.Vector3(...({ case: [-0.13, -0.047, 0.026], shaft: [0.005, 0, 0.004], coil: [-0.1, -0.022, 0.018], magnet: [-0.08, 0.033, 0.036], gears: [-0.01, Math.max(0, k - STEP / 2), 0.03], sensor: [0.042, k, 0], board: [-0.056, 0.13, -0.068] }[name] || [0, 0, 0]))); return [v.x, -v.z, v.y];
  }
}
