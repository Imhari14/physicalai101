// Lighter meshes: the same look for much less work on small graphics chips.
import * as THREE from '../vendor/three/three.module.js';

/** A rough copy of a shape: corners closer together than `cell` become one. Good enough to cast a shadow. */
export function roughCopy(geo, cell) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, map = new Map(), sum = [], of = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`; let j = map.get(k); if (j === undefined) { j = sum.length; map.set(k, j); sum.push([0, 0, 0, 0]); } const s = sum[j]; s[0] += x; s[1] += y; s[2] += z; s[3]++; of[i] = j; }
  const idx = [], seen = new Set(); for (let i = 0; i < n; i += 3) { const a = of[ix ? ix.getX(i) : i], b = of[ix ? ix.getX(i + 1) : i + 1], c = of[ix ? ix.getX(i + 2) : i + 2]; if (a === b || b === c || a === c) continue; const k = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(k)) continue; seen.add(k); idx.push(a, b, c); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(sum.flatMap((s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]])), 3)); g.setIndex(idx); return g;
}

const rough = new WeakMap(), unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
/** Let a detailed part cast its shadow through a rough copy of itself. */
export function castLight(o) {
  o.receiveShadow = true; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3; if (n < 1500) { o.castShadow = true; return o; }
  if (!rough.has(g)) { g.computeBoundingSphere(); const c = Math.min(0.003, Math.max(0.0008, g.boundingSphere.radius / 22)), r = roughCopy(g, c); rough.set(g, r.index.count ? r : g); g.addEventListener('dispose', () => { rough.get(g)?.dispose(); rough.delete(g); }); }
  const s = new THREE.Mesh(rough.get(g), unseen); s.castShadow = true; s.raycast = () => {}; s.userData.ui = true; o.castShadow = false; o.add(s); return o;
}
