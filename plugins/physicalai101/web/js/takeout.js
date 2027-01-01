// The way into the motor chapter: one black block slides out of the arm, grows, and turns see-through with the motor inside it.
// The arm and the block are the makers' own shapes. Only the motor inside is our drawing.
import * as THREE from 'three';
const ease = (t, a, b) => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * u * (u * (6 * u - 15) + 10); }, mix = (a, b, k) => a + (b - a) * k;
const AT = { near: [0, 1.2], slide: [1.0, 1.75], fade: [1.55, 2.3], fly: [1.7, 3.0], glass: [2.9, 3.35], gone: [3.75, 4.3] }, GROW = 5.4;
export const TAKEOUT = AT.gone[1];

export class TakeOut {
  /** `view` is what the camera ends on. `say` gets each short line, `done` runs once, also when skipped. */
  constructor({ stage, arm, motor, view, apart = 0, sound, say, done }) {
    Object.assign(this, { stage, arm, motor, sound, say, done }); this.t = 0; this.step = 0; this.world = { kind: 'takeout', sim: { busy: false }, advance: (dt) => this.advance(Math.min(dt, 0.05)), onTick: null };
    this.root = new THREE.Group(); arm.explode(apart); arm.update(); arm.root.updateWorldMatrix(true, true);
    const sim = arm.world.sim, part = arm.bodies[sim.id('body', 'lower_arm')].children.find((o) => o.isMesh && !o.userData.ui && o.material.color.r < 0.2); this.part = part;
    this.glass = part.material.clone(); this.block = new THREE.Mesh(part.geometry, this.glass); this.block.castShadow = this.block.receiveShadow = true; this.block.renderOrder = 5; this.root.add(this.block); this.bodies = [this.block];
    this.p0 = new THREE.Vector3(); this.q0 = new THREE.Quaternion(); part.matrixWorld.decompose(this.p0, this.q0, new THREE.Vector3()); part.visible = false;
    // it leaves along the axle of its joint, on the side the camera is on
    const j = sim.id('joint', 'wrist_flex'), ax = sim.model.jnt_axis, out = new THREE.Vector3(ax[j * 3], ax[j * 3 + 1], ax[j * 3 + 2]).transformDirection(arm.bodies[sim.model.jnt_bodyid[j]].matrixWorld); if (out.dot(stage.camera.position.clone().sub(this.p0)) < 0) out.negate(); this.p1 = this.p0.clone().addScaledVector(out, 0.075);
    // where it ends: around the motor, its axle along the motor's
    motor.root.updateWorldMatrix(true, true); const pl = motor.place, pq = pl.getWorldQuaternion(new THREE.Quaternion()); this.p2 = pl.localToWorld(new THREE.Vector3(-0.082, 0.042, 0)); let best = -1;
    for (const a of [1, -1]) for (const b of [1, -1]) { const X = new THREE.Vector3(0, 0, a), Y = new THREE.Vector3(b, 0, 0), q = pq.clone().multiply(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)))), d = Math.abs(q.dot(this.q0)); if (d > best) { best = d; this.q2 = q; } }
    // everything else on the table fades together; the materials go back afterwards
    const copy = new Map(); this.swap = []; this.shade = []; arm.root.traverse((o) => { if (!o.isMesh || o === part || o.parent === part) return; if (o.castShadow) this.shade.push(o); if (o.material.colorWrite === false || !o.visible) return; const m = o.material; if (!copy.has(m)) { const c = m.clone(); c.transparent = true; c.userData.full = m.opacity; copy.set(m, c); } this.swap.push([o, m]); o.material = copy.get(m); }); this.faded = [...copy.values()];
    const c = stage.camera, near = out.clone().multiplyScalar(0.3).add(new THREE.Vector3(0.16, 0.13, 0)); stage.fly = null; stage.controls.enabled = false; stage.shift = view.shift || 0; stage.resize();
    this.cam = [[c.position.clone(), stage.controls.target.clone()], [this.p0.clone().add(near), this.p0.clone().addScaledVector(out, 0.03)], [new THREE.Vector3(...view.from), new THREE.Vector3(...view.at)]];
    motor.root.visible = false; motor.arrive = 0; motor.closed = true; stage.show([arm, this, motor]); say('Let’s take out one black block.');
    this.skip = (e) => { if (e.type === 'keydown' && (e.repeat || ['Tab', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key))) return; this.end(); }; for (const e of ['pointerdown', 'keydown']) addEventListener(e, this.skip, true);
    this.place();
  }
  update() {}
  advance(dt) {
    if (this.over) return; this.t += dt; const t = this.t, cue = (n, at, f) => { if (this.step === n && t >= at) { this.step++; f(); } };
    cue(0, AT.slide[0], () => this.sound.tick()); cue(1, AT.slide[1], () => this.sound.thud()); cue(2, AT.glass[0], () => { this.glass.transparent = true; this.glass.depthWrite = false; this.glass.needsUpdate = true; this.motor.root.visible = true; this.say('The motor is inside.'); });
    cue(3, AT.gone[0], () => { this.motor.closed = false; this.motor.t = 1.5; });
    if (t >= AT.gone[1]) this.end(); else this.place();
  }
  place() {
    const t = this.t, s = ease(t, ...AT.slide), f = ease(t, ...AT.fly), n = ease(t, ...AT.near), b = this.block, [a, c, d] = this.cam, lift = Math.sin(Math.PI * f) * 0.05;
    b.position.lerpVectors(this.p0, this.p1, s).lerp(this.p2, f); b.position.y += lift; b.quaternion.slerpQuaternions(this.q0, this.q2, f); b.scale.setScalar(mix(1, GROW, f));
    const g = ease(t, ...AT.glass), e = ease(t, ...AT.gone); this.glass.opacity = mix(1, 0.34, g) * (1 - e); b.castShadow = g < 0.5;
    const k = 1 - ease(t, ...AT.fade); for (const m of this.faded) m.opacity = m.userData.full * k; const solid = k > 0.55; if (solid !== this.solid) { this.solid = solid; this.shade.forEach((o) => (o.castShadow = solid)); } this.arm.root.visible = k > 0.001;
    const cam = this.stage.camera.position, at = this.stage.controls.target; cam.lerpVectors(a[0], c[0], n).lerp(d[0], f); at.lerpVectors(a[1], c[1], n).lerp(d[1], f);
  }
  /** Put everything back and start the lesson. `quiet` is for leaving to another step. */
  end(quiet = false) {
    if (this.over) return; this.over = true; for (const e of ['pointerdown', 'keydown']) removeEventListener(e, this.skip, true);
    this.swap.forEach(([o, m]) => (o.material = m)); this.faded.forEach((m) => m.dispose()); this.shade.forEach((o) => (o.castShadow = true)); this.part.visible = true; this.arm.root.visible = true; this.arm.explode(0); this.glass.dispose(); this.motor.root.visible = true; if (this.motor.closed) { this.motor.closed = false; this.motor.t = 1; } this.stage.controls.enabled = true;
    if (quiet) { this.motor.arrive = 1; return; } this.stage.camera.position.copy(this.cam[2][0]); this.stage.controls.target.copy(this.cam[2][1]); this.stage.show([this.motor]); this.done();
  }
}
