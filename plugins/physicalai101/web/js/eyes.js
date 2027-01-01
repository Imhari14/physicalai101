// The arm's two cameras: one looking at the table, one on the wrist. This is all the small model ever sees.
// They render a plain copy of the scene, so the picture does not change with the page, the lights or the companion duck.
import * as THREE from '../vendor/three/three.module.js'; import { GOAL_R } from './sim.js';
export const SIZE = 96;
export class Eyes {
  constructor(renderer, view) {
    this.r = renderer; this.view = view; const s = (this.scene = new THREE.Scene()); s.background = new THREE.Color(0xe9edf1);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xb9bec6, 1.6); this.sun = new THREE.DirectionalLight(0xffffff, 1.9); this.sun.position.set(0.7, 1.5, 0.9); s.add(this.hemi, this.sun);
    this.root = new THREE.Group(); this.root.rotation.x = -Math.PI / 2; s.add(this.root); const mats = new Map(), lam = (m) => { if (!mats.has(m.color.getHex())) mats.set(m.color.getHex(), new THREE.MeshLambertMaterial({ color: m.color })); return mats.get(m.color.getHex()); };
    this.bodies = view.bodies.map((b) => { const g = new THREE.Group(); for (const o of b.children) if (o.isMesh) { const c = new THREE.Mesh(o.geometry, lam(o.material)); c.position.copy(o.position); c.quaternion.copy(o.quaternion); g.add(c); } this.root.add(g); return g; });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0xe3e7ec })); floor.position.z = -0.0005; this.root.add(floor);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(GOAL_R - 0.005, GOAL_R, 48), new THREE.MeshBasicMaterial({ color: 0x3a3f49 })); this.ring.position.z = 0.0006; this.root.add(this.ring);
    this.table = new THREE.PerspectiveCamera(42, 1, 0.02, 4); this.table.up.set(0, 0, 1); this.table.position.set(0.55, 0.0, 0.36); this.table.lookAt(0, 0, 0); this.root.add(this.table); this.aim(this.table, [0.55, 0, 0.36], [0.215, 0.005, 0.01]);
    this.wrist = new THREE.PerspectiveCamera(72, 1, 0.005, 2); this.bodies[view.world.sim.model.site_bodyid[view.world.sim.tcp]].add(this.wrist); this.aim(this.wrist, [0.0, 0.062, -0.012], [0.004, 0.004, -0.1]);
    this.rt = new THREE.WebGLRenderTarget(SIZE * 2, SIZE, { samples: 4, colorSpace: THREE.SRGBColorSpace }); this.px = new Uint8Array(SIZE * SIZE * 8);
  }
  aim(cam, from, at) { const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...from), new THREE.Vector3(...at), new THREE.Vector3(0, 0, 1)); cam.position.set(...from); cam.quaternion.setFromRotationMatrix(m); }
  /** Small random changes while recording, so the model does not depend on one exact camera position or light. */
  jitter() { const j = (s) => (Math.random() - 0.5) * 2 * s; this.aim(this.table, [0.55 + j(0.006), j(0.006), 0.36 + j(0.006)], [0.215 + j(0.004), 0.005 + j(0.004), 0.01]); this.hemi.intensity = 1.6 + j(0.35); this.sun.intensity = 1.9 + j(0.5); this.sun.position.set(0.7 + j(0.5), 1.5, 0.9 + j(0.5)); }
  sync() { const sim = this.sim || this.view.world.sim, d = sim.data; for (let i = 1; i < this.bodies.length; i++) { this.bodies[i].position.fromArray(d.xpos, i * 3); const q = i * 4; this.bodies[i].quaternion.set(d.xquat[q + 1], d.xquat[q + 2], d.xquat[q + 3], d.xquat[q]); } this.ring.position.x = sim.goal[0]; this.ring.position.y = sim.goal[1]; }
  /** Returns RGBA bytes, table camera on the left and wrist camera on the right, bottom row first. */
  look() {
    this.sync(); const r = this.r, old = r.getRenderTarget(), auto = r.autoClear, sh = r.shadowMap.enabled; r.setRenderTarget(this.rt); r.shadowMap.autoUpdate = false; r.autoClear = false; this.rt.scissorTest = true;
    for (const [i, cam] of [this.table, this.wrist].entries()) { this.rt.viewport.set(i * SIZE, 0, SIZE, SIZE); this.rt.scissor.set(i * SIZE, 0, SIZE, SIZE); r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, cam); }
    r.readRenderTargetPixels(this.rt, 0, 0, SIZE * 2, SIZE, this.px); r.setRenderTarget(old); r.autoClear = auto; r.shadowMap.autoUpdate = true; r.shadowMap.enabled = sh; return this.px;
  }
}
export function paint(ctx, px, cam) { const im = ctx.createImageData(SIZE, SIZE); for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const a = ((SIZE - 1 - y) * SIZE * 2 + cam * SIZE + x) * 4, b = (y * SIZE + x) * 4; im.data[b] = px[a]; im.data[b + 1] = px[a + 1]; im.data[b + 2] = px[a + 2]; im.data[b + 3] = 255; } ctx.putImageData(im, 0, 0); }
