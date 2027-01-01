// Opens a robot file the learner drops in: a URDF or MuJoCo XML with its STL meshes. Files stay in the browser.
import * as THREE from '../vendor/three/three.module.js'; import { STLLoader } from '/vendor/three/STLLoader.js'; import { parseURDF, parseMJCF, fkTree, jointsOf } from './kin.js';
export async function filesFrom(dt) {
  const out = [], walk = (e) => new Promise((ok) => { if (e.isFile) e.file((f) => { out.push(f); ok(); }, ok); else { const r = e.createReader(), next = () => r.readEntries(async (es) => { if (!es.length) return ok(); for (const x of es) await walk(x); next(); }, ok); next(); } });
  const es = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean); if (es.length) for (const e of es) await walk(e); else out.push(...dt.files); return out;
}
const base = (p) => p.replace(/\\/g, '/').split('/').at(-1).toLowerCase();
export async function openRobot(files) {
  const xmls = files.filter((f) => /\.(urdf|xml|mjcf)$/i.test(f.name)); if (!xmls.length) throw new Error('Drop a .urdf or MuJoCo .xml file, together with its mesh files.');
  let model, name, text; for (const f of xmls.sort((a, b) => /\.urdf$/i.test(b.name) - /\.urdf$/i.test(a.name) || b.size - a.size)) { text = await f.text(); try { model = /<robot[\s>]/.test(text) ? parseURDF(text) : parseMJCF(text); } catch { model = null; } if (model?.nodes.length) { name = f.name; break; } }
  if (!model?.nodes?.length) throw new Error('No robot was found in that file.');
  const stl = new Map(files.filter((f) => /\.stl$/i.test(f.name)).map((f) => [base(f.name), f])), loader = new STLLoader(), geo = new Map(), missing = new Set();
  const root = new THREE.Group(); root.rotation.x = -Math.PI / 2; const place = new THREE.Group(); root.add(place); const groups = [];
  for (const n of model.nodes) {
    const g = new THREE.Group(); groups.push(g); place.add(g);
    for (const v of n.visuals) { const k = base(v.file); if (!stl.has(k)) { missing.add(k); continue; } if (!geo.has(k)) geo.set(k, loader.parse(await stl.get(k).arrayBuffer())); const c = v.rgba || [0.75, 0.77, 0.8, 1], m = new THREE.Mesh(geo.get(k), new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace), roughness: 0.5, clearcoat: 0.25 })); m.position.set(...v.pos); m.quaternion.set(v.quat[1], v.quat[2], v.quat[3], v.quat[0]); m.castShadow = m.receiveShadow = true; g.add(m); }
  }
  const joints = jointsOf(model).map((j) => ({ ...j, lower: Number.isFinite(j.lower) && j.lower < j.upper ? j.lower : -Math.PI, upper: Number.isFinite(j.upper) && j.lower < j.upper ? j.upper : Math.PI })), q = Object.fromEntries(joints.map((j) => [j.name, Math.min(j.upper, Math.max(j.lower, 0))]));
  const view = { root, place, name, joints, q, missing: [...missing], world: { advance() {} }, bodies: groups, pose() { fkTree(model, q).forEach((F, i) => { groups[i].position.set(...F.p); groups[i].quaternion.set(F.q[1], F.q[2], F.q[3], F.q[0]); }); }, update() {}, highlight() {} };
  view.pose(); if (!geo.size) { view.skeleton = true; model.nodes.forEach((n, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.008), new THREE.MeshStandardMaterial({ color: 0x2f6fed })); groups[i].add(s); if (n.parent >= 0) { const v = new THREE.Vector3(...n.pos), L = v.length(); if (L > 1e-4) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, L), new THREE.MeshStandardMaterial({ color: 0x9aa3ad })); c.position.copy(v).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().normalize()); c.castShadow = true; groups[n.parent].add(c); } } }); }
  root.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3()); place.position.set(-c.x, c.z, -box.min.y); view.size = Math.max(size.x, size.y, size.z) || 0.5; view.height = size.y; return view;
}
