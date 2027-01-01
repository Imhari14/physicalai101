// MuJoCo simulation core. Runs the same in the browser and in Node (tests).
// Robots are the makers' own MJCF files; only the surrounding scene is written here.
export const PHYS_DT = 0.005, CTRL_DECIM = 4; // 200 Hz physics, 50 Hz control, as in microduck_rl

export const DUCK_JOINTS = ['left_hip_yaw', 'left_hip_roll', 'left_hip_pitch', 'left_knee', 'left_ankle', 'neck_pitch', 'head_pitch', 'head_yaw', 'head_roll', 'right_hip_yaw', 'right_hip_roll', 'right_hip_pitch', 'right_knee', 'right_ankle'];
export const DUCK_HOME = [0, -0.0873, -0.4579, -0.0049, 0.4530, 0.3491, 0.3491, 0, 0, 0, 0.0873, 0.4579, 0.0049, -0.4530];
export const ARM_JOINTS = ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'];

// mujoco enum values used by mj_name2id
export const OBJ = { body: 1, joint: 3, geom: 5, site: 6, actuator: 19, sensor: 20, key: 25 };

export const meshFiles = (xml) => [...new Set([...xml.matchAll(/<mesh\b[^>]*\bfile="([^"]+)"/g)].map((m) => m[1]))];

/** Leave out the parts of a robot file that are only for show. The page draws those itself (look.js), and MuJoCo starts far sooner without them. */
export function light(xml) {
  xml = xml.replace(/<geom\b[^>]*\bclass="visual"[^>]*\/>/g, ''); const used = new Set([...xml.matchAll(/<geom\b[^>]*\bmesh="([^"]+)"/g)].map((m) => m[1]));
  return xml.replace(/<mesh\b[^>]*\bfile="([^"]+)"[^>]*\/>/g, (all, f) => (used.has(f.replace(/^.*\//, '').replace(/\.[^.]+$/, '')) ? all : ''));
}

/** Put a robot's MJCF and meshes into MuJoCo's in-memory filesystem and compile `scene` next to it. */
export function compile(mj, dir, files, scene) {
  const mk = (p) => { try { mj.FS.mkdir(p); } catch { /* exists */ } };
  mk('/' + dir); mk(`/${dir}/assets`);
  for (const [name, data] of Object.entries(files)) mj.FS.writeFile(`/${dir}/${name}`, data);
  mj.FS.writeFile(`/${dir}/scene.xml`, scene);
  return mj.MjModel.from_xml_path(`/${dir}/scene.xml`);
}

export class Sim {
  /** Two robots can share one world: give both the same `data`, and each its own name `prefix`. */
  constructor(mj, model, { data = null, prefix = '' } = {}) {
    this.mj = mj; this.model = model; this.shared = !!data; this.data = data || new mj.MjData(model); this.prefix = prefix;
    this.time = 0; this.steps = 0;
    if (!data) mj.mj_forward(model, this.data);
  }
  id(kind, name) { return this.mj.mj_name2id(this.model, OBJ[kind], this.prefix + name); }
  qadr(joint) { return this.model.jnt_qposadr[this.id('joint', joint)]; }
  vadr(joint) { return this.model.jnt_dofadr[this.id('joint', joint)]; }
  step() { this.mj.mj_step(this.model, this.data); this.steps++; }
  forward() { this.mj.mj_forward(this.model, this.data); }
  dispose() { if (this.shared) return; this.data.delete(); this.model.delete(); }
}

// ---------- Microduck ----------
export const DUCK_SCENE = `<mujoco model="duck-scene">
  <include file="robot_walk.xml"/>
  <option timestep="${PHYS_DT}"/>
  <worldbody><geom name="floor" type="plane" size="0 0 0.05" friction="1 0.005 0.0001" contype="5" conaffinity="5"/></worldbody>
</mujoco>`;

/** The published walking model lets only the feet touch the floor, so a fallen duck would sink. Add massless boxes that touch
 * nothing but the floor, sized from the robot's own meshes. The feet, and so the walking, are left alone. */
export function patchDuckXml(xml) {
  const box = (body, pos, size) => { xml = xml.replace(new RegExp(`(<body name="${body}"[^>]*>)`), `$1\n<geom name="fall_${body}" type="box" pos="${pos}" size="${size}" contype="4" conaffinity="0" group="3" mass="0" friction="0.6 0.005 0.0001"/>`); };
  for (const [body, pos, size] of FALL_BOXES) box(body, pos, size);
  return xml;
}
const FALL_BOXES = [['trunk_base', '-0.005 0 -0.0005', '0.038 0.03 0.04'], ['bottom_head_shell', '0 -0.0124 -0.0209', '0.043 0.027 0.058'], ['jaw', '-0.0254 -0.0057 -0.0401', '0.032 0.013 0.043'],
  ['leg_left', '0.0208 0 -0.0102', '0.027 0.009 0.015'], ['leg_right', '0.0208 0 -0.0102', '0.027 0.009 0.015'], ['upper_leg_left', '0.0183 -0.0101 0.0161', '0.027 0.021 0.014'], ['upper_leg_right', '0.0183 0.0101 0.0161', '0.027 0.021 0.014']];

const rotInv = (q, v) => { const [w, x, y, z] = q; const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] - w * t[0] + (y * t[2] - z * t[1]), v[1] - w * t[1] + (z * t[0] - x * t[2]), v[2] - w * t[2] + (x * t[1] - y * t[0])]; };

