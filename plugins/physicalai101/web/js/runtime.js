// Loads MuJoCo and the policies once, and turns them into worlds the page can show and drive.
import { compile, light, meshFiles, DuckSim, ArmSim, DUCK_SCENE, ARM_SCENE, patchArmXml, patchDuckXml, PHYS_DT, CTRL_DECIM } from './sim.js';
import { unpackMeshes } from './unpack.js'; import { randomScene } from './expert.js'; import { LabWorld, stock, armFile, duckFile } from './lab.js';
export const TICK = PHYS_DT * CTRL_DECIM;
const get = async (u, as = 'arrayBuffer') => { const r = await fetch(u); if (!r.ok) throw new Error(`${u} did not load (${r.status})`); return r[as](); };
let mjP; const mujoco = () => (mjP ??= import('/vendor/mujoco/mujoco.js').then((m) => m.default({ locateFile: () => '/vendor/mujoco/mujoco.wasm' })));

const packs = {}, meshes = (dir) => (packs[dir] ??= get(`/robots/${dir}/touch.pack`).then(unpackMeshes).catch((e) => { delete packs[dir]; throw e; }));
/** A robot's files, ready for MuJoCo. Its drawing loads at the same time. */
async function parts(dir, name, patch) {
  const [raw, packed] = await Promise.all([get(`/robots/${dir}/${name}`, 'text'), meshes(dir), import('./look.js').then((l) => l.loadLook(dir))]), out = { [name]: patch(light(raw)) }; for (const f of meshFiles(out[name])) out['assets/' + f] = packed[f]; return out;
}
async function robot(dir, name, scene, patch) { const [mj, files] = await Promise.all([mujoco(), parts(dir, name, patch)]); return { mj, model: compile(mj, dir, files, scene) }; }
let ortP; const ort = () => (ortP ??= import('/vendor/ort/ort.wasm.min.mjs').then((o) => { o.env.wasm.wasmPaths = '/vendor/ort/'; o.env.wasm.numThreads = 1; return o; }));
export async function policyFrom(bytes) {
  const o = await ort(), s = await o.InferenceSession.create(new Uint8Array(bytes)), n = s.inputNames[0];
  const run = async (obs) => (await s.run({ [n]: new o.Tensor('float32', obs, [1, obs.length]) }))[s.outputNames[0]].data;
  let out; try { if (s.inputNames.length !== 1) throw 0; out = await run(new Float32Array(61)); } catch { throw new Error('This policy does not take the 61 numbers a Microduck policy expects.'); }
  if (out.length !== 14 || !out.every(Number.isFinite)) throw new Error('This policy does not return the 14 joint targets a Microduck needs.');
  return run;
}
const cache = {}; const once = (k, f) => (cache[k] ??= f().catch((e) => { delete cache[k]; throw e; }));
export const loadDuck = () => once('duck', async () => {
  const { mj, model } = await robot('microduck', 'robot_walk.xml', DUCK_SCENE, patchDuckXml); let p; // walking needs a big download, so it waits until the duck has to walk
  const walk = () => (p ??= get('/policies/velstand.onnx').then(policyFrom).catch((e) => { p = null; throw e; })), w = new DuckWorld(new DuckSim(mj, model), async (o) => (await walk())(o)); w.canWalk = walk; return w;
});
export const loadArm = () => once('arm', async () => { const { mj, model } = await robot('so101', 'so101_new_calib.xml', ARM_SCENE, patchArmXml); return new ArmWorld(new ArmSim(mj, model)); });

/** The Lab: both robots and any objects in one world. */
export const loadLab = () => once('lab', async () => {
  const [mj, arm, duck, bytes] = await Promise.all([mujoco(), parts('so101', 'so101_new_calib.xml', armFile), parts('microduck', 'robot_walk.xml', duckFile), get('/policies/velstand.onnx')]); stock(mj, arm, duck); let pick; const beak = async (o) => (await (pick ??= get('/policies/ground_pick.onnx').then(policyFrom).catch((e) => { pick = null; throw e; })))(o); return new LabWorld(mj, await policyFrom(bytes), beak);
});

// Physics runs in fixed 20 ms ticks. The screen draws in between, blending the last two ticks.
class World {
  constructor(sim) { this.sim = sim; this.acc = 0; this.now = this.snap(); this.prev = this.now; this.paused = false; this.running = false; this.onTick = null; }
  snap() { return { p: Float32Array.from(this.sim.data.xpos), q: Float32Array.from(this.sim.data.xquat) }; }
  sync() { this.now = this.snap(); this.prev = this.now; this.acc = 0; }
  async advance(dt) {
    if (this.paused || this.running) return; this.running = true;
    try { this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= TICK) { this.acc -= TICK; await this.tick(); this.prev = this.now; this.now = this.snap(); this.onTick?.(); } } finally { this.running = false; }
  }
  get alpha() { return this.paused ? 1 : Math.min(1, this.acc / TICK); }
}
export const wilson = (k, n) => { const z = 1.96, p = k / n, d = 1 + z * z / n, c = p + z * z / (2 * n), h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)]; };
const report = (k, n, extra) => { const [a, b] = wilson(k, n); return { successes: k, trials: n, rate_pct: Math.round(100 * k / n), likely_range_pct: [Math.round(a * 100), Math.round(b * 100)], ...extra }; };
const breathe = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); }); // lets the page draw; unlike setTimeout it is not slowed in background tabs

