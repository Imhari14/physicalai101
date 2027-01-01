// Lighter meshes: the same look for much less work on small graphics chips.
import * as THREE from 'three';

/** Triangles that share a corner share its data, so the graphics chip works each corner out once. `ids` says which corner is which. */
export function shareCorners(pos, nor, ids) {
  const n = ids.length, map = new Map(), idx = new Uint32Array(n), P = new Float32Array(n * 3), N = new Float32Array(n * 3), q = (v) => Math.round(v * 60) + 60; let m = 0;
  for (let i = 0; i < n; i++) {
    const a = i * 3, k = ids[i] * 2097152 + q(nor[a]) * 16384 + q(nor[a + 1]) * 128 + q(nor[a + 2]); let j = map.get(k);
    if (j === undefined) { j = m++; map.set(k, j); for (let e = 0; e < 3; e++) { P[j * 3 + e] = pos[a + e]; N[j * 3 + e] = nor[a + e]; } } idx[i] = j;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, m * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, m * 3), 3)); g.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(idx) : idx, 1)); return g;
}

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