export class DuckSim extends Sim {
  constructor(mj, model, o) {
    super(mj, model, o);
    this.q = DUCK_JOINTS.map((j) => this.qadr(j)); this.v = DUCK_JOINTS.map((j) => this.vadr(j));
    this.a = DUCK_JOINTS.map((j) => this.id('actuator', j)); this.mouth = this.id('actuator', 'mouth');
    this.trunk = this.id('body', 'trunk_base'); this.q0 = model.jnt_qposadr[model.body_jntadr[this.trunk]]; this.v0 = model.jnt_dofadr[model.body_jntadr[this.trunk]]; this.boxes = FALL_BOXES.map(([b]) => this.id('geom', 'fall_' + b)).filter((g) => g >= 0);
    this.gyro = model.sensor_adr[this.id('sensor', 'imu_ang_vel')];
    this.command = new Float32Array(13); // twist(3), head pose(4), body pose(6)
    this.last = new Float32Array(14);
    this.policyOn = true;
    if (!this.shared) this.reset();
  }
  reset(at) { this.mj.mj_resetData(this.model, this.data); this.stand(at); }
  /** Standing still at a place, without touching anything else in the world. */
  stand({ x = 0, y = 0, yaw = 0 } = {}) {
    const d = this.data;
    d.qpos.set([x, y, 0.125, Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)], this.q0); d.qvel.fill(0, this.v0, this.v0 + 6); this.v.forEach((v) => (d.qvel[v] = 0));
    DUCK_HOME.forEach((h, i) => { d.qpos[this.q[i]] = h; d.ctrl[this.a[i]] = h; });
    d.ctrl[this.mouth] = 0; this.last.fill(0); this.steps = 0;
    this.forward();
  }
  gravity() { const b = this.trunk * 4; return rotInv(this.data.xquat.slice(b, b + 4), [0, 0, -1]); }
  observe() {
    const d = this.data, o = new Float32Array(61);
    for (let i = 0; i < 3; i++) o[i] = d.sensordata[this.gyro + i];
    o.set(this.gravity(), 3);
    for (let i = 0; i < 14; i++) { o[6 + i] = d.qpos[this.q[i]] - DUCK_HOME[i]; o[20 + i] = d.qvel[this.v[i]]; o[34 + i] = this.last[i]; }
    o.set(this.command, 48);
    return o;
  }
  act(action) { for (let i = 0; i < 14; i++) { this.last[i] = action[i]; this.data.ctrl[this.a[i]] = DUCK_HOME[i] + action[i]; } }
  /** One 50 Hz control tick. `policy(obs) -> Promise<Float32Array(14)>` */
  async tick(policy) {
    if (policy && this.policyOn) this.act(await policy(this.observe()));
    for (let i = 0; i < CTRL_DECIM; i++) this.step();
  }
  push(vx, vy) { this.data.qvel[this.v0] += vx; this.data.qvel[this.v0 + 1] += vy; }
  /** Fallen means tipped over, or anything other than a foot is on the floor (kneeling counts). */
  get fallen() {
    if (this.gravity()[2] > -0.5) return true; const { geom_xpos: p, geom_xmat: r } = this.data, z = this.model.geom_size;
    return this.boxes.some((g) => p[g * 3 + 2] - Math.abs(r[g * 9 + 6]) * z[g * 3] - Math.abs(r[g * 9 + 7]) * z[g * 3 + 1] - Math.abs(r[g * 9 + 8]) * z[g * 3 + 2] < 0.001);
  }
  get pose() { const p = this.data.qpos.slice(this.q0, this.q0 + 7), [w, x, y, z] = p.slice(3); return { x: p[0], y: p[1], z: p[2], yaw: Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) }; }
}