export class DuckWorld extends World {
  constructor(sim, policy) {
    super(sim); this.kind = 'microduck'; this.stock = policy; this.policy = policy; this.policyName = 'velstand (Pollen Robotics)';
    const m = sim.model; this.base = { fr: m.geom_friction.slice(), gain: m.actuator_gainprm.slice(), bias: m.actuator_biasprm.slice(), force: m.actuator_forcerange.slice(), mass: m.body_mass[sim.trunk] };
    this.floor = sim.id('geom', 'floor'); this.world = { friction: 1, motor_strength: 1, extra_load_g: 0 }; this.stopAt = 0; this.lastObs = null;
  }
  async tick() { const s = this.sim; if (this.stopAt && s.steps * PHYS_DT > this.stopAt) { this.drive(0, 0, 0); } await s.tick(this.policy); }
  drive(vx, vy = 0, wz = 0, seconds = 0) { this.sim.command.set([vx, vy, wz], 0); this.stopAt = seconds ? this.sim.steps * PHYS_DT + seconds : 0; }
  look(pitch, yaw) { this.sim.command[4] = pitch; this.sim.command[5] = yaw; }
  setWorld(w) {
    Object.assign(this.world, Object.fromEntries(Object.entries(w).filter(([, v]) => Number.isFinite(v))));
    const m = this.sim.model, b = this.base, k = this.world.motor_strength, f = this.world.friction;
    m.geom_friction.set(b.fr.map((x) => x * f)); m.actuator_gainprm.set(b.gain.map((x) => x * k)); m.actuator_biasprm.set(b.bias.map((x) => x * k)); m.actuator_forcerange.set(b.force.map((x) => x * k));
    m.body_mass[this.sim.trunk] = b.mass + this.world.extra_load_g / 1000;
    return { ...this.world };
  }
  reset(at) { this.sim.command.fill(0); this.stopAt = 0; this.sim.reset(at); this.sync(); }
  state() { const s = this.sim, p = s.pose; return { robot: 'microduck', policy: this.policyName, fallen: s.fallen, position_m: { x: +p.x.toFixed(2), y: +p.y.toFixed(2) }, heading_deg: Math.round(p.yaw * 57.2958), command: { forward: s.command[0], sideways: s.command[1], turn: s.command[2] }, world: { ...this.world } }; }
  async evaluate({ trials = 20, push_speed = 0.5, forward = 0 } = {}, onProgress) {
    const s = new DuckSim(this.sim.mj, this.sim.model); let up = 0; s.command[0] = forward;
    try {
      for (let n = 0; n < trials; n++) {
        s.reset(); s.command.fill(0); s.command[0] = forward;
        const at = 50 + (Math.random() * 25 | 0), dir = Math.random() * 6.2832; let fell = false;
        for (let i = 0; i < 175 && !fell; i++) { if (i === at) s.push(push_speed * Math.cos(dir), push_speed * Math.sin(dir)); await s.tick(this.policy); fell = s.fallen; }
        if (!fell) up++; onProgress?.(n + 1, trials, up); await breathe();
      }
    } finally { s.data.delete(); }
    return report(up, trials, { measured: 'still standing 2 or more seconds after a shove', push_speed, forward, world: { ...this.world } });
  }
}
export class ArmWorld extends World {
  constructor(sim) { super(sim); this.kind = 'so101'; this.waiters = []; }
  async tick() { if (this.pilot) await this.pilot.tick(); const was = this.sim.busy; this.sim.tick(); if (was && !this.sim.busy) { this.waiters.splice(0).forEach((f) => f()); } }
  done() { return this.sim.busy ? new Promise((r) => this.waiters.push(r)) : Promise.resolve(); }
  reset(o) { this.sim.reset(o); this.sync(); this.waiters.splice(0).forEach((f) => f()); }
  newCube() { this.reset({ cubes: randomScene(this.sim.goal) }); }
  moveTo(q, grip, t = 1.2, name = 'Move') { this.sim.run([{ q, grip, t, name }]); return this.done(); }
  reach(p, t = 1.2) { const q = this.sim.ik(p); if (!q) return null; return this.moveTo(q, undefined, t, 'Reach'); }
  async pick(errMm = 0) {
    const a = Math.random() * 6.2832, e = errMm / 1000, plan = this.sim.planPick({ noise: [e * Math.cos(a), e * Math.sin(a)] });
    if (!plan) throw new Error('The cube is out of reach. Reset it first.');
    this.sim.maxLift = 0; this.sim.run(plan); await this.done(); return { placed: this.sim.success, highest_lift_cm: +(this.sim.maxLift * 100).toFixed(1), camera_error_mm: errMm };
  }
  state() { const s = this.sim, { p } = s.site(), c = s.cubePos, f = (v) => +v.toFixed(3); return { robot: 'so101', joints_deg: Object.fromEntries(['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'].map((n, i) => [n, Math.round(s.joints[i] * 57.2958)])), fingertips_m: { x: f(p[0]), y: f(p[1]), z: f(p[2]) }, cube_m: { x: f(c[0]), y: f(c[1]), z: f(c[2]) }, cube_on_target: s.success, doing: s.phase }; }
  async evaluate({ episodes = 20, camera_error_mm = 0 } = {}, onProgress) {
    const s = new ArmSim(this.sim.mj, this.sim.model); let k = 0;
    try {
      for (let n = 0; n < episodes; n++) {
        s.reset({ cubes: randomScene(s.goal) }); const a = Math.random() * 6.2832, e = camera_error_mm / 1000, plan = s.planPick({ noise: [e * Math.cos(a), e * Math.sin(a)] });
        if (plan) { s.run(plan); let i = 0; while (s.busy) { s.tick(); if (++i % 60 === 0) await breathe(); } for (i = 0; i < 15; i++) s.tick(); if (s.success) k++; }
        onProgress?.(n + 1, episodes, k); await breathe();
      }
    } finally { s.data.delete(); s.scratch.delete(); }
    return report(k, episodes, { measured: 'cube resting on the target', camera_error_mm });
  }
}
