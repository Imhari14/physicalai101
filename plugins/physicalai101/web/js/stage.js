// One 3D stage shared by every page. It draws the makers' own robot parts where MuJoCo says they are.
import * as THREE from '../vendor/three/three.module.js';
import { OrbitControls } from '/vendor/three/OrbitControls.js';
import { RoomEnvironment } from '/vendor/three/RoomEnvironment.js';
import { castLight } from './lean.js'; import { lookOf } from './look.js';
import { GOAL, GOAL_R, CUBE, COLORS } from './sim.js';
export const CUBE_HEX = { red: 0xe5484d, blue: 0x2f6fed, green: 0x2f9e63 };
const FLOOR = 0xe9edf1, SUN = new THREE.Vector3(0.7, 1.5, 0.9);

export class RobotView {
  constructor(world, { offset = [0, 0, 0], yaw = 0, hideCube = false } = {}) {
    this.world = world; const { model: m, mj } = world.sim, mats = new Map();
    this.root = new THREE.Group(); this.root.rotation.x = -Math.PI / 2; this.place = new THREE.Group(); this.place.position.set(...offset); this.place.rotation.z = yaw; this.root.add(this.place);
    this.bodies = []; for (let b = 0; b < m.nbody; b++) { const g = new THREE.Group(); this.bodies.push(g); this.place.add(g); }
    for (const [dir, prefix] of world.kind === 'lab' ? [['so101', 'arm_'], ['microduck', 'duck_']] : [[world.kind, '']]) for (const { b, p, q, c, shape } of lookOf(dir)) {
      const key = c.map((x) => x.toFixed(2)).join();
      if (!mats.has(key)) { const dark = (c[0] + c[1] + c[2]) / 3 < 0.25; mats.set(key, new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), roughness: dark ? 0.42 : 0.5, metalness: 0, clearcoat: dark ? 0.2 : 0.35, clearcoatRoughness: 0.45, transparent: c[3] < 0.99, opacity: c[3] })); }
      const o = castLight(new THREE.Mesh(shape, mats.get(key))); o.position.fromArray(p); o.quaternion.set(q[1], q[2], q[3], q[0]); this.bodies[mj.mj_name2id(m, 1, prefix + b)].add(o);
    }
    if (world.kind === 'so101') {
      if (!hideCube) this.cubes = COLORS.map((c, i) => { const o = new THREE.Mesh(new THREE.BoxGeometry(CUBE * 2, CUBE * 2, CUBE * 2), new THREE.MeshPhysicalMaterial({ color: CUBE_HEX[c], roughness: 0.4, clearcoat: 0.4 })); o.castShadow = true; o.receiveShadow = true; o.userData.cube = i; this.bodies[world.sim.bodies[i]].add(o); return o; });
      this.goal = new THREE.Mesh(new THREE.RingGeometry(GOAL_R - 0.004, GOAL_R, 64), new THREE.MeshBasicMaterial({ color: 0x16181d, transparent: true, opacity: 0.55 })); this.goal.position.set(GOAL[0], GOAL[1], 0.0008); this.goal.visible = !hideCube; this.goal.userData.ui = true; this.place.add(this.goal);
    }
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.009, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0x2f6fed, roughness: 0.3, transparent: true, opacity: 0.85 })); this.marker.userData.ui = true; this.marker.visible = false; this.place.add(this.marker);
    this.mj = mj; this.a = new THREE.Quaternion(); this.b = new THREE.Quaternion(); this.update();
  }
  update() {
    const { prev, now, alpha: t } = this.world, { a, b } = this;
    for (let i = 1; i < this.bodies.length; i++) {
      const g = this.bodies[i], p = i * 3, q = i * 4;
      g.position.set(prev.p[p] + (now.p[p] - prev.p[p]) * t, prev.p[p + 1] + (now.p[p + 1] - prev.p[p + 1]) * t, prev.p[p + 2] + (now.p[p + 2] - prev.p[p + 2]) * t);
      a.set(prev.q[q + 1], prev.q[q + 2], prev.q[q + 3], prev.q[q]); b.set(now.q[q + 1], now.q[q + 2], now.q[q + 3], now.q[q]); g.quaternion.slerpQuaternions(a, b, t);
    }
    this.spread(); if (this.alive) for (const a of this.alive) if (a.set && a.k !== a.to) { a.k += Math.sign(a.to - a.k) * Math.min(Math.abs(a.to - a.k), 0.028); this.tint(a); }
    if (this.glow) { const k = Math.max(0, 1 - (performance.now() - this.glow.t0) / 4500); for (const m of this.glow.mats) m.emissiveIntensity = k * (0.55 + 0.25 * Math.sin(performance.now() / 160)); if (!k) this.clearGlow(); }
  }
  /** Colour comes in as the learner gets to know a part: 0 is plain clay, 1 is the real robot. */
  setAlive(body, k, now = false) {
    this.alive ??= this.bodies.map(() => ({ k: 1, to: 1, set: null })); const a = this.alive[body]; if (!a.set) { a.set = new Map(); for (const o of this.bodies[body].children) if (o.isMesh && o.userData.cube === undefined) { if (!a.set.has(o.material)) a.set.set(o.material, { m: o.material.clone(), c: o.material.color.clone() }); o.material = a.set.get(o.material).m; } }
    a.to = k; if (now) { a.k = k; this.tint(a); }
  }
  tint(a) { const clay = new THREE.Color(0xc9ced6); for (const { m, c } of a.set.values()) m.color.copy(clay).lerp(c, a.k); }
  /** Pull the robot apart along its own chain; motors slide out along their axles. */
  explode(k) { this.apart = k; }
  spread() {
    const k = this.apart || 0, m = this.world.sim.model; if (!k && !this.wasApart) return; this.wasApart = k > 0; const add = new THREE.Vector3(), step = new THREE.Vector3();
    if (!this.motors) { this.motors = []; for (let b = 1; b < this.bodies.length; b++) for (const o of this.bodies[b].children) if (o.isMesh && o.userData.cube === undefined) { const h = o.material.color; if ((h.r + h.g + h.b) / 3 < 0.12) this.motors.push([o, o.position.clone(), b]); } }
    const at = this.bodies.map((g) => g.position.clone()); let prev = null; for (const j of ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper']) { const b = m.jnt_bodyid[this.world.sim.id('joint', j)], from = prev === null ? new THREE.Vector3(at[b].x, at[b].y, 0) : at[prev]; step.copy(at[b]).sub(from); if (j === 'gripper') step.set(0, 0.6, -0.4); step.normalize(); add.addScaledVector(step, 0.055 * k); this.bodies[b].position.copy(at[b]).add(add); prev = b; }
    for (const [o, p, b] of this.motors) { const j = m.body_jntadr[b], ax = j >= 0 ? [m.jnt_axis[j * 3], m.jnt_axis[j * 3 + 1], m.jnt_axis[j * 3 + 2]] : [0, 0, 1]; o.position.set(p.x + ax[0] * 0.035 * k, p.y + ax[1] * 0.035 * k, p.z + ax[2] * 0.035 * k); }
  }
  highlight(joint) {
    this.clearGlow(); const j = this.world.sim.id('joint', joint); if (j < 0) return false;
    const g = this.bodies[this.world.sim.model.jnt_bodyid[j]], mats = [], swap = [];
    for (const o of g.children) if (o.isMesh) { const old = o.material, n = old.clone(); n.emissive.set(0x2f6fed); swap.push([o, old]); mats.push(n); o.material = n; }
    this.glow = { mats, swap, t0: performance.now() }; return true;
  }
  clearGlow() { if (!this.glow) return; this.glow.swap.forEach(([o, m]) => (o.material = m)); this.glow.mats.forEach((m) => m.dispose()); this.glow = null; }
}
export class Stage {
  constructor() {
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1;
    this.el = r.domElement; this.el.className = 'stage-canvas'; this.el.tabIndex = -1;
    const s = (this.scene = new THREE.Scene()); s.background = new THREE.Color(FLOOR); s.fog = new THREE.Fog(FLOOR, 2.2, 5.5);
    s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.55;
    const key = (this.key = new THREE.DirectionalLight(0xffffff, 2.2)); key.position.set(0.7, 1.5, 0.9); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.002; Object.assign(key.shadow.camera, { left: -0.9, right: 0.9, top: 0.9, bottom: -0.9, near: 0.1, far: 4 }); s.add(key, key.target);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: FLOOR, toneMapped: false })); fl.rotation.x = -Math.PI / 2; fl.position.y = -0.0006; s.add(fl);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 })); sh.rotation.x = -Math.PI / 2; sh.receiveShadow = true; s.add(sh); this.floor = sh; this.flat = [fl, sh]; this.eye = null; this.back = null;
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.02, 20); this.controls = new OrbitControls(this.camera, this.el); Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, maxPolarAngle: Math.PI / 2 - 0.03, minDistance: 0.2, maxDistance: 2.6, enablePan: false });
    // Get the graphics chip ready for the robots' plastic while their files are still on the way.
    const early = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.35 })); early.visible = false; early.receiveShadow = early.castShadow = true; early.userData.ui = true; s.add(early); r.compileAsync(s, this.camera).catch(() => {});
    this.controls.addEventListener('start', () => { this.fly = null; this.userMoved = true; });
    this.views = []; this.last = performance.now(); this.onFrame = null; this.shift = 0; this.cover = 0; this.follow = null;
    for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'click', 'input']) addEventListener(e, () => (this.awake = performance.now() + 600), { passive: true, capture: true }); this.awake = 0; this.drawn = 0; this.seen = null; this.lazy = false; this.pace = []; this.level = 0;
    this.ro = new ResizeObserver(() => this.resize()); this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
  }
  mount(host) { this.ro.disconnect(); this.host = host; host.prepend(this.el); this.ro.observe(host); this.resize(); }
  unmount() { this.ro.disconnect(); this.el.remove(); this.host = null; }
  resize() { if (!this.host) return; const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; if (this.eye) { this.eye.aspect = w / h; this.eye.updateProjectionMatrix(); } this.offset(w, h); this.draw(); }
  offset(w, h) { const lift = Math.min(0.6, this.cover / h) / 2, sx = w > 900 ? this.shift : 0; this.camera.zoom = 1 - lift * 1.1; if (sx || lift) this.camera.setViewOffset(w, h, -w * sx, h * lift, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix(); }
  /** Glide the middle of the picture sideways, so the robot stands in the part the guide and the camera views leave free. */
  centre(v) { this.shiftTo = v; }
  /** Keep the robot in the part of the picture that the controls (px tall) do not cover. */
  setCover(px) { if (Math.abs(px - this.cover) > 1) { this.cover = px; this.resize(); } }
  show(views) { for (const v of this.views) this.scene.remove(v.root); this.views = views; for (const v of views) { this.scene.add(v.root); v.update(); } this.follow = null; }
  look({ from, at, time = 1.1, shift, orbit = true }) {
    if (shift !== undefined) this.shift = this.shiftTo = shift; this.controls.enabled = orbit; this.el.style.touchAction = orbit ? 'none' : 'auto'; this.resize(); this.userMoved = false;
    if (!time || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.camera.position.set(...from); this.controls.target.set(...at); this.fly = null; return; }
    this.fly = { t: 0, time, p0: this.camera.position.clone(), a0: this.controls.target.clone(), p1: new THREE.Vector3(...from), a1: new THREE.Vector3(...at) };
  }
  floorPoint(ev) { const r = this.el.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.camera); const h = ray.intersectObject(this.floor)[0]; return h ? [h.point.x, -h.point.z] : null; }
  ray(ev) { const r = this.el.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), this.cam); return ray; }
  /** What is under the pointer: a cube, a robot part or the floor. */
  pick(ev) {
    const ray = this.ray(ev), hit = ray.intersectObjects(this.views.map((v) => v.root), true).find((h) => h.object.isMesh && !h.object.userData.ui && h.object.visible); if (!hit || (hit.point.y < 0.002 && hit.object.geometry.type !== 'BoxGeometry')) return null;
    const view = this.views.find((v) => { let o = hit.object; while (o) { if (o === v.root) return true; o = o.parent; } return false; }); return { view, body: view.bodies.indexOf(hit.object.parent), cube: hit.object.userData.cube, point: hit.point };
  }
  /** Robot coordinates (x forward, y left, z up) to page pixels. */
  screen(p) { const v = new THREE.Vector3(p[0], p[2], -p[1]).project(this.cam), r = this.el.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height, v.z < 1]; }
  /** The camera in use: the visitor's own, or one that sits on a robot. */
  get cam() { return this.eye || this.camera; }
  setEye(cam) { this.eye = cam; if (cam) { cam.aspect = this.camera.aspect; cam.updateProjectionMatrix(); } }
  lens(fov) { this.camera.fov = fov; this.resize(); }
  draw() { this.renderer.render(this.scene, this.cam); }
  loop(t) {
    requestAnimationFrame(this.loop); this.seen = performance.now(); if (!document.hidden) this.step(t); else if (!this.jobs) this.last = t;
  }
  /** An AI started (1) or finished (-1) something. Browsers stop drawing a page that other windows cover, and then the robot would stand still
   * while the AI waits. So as long as it works, a small clock in a worker, which browsers do not slow down, keeps the robot moving. */
  job(n) {
    this.jobs = Math.max(0, (this.jobs || 0) + n);
    if (!this.clock) { const url = URL.createObjectURL(new Blob(['let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),33)}'], { type: 'text/javascript' })); this.clock = new Worker(url); URL.revokeObjectURL(url); this.clock.onmessage = () => { if (this.jobs && performance.now() - this.seen > 250) this.step(performance.now(), true); }; }
    this.clock.postMessage(this.jobs > 0);
  }
  step(t, covered = false) {
    const dt = Math.max(0, Math.min(0.1, (t - this.last) / 1000)); this.last = t; if (!this.host || this.hold) return;
    for (const v of this.views) { v.world.advance(dt); v.update(); }
    if (Math.abs((this.shiftTo ?? this.shift) - this.shift) > 0.0003) { this.shift += (this.shiftTo - this.shift) * (1 - Math.exp(-dt * 7)); this.offset(this.host.clientWidth, this.host.clientHeight); }
    if (this.fly) { const f = this.fly; f.t += dt / f.time; const u = Math.min(1, f.t), k = 1 - Math.pow(1 - u, 4); this.camera.position.lerpVectors(f.p0, f.p1, k); this.controls.target.lerpVectors(f.a0, f.a1, k); if (u >= 1) this.fly = null; }
    if (this.follow && !this.fly) { const g = this.follow.bodies[1], w = g.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(w.x - this.controls.target.x, 0, w.z - this.controls.target.z).multiplyScalar(1 - Math.exp(-dt * 4)); this.controls.target.add(d); this.camera.position.add(d); }
    this.key.target.position.copy(this.controls.target).setY(0); this.key.position.copy(this.key.target.position).add(this.back?.sunAt || SUN); this.back?.step(dt); this.flair?.step(dt);
    this.controls.update(); this.onFrame?.(dt); if (covered) return; const now = performance.now(), gap = (now - this.drawn) / 1000; if (gap < 0.0125) return; // 60 pictures a second are enough, also on a 144 Hz screen
    if (!this.lazy) {
      this.renderer.shadowMap.autoUpdate = true;
      if (this.level) { if (this.moved() || this.fly) { this.stillAt = now; this.sharpen(false); } else if (now - (this.stillAt || 0) > 350) { if (this.sharp && now - this.drawn < 180) return; this.sharpen(true); this.drawn = now; this.draw(); this.pace.length = 0; return; } }
      this.drawn = now; this.draw(); this.keepUp(gap); return;
    }
    const moved = this.moved(), busy = moved || this.back?.finish || this.flair?.busy || this.fly || now < this.awake; if (!busy && now - this.drawn < 180) { this.pace.length = 0; return; }
    this.renderer.shadowMap.autoUpdate = false; if (moved > 1 || this.back?.finish || now - (this.shaded || 0) > 180) { this.renderer.shadowMap.needsUpdate = true; this.shaded = now; } this.drawn = now; this.draw(); if (busy) this.keepUp(gap); else this.pace.length = 0;
  }
  /** Has anything changed enough to see? 1 is only the camera, 2 is a robot, an object or the light. */
  moved() {
    const now = [], cam = this.cam; cam.updateWorldMatrix(true, false); for (const e of cam.matrixWorld.elements) now.push(e * 4); now.push(cam.fov, cam.zoom, this.shift * 4); const own = now.length; now.push(this.key.position.x, this.key.position.y, this.key.position.z);
    for (const v of this.views) for (const b of v.bodies) now.push(b.position.x, b.position.y, b.position.z, b.quaternion.x * 0.1, b.quaternion.y * 0.1, b.quaternion.z * 0.1, b.quaternion.w * 0.1);
    const old = this.seen; if (!old || old.length !== now.length) { this.seen = now; return 2; } let what = 0; for (let i = 0; i < now.length; i++) if (Math.abs(now[i] - old[i]) > 0.0002) { what = i < own ? 1 : 2; if (what === 2) break; } if (what) this.seen = now; return what;
  }
  /** Fewer pixels while things move on a slow computer, all of them as soon as they stop. */
  sharpen(on) { if (this.sharp === on) return; this.sharp = on; this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2) * (on ? 1 : [1, 0.9, 0.8, 0.75][this.level])); this.resize(); }
  /** On a computer that cannot keep up, draw fewer pixels and drop the frosted glass, so that moving stays smooth. */
  keepUp(dt) {
    if (dt > 1 || performance.now() < (this.settle || 0)) return; this.pace.push(dt); if (this.pace.length < 24 || this.level >= 3) { if (this.pace.length > 24) this.pace.shift(); return; } const mid = this.pace.slice().sort((a, b) => a - b)[12]; this.pace.length = 0; if (mid < 0.03) { this.slow = 0; return; } this.slow = (this.slow || 0) + 1; if (this.slow < 2) return; this.slow = 0;
    this.level++; document.documentElement.classList.add('light'); this.key.shadow.mapSize.set(1024, 1024); this.key.shadow.map?.dispose(); this.key.shadow.map = null; this.renderer.shadowMap.needsUpdate = true; this.sharp = null; this.sharpen(false);
  }
}