// ---------- SO-101 ----------
// The official jaw meshes collide as convex hulls, which fills the gap between the fingers. So at load time
// (the file on disk stays as published) those two hulls are swapped for thin pads on the real inner faces.
export function patchArmXml(xml) {
  const off = (x, mesh) => x.replace(new RegExp(`<geom type="mesh" class="collision"([^>]*mesh="${mesh}"[^>]*)/>`), '');
  xml = off(off(xml, 'wrist_roll_follower_so101_v1'), 'moving_jaw_so101_v1');
  const pad = 'group="3" friction="1.6 0.02 0.0005" condim="4" solref="0.004 1" solimp="0.95 0.99 0.001" mass="0" rgba="0.9 0.4 0.1 1"';
  xml = xml.replace(/(<site group="3" name="gripperframe"[^>]*\/>)/, `$1
    <site group="3" name="tcp" pos="0.0105 0 -0.092"/>
    <site group="3" name="wristcam" pos="0 0.055 -0.02"/>
    <geom name="pad_fixed" type="box" pos="-0.0125 0 -0.078" euler="0 0.07 0" size="0.004 0.007 0.023" ${pad}/>
    <geom name="palm" type="box" pos="-0.004 0 -0.022" size="0.024 0.02 0.018" group="3" mass="0"/>`);
  return xml.replace(/(<body name="moving_jaw_so101_v1"[^>]*>)/, `$1
    <geom name="pad_moving" type="box" pos="-0.0055 -0.0566 0.0188" euler="0 0 0.08" size="0.004 0.022 0.007" ${pad}/>`);
}
export const CUBE = 0.012, GOAL = [0.2, -0.13], GOAL_R = 0.045;
export const ARM_SCENE = `<mujoco model="arm-scene">
  <include file="so101_new_calib.xml"/>
  <option timestep="${PHYS_DT / 2}" cone="elliptic" impratio="10"/>
  <worldbody>
    <geom name="floor" type="plane" size="0 0 0.05" friction="1 0.01 0.001"/>
    ${['red', 'blue', 'green'].map((c, i) => `<body name="${c}" pos="0.24 ${0.08 - i * 0.07} ${CUBE}"><freejoint name="${c}_free"/>
      <geom name="${c}" type="box" size="${CUBE} ${CUBE} ${CUBE}" mass="0.02" friction="1.4 0.02 0.0005" condim="4" solref="0.004 1"/></body>`).join('')}
  </worldbody>
</mujoco>`;
export const COLORS = ['red', 'blue', 'green'];
export const ARM_REST = [0, -1.6, 1.55, 0.9, 0, 0.1], ARM_READY = [0, -0.6, 0.6, 1.3, 0, 0.6];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export class ArmSim extends Sim {
  constructor(mj, model, o) {
    super(mj, model, o);
    this.q = ARM_JOINTS.map((j) => this.qadr(j)); this.a = ARM_JOINTS.map((j) => this.id('actuator', j)); this.vGrip = this.vadr('gripper');
    this.range = ARM_JOINTS.map((j) => { const i = this.id('joint', j) * 2; return [model.jnt_range[i], model.jnt_range[i + 1]]; });
    this.tcp = this.id('site', 'tcp'); this.bodies = this.shared ? [] : COLORS.map((c) => this.id('body', c)); this.cubeQs = this.shared ? [] : COLORS.map((c) => this.qadr(c + '_free')); this.active = 0; this.goal = [...GOAL];
    this.scratch = new mj.MjData(model); this.foot = { x: 0, y: 0, yaw: 0 }; // where its base stands
    this.speed = 1.6; // rad/s cap on how fast targets move
    if (this.shared) { this.target = [...ARM_READY]; this.program = null; this.maxLift = 0; } else this.reset();
  }
  /** cubes: [[x, y, yaw], ...] in the order red, blue, green. */
  reset({ cubes = [[0.24, 0.09, 0], [0.27, 0.015, 0], [0.185, 0.045, 0]], pose = ARM_READY } = {}) {
    this.mj.mj_resetData(this.model, this.data);
    const d = this.data;
    pose.forEach((v, i) => { d.qpos[this.q[i]] = v; d.ctrl[this.a[i]] = v; });
    cubes.forEach((c, i) => this.placeCube(i, c));
    this.target = [...pose]; this.program = null; this.steps = 0; this.maxLift = 0;
    this.forward();
  }
  placeCube(i, [x, y, yaw = 0], z = CUBE) { const q = this.cubeQs[i], v = this.model.jnt_dofadr[this.id('joint', COLORS[i] + '_free')]; this.data.qpos.set([x, y, z, Math.cos(yaw / 2), 0, 0, Math.sin(yaw / 2)], q); this.data.qvel.fill(0, v, v + 6); }
  cubeAt(i) { const k = this.bodies[i] * 3; return [...this.data.xpos.slice(k, k + 3)]; }
  yawOf(i) { const q = this.cubeQs[i], [w, x, y, z] = this.data.qpos.slice(q + 3, q + 7); return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)); }
  get joints() { return this.q.map((a) => this.data.qpos[a]); }
  site(data = this.data) { const i = this.tcp * 3, k = this.tcp * 9; return { p: data.site_xpos.slice(i, i + 3), R: data.site_xmat.slice(k, k + 9) }; }
