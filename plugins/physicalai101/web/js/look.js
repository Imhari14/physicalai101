// How each robot is drawn. The shapes were made lighter ahead of time (see tools/build-robots.mjs), so nothing has to be worked out on a visit.
import * as THREE from '../vendor/three/three.module.js';
const looks = {}, waiting = {};
export const lookOf = (dir) => looks[dir];
export const loadLook = (dir) => (waiting[dir] ??= open(dir).then((l) => (looks[dir] = l)).catch((e) => { delete waiting[dir]; throw e; }));
async function open(dir) {
  const r = await fetch(`/robots/${dir}/look.pack`); if (!r.ok) throw new Error(`The ${dir} shapes did not load (${r.status})`);
  const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = new DataView(b.buffer).getUint32(0, true), { parts, list } = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), base = 4 + n;
  const shapes = list.map(({ nv, nt, lo, by, v, n: nn, i }) => {
    const V = b.subarray(base + v), N = new Int8Array(b.buffer, base + nn, nv * 3), D = b.subarray(base + i), P = new Float32Array(nv * 3), Q = new Float32Array(nv * 3), k3 = nt * 3, ix = new (nv < 65536 ? Uint16Array : Uint32Array)(k3); let last = 0;
    for (let k = 0; k < nv; k++) for (let c = 0; c < 3; c++) { P[k * 3 + c] = lo[c] + by[c] * (V[c * 2 * nv + k] | (V[(c * 2 + 1) * nv + k] << 8)); Q[k * 3 + c] = N[c * nv + k] / 127; }
    for (let k = 0; k < k3; k++) { const z = (D[k] | (D[k3 + k] << 8) | (D[2 * k3 + k] << 16) | (D[3 * k3 + k] << 24)) >>> 0; last += (z >>> 1) ^ -(z & 1); ix[k] = last; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
  });
  return parts.map((p) => ({ ...p, shape: shapes[p.g] }));
}
