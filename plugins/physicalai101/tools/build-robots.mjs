// Makes the two light files the page loads for each robot, from the makers' full-detail shapes in meshes.pack:
//   touch.pack  the outer outline of each part that can touch things. MuJoCo only ever used this outline, so contact stays the same.
//   look.pack   the parts as drawn, without detail finer than DETAIL, with their colours and places.
// Run after changing a robot file:  npm i --no-save meshoptimizer && node tools/build-robots.mjs
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier as S } from 'meshoptimizer'; import { loadMj, WEB } from '../test/helpers.mjs';
import { compile, meshFiles, ARM_SCENE, DUCK_SCENE } from '../web/js/sim.js'; import { unpackMeshes } from '../web/js/unpack.js'; import { packMeshes } from './pack-meshes.mjs';
const DETAIL = 0.00008, CREASE = 0.8; // metres; corners sharper than about 37 degrees stay sharp
await S.ready; const mj = await loadMj();
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength), planes = (b, w) => { const n = b.length / w, o = Buffer.alloc(b.length); for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) o[c * n + i] = b[i * w + c]; return o; };
const name = (m, adr) => { let s = '', i = adr; while (m.names[i]) s += String.fromCharCode(m.names[i++]); return s; };
const turn = (q, v) => { const [w, x, y, z] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]]; };

/** The outline MuJoCo worked out for a part, put back in the coordinates of the maker's file. */
function outline(m, id) {
  const g = m.mesh_graph, a = m.mesh_graphadr[id], nv = g[a], nf = g[a + 1], ids = a + 2 + nv, faces = ids + nv + nv + 3 * nf, v0 = m.mesh_vertadr[id], p = m.mesh_pos.slice(id * 3, id * 3 + 3), q = m.mesh_quat.slice(id * 4, id * 4 + 4), at = new Map(), stl = Buffer.alloc(84 + nf * 50);
  for (let i = 0; i < nv; i++) { const k = g[ids + i], v = m.mesh_vert.slice((v0 + k) * 3, (v0 + k) * 3 + 3); at.set(k, turn(q, v).map((x, c) => x + p[c])); }
  stl.writeUInt32LE(nf, 80); for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) at.get(g[faces + f * 3 + k]).forEach((x, c) => stl.writeFloatLE(x, 84 + f * 50 + 12 + k * 12 + c * 4)); return stl;
}
/** A part as drawn: fewer triangles, smooth where the real part is smooth and sharp where it is sharp. */
function shape(m, id) {
  const V = m.mesh_vert.slice(m.mesh_vertadr[id] * 3, (m.mesh_vertadr[id] + m.mesh_vertnum[id]) * 3), F = Uint32Array.from(m.mesh_face.slice(m.mesh_faceadr[id] * 3, (m.mesh_faceadr[id] + m.mesh_facenum[id]) * 3));
  const [T] = S.simplify(F, V, 3, 0, DETAIL, ['ErrorAbsolute', 'Prune']), nt = T.length / 3, N = [], around = new Map(), P = (i) => [V[i * 3], V[i * 3 + 1], V[i * 3 + 2]], sub = (a, b) => a.map((x, c) => x - b[c]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const wide = []; for (let t = 0; t < nt; t++) { const c = [0, 1, 2].map((k) => P(T[t * 3 + k])), e = sub(c[1], c[0]), f = sub(c[2], c[0]); N.push(unit([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]])); for (let k = 0; k < 3; k++) { wide.push(Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(c[(k + 1) % 3], c[k])), unit(sub(c[(k + 2) % 3], c[k]))))))); const i = T[t * 3 + k]; if (!around.has(i)) around.set(i, []); around.get(i).push([t, k]); } }
  const seen = new Map(), pos = [], nor = [], ix = new Uint32Array(nt * 3);
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const i = T[t * 3 + k], n = [0, 0, 0]; for (const [o, j] of around.get(i)) if (dot(N[o], N[t]) > CREASE) N[o].forEach((x, c) => { n[c] += x * wide[o * 3 + j]; }); const r = unit(n).map((x) => Math.round(x * 127)), key = `${i},${r}`; let j = seen.get(key); if (j === undefined) { j = seen.size; seen.set(key, j); pos.push(...P(i)); nor.push(...r); } ix[t * 3 + k] = j; }
  const lo = [0, 1, 2].map((c) => Infinity), hi = lo.map((x) => -x); pos.forEach((x, i) => { lo[i % 3] = Math.min(lo[i % 3], x); hi[i % 3] = Math.max(hi[i % 3], x); }); const by = lo.map((x, c) => (hi[c] - x) / 65535 || 1e-9);
  return { nv: seen.size, nt, was: F.length / 3, lo, by, pos: Uint16Array.from(pos, (x, i) => Math.round((x - lo[i % 3]) / by[i % 3])), nor: Int8Array.from(nor), ix };
}
for (const [dir, file, scene] of [['so101', 'so101_new_calib.xml', ARM_SCENE], ['microduck', 'robot_walk.xml', DUCK_SCENE]]) {
  const base = path.join(WEB, 'robots', dir), raw = fs.readFileSync(path.join(base, file), 'utf8'), full = await unpackMeshes(fs.readFileSync(path.join(base, 'meshes.pack'))), files = { [file]: raw }; for (const f of meshFiles(raw)) files['assets/' + f] = full[f];
  const m = compile(mj, dir, files, scene), touch = {}, parts = [], list = [], blobs = [], of = new Map(); let at = 0, was = 0, now = 0; const add = (b) => { const o = at; blobs.push(b); at += b.length; return o; };
  for (let g = 0; g < m.ngeom; g++) {
    if (m.geom_type[g] !== 7) continue; const id = m.geom_dataid[g];
    if (m.geom_group[g] !== 2) { touch[name(m, m.name_meshadr[id]) + '.stl'] ??= outline(m, id); continue; }
    if (!of.has(id)) { const s = shape(m, id); of.set(id, list.length); const d = new Uint32Array(s.ix.length); let last = 0; s.ix.forEach((x, i) => { const z = x - last; last = x; d[i] = (z << 1) ^ (z >> 31); }); list.push({ nv: s.nv, nt: s.nt, lo: s.lo, by: s.by, v: add(planes(bytes(s.pos), 6)), n: add(planes(bytes(s.nor), 3)), i: add(planes(bytes(d), 4)) }); was += s.was; now += s.nt; }
    const mi = m.geom_matid[g], c = mi >= 0 ? m.mat_rgba.slice(mi * 4, mi * 4 + 4) : m.geom_rgba.slice(g * 4, g * 4 + 4); parts.push({ b: name(m, m.name_bodyadr[m.geom_bodyid[g]]), g: of.get(id), p: [...m.geom_pos.slice(g * 3, g * 3 + 3)], q: [...m.geom_quat.slice(g * 4, g * 4 + 4)], c: [...c] });
  }
  const head = Buffer.from(JSON.stringify({ parts, list })), len = Buffer.alloc(4); len.writeUInt32LE(head.length); const look = zlib.gzipSync(Buffer.concat([len, head, ...blobs]), { level: 9 }), tp = packMeshes(touch);
  fs.writeFileSync(path.join(base, 'look.pack'), look); fs.writeFileSync(path.join(base, 'touch.pack'), tp); console.log(dir, `drawn: ${was} -> ${now} triangles, ${(look.length / 1e6).toFixed(2)} MB; touch: ${Object.keys(touch).length} outlines, ${(tp.length / 1e3).toFixed(0)} kB`); m.delete();
}