get cubePos() { return this.cubeAt(this.active); }
  setTarget(i, v) { this.target[i] = clamp(v, ...this.range[i]); }
  /** Joint angles that put the fingertips at `p`, pointing down as far as the arm allows. Returns null if out of reach. */
  ik(p, { yaw = 0, turn = Math.PI / 2, seed = this.target, tol = 0.003, down = 0.05, trace } = {}) { // `trace` collects every guess, so the learner can watch the search
    const { mj, model, scratch: s } = this, q = [...seed], F = this.foot, fx = p[0] - F.x, fy = p[1] - F.y, cf = Math.cos(F.yaw), sf = Math.sin(F.yaw), pan = Math.atan2(-(cf * fy - sf * fx), cf * fx + sf * fy - 0.039); q[4] = 0; // `pan`: which way the point lies, seen from where the arm stands
    const err = () => {
      for (let i = 0; i < 6; i++) s.qpos[this.q[i]] = q[i];
      mj.mj_kinematics(model, s);
      const { p: c, R } = this.site(s); // columns of R are the site axes; fingers point along -z, open along x
      return [p[0] - c[0], p[1] - c[1], p[2] - c[2], down * (0 + R[2]), down * (0 + R[5])];
    };
    let best = null;
    for (const start of [q.slice(), [pan, 0, 0.3, 1.2, 0, seed[5]], [pan, -0.6, 0.9, 1.2, 0, seed[5]]]) {
      for (let i = 0; i < 6; i++) q[i] = start[i];
      let lam = 1e-4, e = err(); const note = trace && !best ? () => trace.push({ q: q.slice(), miss: Math.hypot(e[0], e[1], e[2]) }) : null; note?.();
      for (let it = 0; it < 60; it++) {
        const J = [0, 1, 2, 3].map((j) => { const h = 1e-4; q[j] += h; const f = err(); q[j] -= h; return f.map((x, k) => (e[k] - x) / h); }); // d(-err)/dq
        const A = J.map((a, i) => J.map((b, j) => a.reduce((t, x, k) => t + x * b[k], 0) + (i === j ? lam : 0))), g = J.map((a) => a.reduce((t, x, k) => t + x * e[k], 0));
        const dq = solve(A, g), old = q.slice();
        for (let j = 0; j < 4; j++) q[j] = clamp(q[j] + clamp(dq[j], -0.3, 0.3), ...this.range[j]);
        const f = err(), n = (v) => v.reduce((t, x) => t + x * x, 0);
        if (n(f) < n(e)) { const gain = n(e) - n(f); e = f; note?.(); lam = Math.max(lam / 3, 1e-7); if (gain < 1e-12) break; } else { for (let j = 0; j < 6; j++) q[j] = old[j]; lam *= 6; if (lam > 1) break; }
      }
      const miss = Math.hypot(e[0], e[1], e[2]);
      if (!best || miss < best.miss - 1e-4) best = { q: q.slice(), miss };
      if (miss < tol) break;
    }
    if (best.miss > tol) return null;
    // Turn the fingers to line up with the object, choosing the nearest equivalent turn: a quarter for a cube, a half for anything longer than it is wide.
    const qq = best.q; let r = yaw - F.yaw + qq[0]; r = ((r + turn / 2) % turn + turn) % turn - turn / 2;
    qq[4] = clamp(r, ...this.range[4]); qq.miss = best.miss;
    return qq;
  }
  /** The arm as four points for any set of angles: shoulder, elbow, wrist, fingertips. */
  skeleton(q) { const s = this.scratch; for (let i = 0; i < 6; i++) s.qpos[this.q[i]] = q[i]; this.mj.mj_kinematics(this.model, s); return [...['shoulder_lift', 'elbow_flex', 'wrist_flex'].map((n) => { const k = this.id('joint', n) * 3; return [...s.xanchor.slice(k, k + 3)]; }), this.site(s).p]; }
  /** Queue timed moves: [{ q?:[5 joints], grip?, t, name }] */
  run(program) { this.program = { steps: program, i: 0, t: 0, from: [...this.target] }; }
  get busy() { return !!this.program; }
  get phase() { return this.program ? this.program.steps[this.program.i]?.name : null; }
  /** A scripted expert: it reads the cube's exact position from the simulator (a real robot would need a camera). */
  /** As high as asked, or a little lower where the arm cannot reach that high. */
  high(x, y, z, o, floor = 0.055) { for (; z >= floor; z -= 0.008) { const q = this.ik([x, y, z], o); if (q) return q; } return null; }
  planPick({ from = this.cubePos, to = GOAL, yaw = this.cubeYaw, noise = [0, 0], h = 0 } = {}) {
    const x = from[0] + noise[0], y = from[1] + noise[1], OPEN = 0.8, SHUT = -0.1;
    const above = this.high(x, y, 0.075, { yaw }), at = above && this.ik([x, y, 0.014], { yaw, seed: above });
    const up = at && this.high(x, y, 0.1, { yaw, seed: at }), over = up && this.high(to[0], to[1], Math.min(0.118, 0.09 + h), { seed: up }, 0.05 + h), put = over && this.ik([to[0], to[1], 0.018 + h], { seed: over });
    if (!put) return null;
    const rl = at[4]; for (const w of [above, up]) w[4] = rl;
    return [
      { name: 'Reach above the cube', q: above, grip: OPEN, t: 1.1 }, { name: 'Lower', q: at, grip: OPEN, t: 0.8 }, { name: 'Close the gripper', q: at, grip: SHUT, t: 0.6 },
      { name: 'Lift', q: up, grip: SHUT, t: 0.8 }, { name: 'Carry', q: over, grip: SHUT, t: 1.3 }, ...this.look(over, to, h), { name: 'Lower onto the target', q: put, grip: SHUT, t: 0.7 },
      { name: 'Release', q: put, grip: OPEN, t: 0.5 }, { name: 'Back away', q: over, grip: OPEN, t: 0.7 }, { name: 'Settle', q: over, grip: OPEN, t: 0.3 }];
  }
  /** Put down a cube that is already in the hand. */
  planPut({ to = GOAL, h = 0 } = {}) {
    const over = this.high(to[0], to[1], Math.min(0.118, 0.09 + h), { seed: this.joints }, 0.05 + h), put = over && this.ik([to[0], to[1], 0.018 + h], { seed: over }); if (!put) return null;
    return [{ name: 'Carry', q: over, grip: -0.1, t: 1.3 }, ...this.look(over, to, h), { name: 'Lower onto the target', q: put, grip: -0.1, t: 0.7 }, { name: 'Release', q: put, grip: 0.8, t: 0.5 }, { name: 'Back away', q: over, grip: 0.8, t: 0.7 }, { name: 'Settle', q: over, grip: 0.8, t: 0.3 }];
  }
  /** Stacking needs care: a cube shifts a little in the fingers. So stop above the tower, see where the cube really is, and correct. */
  look(over, to, h) { return h ? [{ name: 'Line up', q: over, grip: -0.1, t: 0.2, aim: { to, h } }] : []; }
  lineUp({ to, h }) {
    const i = this.held; if (i < 0) return null; const c = this.cubeAt(i), p = [2 * to[0] - c[0], 2 * to[1] - c[1]]; if (Math.hypot(p[0] - to[0], p[1] - to[1]) > 0.03) return null;
    const over = this.high(p[0], p[1], Math.min(0.118, 0.09 + h), { seed: this.joints }, 0.05 + h), put = over && this.ik([p[0], p[1], 0.018 + h], { seed: over }); if (!put) return null;
    return [{ name: 'Line up', q: over, grip: -0.1, t: 0.4 }, { name: 'Lower onto the target', q: put, grip: -0.1, t: 0.7 }, { name: 'Release', q: put, grip: 0.8, t: 0.5 }, { name: 'Back away', q: over, grip: 0.8, t: 0.7 }, { name: 'Settle', q: over, grip: 0.8, t: 0.3 }];
  }
  /** Which cube is up in the closed hand, or -1. */
  get held() { const g = this.site().p; return [0, 1, 2].findIndex((i) => { const c = this.cubeAt(i); return c[2] > 0.045 && this.target[5] < 0.3 && Math.hypot(c[0] - g[0], c[1] - g[1], c[2] - g[2]) < 0.035; }); }
  get cubeYaw() { return this.yawOf(this.active); }
  onGoal(i) { const c = this.cubeAt(i); return Math.hypot(c[0] - this.goal[0], c[1] - this.goal[1]) < GOAL_R && c[2] < CUBE + 0.006; }
  get success() { return this.onGoal(this.active); }
  /** One 20 ms control tick. */
  tick() { this.control(); for (let i = 0; i < CTRL_DECIM * 2; i++) this.step(); this.maxLift = Math.max(this.maxLift, this.cubePos[2] - CUBE); }
  /** Work out where the motors should aim now. Moving the world forward is separate. */
  control() {
    const dt = PHYS_DT * CTRL_DECIM, d = this.data;
    if (this.driver) this.driver(dt);
    if (this.program) {
      const pr = this.program, st = pr.steps[pr.i]; pr.t += dt; const u = clamp(pr.t / st.t, 0, 1), k = u * u * (3 - 2 * u);
      const goal = [...(st.q ? st.q.slice(0, 5) : pr.from.slice(0, 5)), st.grip ?? pr.from[5]];
      goal.forEach((g, i) => this.setTarget(i, pr.from[i] + (g - pr.from[i]) * k));
      if (u >= 1) { const fix = st.aim && this.lineUp(st.aim); if (fix) pr.steps = [...pr.steps.slice(0, pr.i + 1), ...fix]; pr.i++; pr.t = 0; pr.from = [...this.target]; if (pr.i >= pr.steps.length) this.program = null; }
    }
    const lim = this.speed * dt * (this.program ? 4 : 1);
    this.a.forEach((a, i) => { d.ctrl[a] += clamp(this.target[i] - d.ctrl[a], -lim, lim); });
  }
  dispose() { this.scratch.delete(); super.dispose(); }
}
function solve(A, b) { // small dense solve with pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; [M[c], M[p]] = [M[p], M[c]]; for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
  return M.map((r, i) => r[n] / r[i]);
}
