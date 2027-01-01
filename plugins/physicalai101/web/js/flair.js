// Small effects that carry information: the path of the hand, and a burst where a job worked.
import * as THREE from '../vendor/three/three.module.js';
const N = 140, M = 34, m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export class Flair {
  constructor(scene) {
    this.scene = scene; this.path = []; this.bits = []; this.rings = [];
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0026, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.95, toneMapped: false }), N); this.conf = new THREE.InstancedMesh(new THREE.BoxGeometry(0.006, 0.0015, 0.004), new THREE.MeshBasicMaterial({ toneMapped: false }), M);
    const c = [0xfdc010, 0x2f6fed, 0x2f9e63, 0xe5484d, 0xffffff].map((x) => new THREE.Color(x)); for (let i = 0; i < M; i++) this.conf.setColorAt(i, c[i % c.length]); for (const o of [this.dots, this.conf]) { o.count = 0; o.frustumCulled = false; o.raycast = () => {}; scene.add(o); }
  }
  /** Robot coordinates in, one dot every few millimetres. */
  hand([x, y, z]) { const l = this.path.at(-1); if (l && Math.hypot(l.x - x, l.y - z, l.z + y) < 0.007) return; this.path.push({ x, y: z, z: -y, age: 0 }); if (this.path.length > N) this.path.shift(); }
  burst([x, y, z]) {
    if (still()) return; this.bits = Array.from({ length: M }, () => { const a = Math.random() * 6.283, r = 0.1 + Math.random() * 0.22; return { p: new THREE.Vector3(x, z, -y), v: new THREE.Vector3(Math.cos(a) * r, 0.55 + Math.random() * 0.55, Math.sin(a) * r), q: new THREE.Quaternion().random(), w: new THREE.Vector3().randomDirection().multiplyScalar(9), t: 0 }; });
    const g = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 64), new THREE.MeshBasicMaterial({ color: 0x3ddc84, transparent: true, toneMapped: false, depthWrite: false })); g.rotation.x = -Math.PI / 2; g.position.set(x, 0.002, -y); g.raycast = () => {}; this.scene.add(g); this.rings.push({ g, t: 0 });
  }
  step(dt) {
    this.path = this.path.filter((p) => (p.age += dt) < 2.4); this.path.forEach((p, i) => this.dots.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z), q0, s.setScalar(Math.max(0.01, 1 - (p.age / 2.4) ** 2))))); this.dots.count = this.path.length; this.dots.instanceMatrix.needsUpdate = true;
    this.bits = this.bits.filter((b) => (b.t += dt) < 1.5); const dq = new THREE.Quaternion(); this.bits.forEach((b, i) => { b.v.y -= 2.4 * dt; b.v.multiplyScalar(1 - 1.1 * dt); b.p.addScaledVector(b.v, dt); if (b.p.y < 0.002) { b.p.y = 0.002; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } dq.set(b.w.x * dt / 2, b.w.y * dt / 2, b.w.z * dt / 2, 1).normalize(); b.q.premultiply(dq); this.conf.setMatrixAt(i, m4.compose(b.p, b.q, s.setScalar(Math.max(0.01, Math.min(1, (1.5 - b.t) * 3))))); }); this.conf.count = this.bits.length; this.conf.instanceMatrix.needsUpdate = true;
    this.rings = this.rings.filter((r) => { r.t += dt / 0.9; if (r.t >= 1) { r.g.removeFromParent(); r.g.geometry.dispose(); r.g.material.dispose(); return false; } r.g.scale.setScalar(0.02 + 0.2 * (1 - (1 - r.t) ** 3)); r.g.material.opacity = 1 - r.t; return true; });
  }
  get busy() { return this.path.length + this.bits.length + this.rings.length > 0; }
  clear() { this.path = []; this.bits = []; this.rings.forEach((r) => r.g.removeFromParent()); this.rings = []; this.dots.count = this.conf.count = 0; }
}
