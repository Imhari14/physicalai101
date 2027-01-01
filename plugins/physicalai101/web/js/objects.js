// Opens NVIDIA SimReady objects (OpenUSD) directly from Hugging Face and turns them into what the simulator needs:
// a coloured surface to look at, and simple solid shapes for the physics. No 3D engine is needed here, so tests can run it too.
import { USDCParser } from '../vendor/three/usd/USDCParser.js';
export const SOURCE = 'https://huggingface.co/datasets/nvidia/simready-assets/resolve/main/';
export const okName = (n) => /^[A-Za-z0-9_-]{3,90}$/.test(n);
const KIND = /^(food_produce|food_prepared|food_processed|grocery_bakery|grocery|food|dishware|utensil|kitchenware|cleaning|primitives|toys?|misc|stationery|consumable|decor|electricalSystem|power|equipment|serviceTool|container|prop)_/;
/** "food_produce_strawberry_a01" is a strawberry. */
export const label = (n) => { const s = n.replace(KIND, '').replace(/^(produce|toy|bakery|prop)_/, '').replace(/_[a-z]?\d+$/i, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().trim() || n; return s[0].toUpperCase() + s.slice(1); };
/** Things you can put other things in. Their physics shape must keep the hollow. */
export const HOLLOW = /(^|_)(bowl|basket|tray|cup|mug|pan|pot|saucer|bin|crate|teacup|plate)(_|$)/i;

// ---------- reading ----------
const mul = (A, B) => { const o = new Array(16).fill(0); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) o[r * 4 + c] += A[r * 4 + k] * B[k * 4 + c]; return o; }; // row vectors, as USD does
const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const nums = (s) => (typeof s === 'string' ? s.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) || [] : [...s].flat(9)).map(Number);
function matrix(ops) { // translate, then turn, then scale: the order these files use
  let M = ID; const { translate: t, rotateXYZ: r, scale: s, orient: q, transform: m } = ops; if (m?.length === 16) return m;
  if (s) M = [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1];
  if (r) { const [a, b, c] = r.map((x) => x * Math.PI / 180), [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; M = mul(mul(mul(M, [1, 0, 0, 0, 0, ca, sa, 0, 0, -sa, ca, 0, 0, 0, 0, 1]), [cb, 0, -sb, 0, 0, 1, 0, 0, sb, 0, cb, 0, 0, 0, 0, 1]), [cc, sc, 0, 0, -sc, cc, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  if (q) { const [w, x, y, z] = q; M = mul(M, [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1]); }
  if (t) M = mul(M, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1]); return M;
}
/** Walks a text USD file. Only the few things needed here are kept: the tree, positions, links to other files, weights, colours. */
export function readUsda(text) {
  const prims = {}, stack = ['']; let next = null, paren = 0;
  for (const line of text.split('\n')) {
    const d = !paren && line.match(/^\s*(?:def|over|class)\s+(?:\w+\s+)?"([^"]+)"/); if (d) { next = stack.at(-1) + '/' + d[1]; prims[next] = { ops: {}, refs: [], tex: null }; }
    const cur = next ? prims[next] : prims[stack.at(-1)];
    if (cur) {
      for (const m of line.matchAll(/@([^@]*)@(?:<([^>]+)>)?/g)) { if (/references|payload/.test(line) || m[2]) cur.refs.push(m[2] || ''); if (/diffuse_texture|inputs:file/.test(line) && !cur.tex) cur.tex = m[1]; }
      const a = !paren && line.match(/^\s*(?:custom\s+)?(?:uniform\s+)?[\w[\]]+\s+([\w:]+)\s*=\s*(.+)$/);
      if (a) { const k = a[1]; if (k.startsWith('xformOp:')) cur.ops[k.slice(8).split(':')[0]] = nums(a[2]); else if (k === 'physics:mass' || k === 'pxr:usd:physics_mass') cur.mass ??= +a[2]; else if (k === 'inputs:diffuse_tint' || k === 'inputs:diffuseColor' || k === 'inputs:diffuse_color_constant') cur[k.slice(7)] = nums(a[2]).slice(0, 3); }
      const b = line.match(/rel material:binding = <([^>]+)>/); if (b) cur.bind = b[1].split('/').at(-1);
    }
    for (const c of line.replace(/"(?:[^"\\]|\\.)*"/g, '').replace(/@[^@]*@/g, '')) { if (c === '(') paren++; else if (c === ')') paren--; else if (!paren && c === '{') { stack.push(next ?? stack.at(-1)); next = null; } else if (!paren && c === '}') stack.pop(); }
  }
  return prims;
}
const head = (t, k, d) => { const m = t.match(new RegExp(`${k}\\s*=\\s*"?([\\w.]+)`)); return m ? m[1] : d; };

/** get(path, 'text' | 'buffer') fetches one file of the object's folder. */
export async function importObject(name, get) {
  if (!okName(name)) throw new Error('That is not an object name.');
  const P = `${name}/simready_usd/payloads/`, [base, inst, mats, geo] = await Promise.all([get(P + 'base.usda', 'text'), get(P + 'instances.usda', 'text'), get(P + 'materials.usda', 'text').catch(() => ''), get(P + 'geometries.usd', 'buffer')]);
  if (new TextDecoder().decode(geo.slice(0, 8)) !== 'PXR-USDC') throw new Error('This object uses a file type this site cannot open yet.');
  const G = new USDCParser().parseData(geo).specsByPath, B = readUsda(base), I = readUsda(inst), M = readUsda(mats), unit = +head(base, 'metersPerUnit', 1), yUp = head(base, 'upAxis', 'Z') === 'Y';
  const val = (p, k) => G[`${p}.${k}`]?.fields?.default, look = {};
  for (const [p, m] of Object.entries(M)) { const n = p.split('/')[2]; if (!n) continue; const L = (look[n] ??= {}); if (m.tex && !/_(nor|orm|normal|rou|rough|metal)\w*\.\w+$/i.test(m.tex)) L.tex ??= m.tex.split('/').at(-1); if (m.diffuse_tint) L.tint = m.diffuse_tint; const c = m.diffuseColor || m.diffuse_color_constant; if (c?.length === 3) L.color = c; }
  const inCrate = (p) => { let T = ID; for (const s = p.split('/'); s.length > 1; s.pop()) { const q = s.join('/'), ops = {}; for (const o of ['translate', 'rotateXYZ', 'scale', 'orient', 'transform']) { const v = val(q, 'xformOp:' + o); if (v) ops[o] = nums(v); } T = mul(T, matrix(ops)); } return T; };
  const meshes = [], add = (gpath, T, ipath) => { for (const [p, s] of Object.entries(G)) if (s.fields?.typeName === 'Mesh' && (p === gpath || p.startsWith(gpath + '/'))) meshes.push([p, mul(inCrate(p), T), Object.entries(I).find(([k, v]) => k.startsWith(ipath + '/') && v.bind)?.[1].bind]); };
  let mass = 0; const weighed = new Set();
  for (const [p, o] of Object.entries(B)) for (const r of o.refs) { if (!r.startsWith('/Instances/')) continue;
    let T = ID; for (const s = p.split('/'); s.length > 1; s.pop()) { const q = s.join('/'); if (B[q]) T = mul(T, matrix(B[q].ops)); if (B[q]?.mass && !weighed.has(q)) { weighed.add(q); mass += B[q].mass; } }
    const g = I[r]?.refs.find((x) => x.startsWith('/Geometries')) || r.replace('/Instances', '/Geometries'); add(g, T, r); }
  if (!meshes.length) throw new Error('This object is built in a way this site cannot open yet.');
  const parts = new Map(), all = []; let tris = 0;
  for (const [p, T0, bind] of meshes) {
    const T = yUp ? mul(T0, [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1]) : T0, V = val(p, 'points'), C = val(p, 'faceVertexCounts'), X = val(p, 'faceVertexIndices'); if (!V?.length || !X?.length) continue;
    const W = new Float32Array(V.length); for (let i = 0; i < V.length; i += 3) for (let c = 0; c < 3; c++) W[i + c] = (V[i] * T[c] + V[i + 1] * T[4 + c] + V[i + 2] * T[8 + c] + T[12 + c]) * unit;
    const uvN = ['primvars:st', 'primvars:UVMap', 'primvars:st0'].find((k) => val(p, k)?.length), U = uvN && val(p, uvN), UI = uvN && val(p, uvN + ':indices'), perCorner = U && G[`${p}.${uvN}`].fields.interpolation !== 'vertex';
    const face = new Array(C.length).fill(bind); for (const [q, s] of Object.entries(G)) if (s.fields?.typeName === 'GeomSubset' && q.startsWith(p + '/')) { const n = I[Object.keys(I).find((k) => k.endsWith('/' + q.split('/').at(-1)) && I[k].bind)]?.bind || q.split('/').at(-1); for (const f of val(q, 'indices') || []) face[f] = n; }
    // Smooth shading, except across sharp edges.
    const fn = [], sum = new Float32Array(V.length); let o = 0; for (let f = 0; f < C.length; f++) { const n = [0, 0, 0]; for (let k = 1; k < C[f] - 1; k++) { const a = X[o] * 3, b = X[o + k] * 3, c = X[o + k + 1] * 3, u = [0, 1, 2].map((j) => W[b + j] - W[a + j]), v = [0, 1, 2].map((j) => W[c + j] - W[a + j]); n[0] += u[1] * v[2] - u[2] * v[1]; n[1] += u[2] * v[0] - u[0] * v[2]; n[2] += u[0] * v[1] - u[1] * v[0]; } fn.push(n); for (let k = 0; k < C[f]; k++) for (let j = 0; j < 3; j++) sum[X[o + k] * 3 + j] += n[j]; o += C[f]; }
    o = 0; for (let f = 0; f < C.length; f++) {
      const key = face[f] || 'plain'; let P = parts.get(key); if (!P) parts.set(key, (P = { mat: key, pos: [], nor: [], uv: [], index: [], seen: new Map() })); const n = fn[f], L = Math.hypot(...n) || 1, ids = [];
      for (let k = 0; k < C[f]; k++) { const v = X[o + k], i = perCorner ? (UI ? UI[o + k] : o + k) : UI ? UI[v] : v, s = [sum[v * 3], sum[v * 3 + 1], sum[v * 3 + 2]], sl = Math.hypot(...s) || 1, soft = (s[0] * n[0] + s[1] * n[1] + s[2] * n[2]) / (sl * L) > 0.72, N = soft ? s.map((x) => x / sl) : n.map((x) => x / L), id = `${v}|${U ? i : 0}|${soft ? 's' : N.map((x) => Math.round(x * 20)).join()}`; let at = P.seen.get(id); if (at === undefined) { at = P.pos.length / 3; P.seen.set(id, at); P.pos.push(W[v * 3], W[v * 3 + 1], W[v * 3 + 2]); P.nor.push(...N); P.uv.push(U ? U[i * 2] : 0, U ? U[i * 2 + 1] : 0); } ids.push(at); }
      for (let k = 1; k < C[f] - 1; k++) { P.index.push(ids[0], ids[k], ids[k + 1]); tris++; } o += C[f];
    }
    all.push(W);
  }
  if (!tris) throw new Error('This object has no surface to show.'); if (tris > 250000) throw new Error('This object is too detailed for a browser.');
  // Put the middle of the object at zero, so it turns and falls about its centre.
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const W of all) for (let i = 0; i < W.length; i++) { lo[i % 3] = Math.min(lo[i % 3], W[i]); hi[i % 3] = Math.max(hi[i % 3], W[i]); } const mid = lo.map((x, i) => (x + hi[i]) / 2), size = hi.map((x, i) => x - lo[i]);
  if (!size.every(Number.isFinite) || Math.max(...size) > 3) throw new Error('This object is bigger than the room.');
  const out = [...parts.values()].map(({ mat, pos, nor, uv, index }) => { for (let i = 0; i < pos.length; i++) pos[i] -= mid[i % 3]; const L = look[mat] || {}; return { pos: Float32Array.from(pos), nor: Float32Array.from(nor), uv: Float32Array.from(uv), index: Uint32Array.from(index), tex: L.tex || null, tint: L.tex ? L.tint || [1, 1, 1] : L.color || L.tint || [0.7, 0.7, 0.7] }; });
  const vol = size[0] * size[1] * size[2]; if (!(mass > 0.0005)) mass = Math.min(2, Math.max(0.005, vol * 300));
  return { name, label: label(name), size, mass, parts: out, hulls: shapes(out, size, HOLLOW.test(name)), hollow: HOLLOW.test(name) };
}

// ---------- the solid shapes the physics uses ----------
const DIRS = (n) => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * 2.39996323; return [r * Math.cos(a), r * Math.sin(a), z]; });
/** The outermost points in many directions: enough to wrap the shape tightly. */
function wrap(P, n) { const keep = new Map(); for (const d of DIRS(n)) { let b = -1e9, at = 0; for (let i = 0; i < P.length; i += 3) { const v = P[i] * d[0] + P[i + 1] * d[1] + P[i + 2] * d[2]; if (v > b) { b = v; at = i; } } keep.set(at, 1); } return [...keep.keys()].flatMap((i) => [P[i], P[i + 1], P[i + 2]]); }
const flat = (h) => { for (const a of [0, 1, 2]) { let lo = 1e9, hi = -1e9; for (let i = a; i < h.length; i += 3) { lo = Math.min(lo, h[i]); hi = Math.max(hi, h[i]); } if (hi - lo < 0.0015) return true; } return h.length < 15; };
export function shapes(parts, size, hollow) {
  const pts = parts.flatMap((p) => [p.pos]), n = pts.reduce((a, p) => a + p.length, 0), P = new Float32Array(n); let o = 0; for (const p of pts) { P.set(p, o); o += p.length; }
  if (hollow) { // a floor and twelve pieces of wall, so the middle stays empty
    const R = Math.min(size[0], size[1]) / 2, z0 = -size[2] / 2, N = 12, wall = Array.from({ length: N }, () => []), floor = [], th = Math.max(0.003, size[2] * 0.08);
    // the inside bottom: the lowest upward-facing surface near the middle
    let inner = 1e9; for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) if (p.nor[i + 2] > 0.6 && Math.hypot(p.pos[i], p.pos[i + 1]) < R * 0.4) inner = Math.min(inner, p.pos[i + 2]); if (inner > size[2] * 0.3) inner = z0 + th;
    if (inner < size[2] * 0.25) {
      for (let i = 0; i < P.length; i += 3) { const r = Math.hypot(P[i], P[i + 1]), k = Math.floor((Math.atan2(P[i + 1], P[i]) / 6.28319 + 1) * N) % N; if (r > R * 1.15) { continue; } if (P[i + 2] <= inner + 0.0015) floor.push(P[i], P[i + 1], P[i + 2]); if (P[i + 2] >= inner - 0.0015) { for (const [w, a] of [[k, null], [(k + N - 1) % N, k], [(k + 1) % N, (k + 1) % N]]) { if (a === null) wall[w].push(P[i], P[i + 1], P[i + 2]); else { const e = a * 6.28319 / N, da = Math.abs(Math.atan2(Math.sin(Math.atan2(P[i + 1], P[i]) - e), Math.cos(Math.atan2(P[i + 1], P[i]) - e))); if (da < 0.06) wall[w].push(P[i], P[i + 1], P[i + 2]); } } } }
      // cut each wall piece into rings so a curved side stays open
      const out = []; if (floor.length > 12) out.push(wrap(floor, 60)); const rings = 3, H = size[2] / 2 - inner; for (const w of wall) for (let r = 0; r < rings; r++) { const a = inner + H * r / rings - 0.0015, b = inner + H * (r + 1) / rings + 0.0015, q = []; for (let i = 0; i < w.length; i += 3) if (w[i + 2] >= a && w[i + 2] <= b && Math.hypot(w[i], w[i + 1]) > R * 0.12) q.push(w[i], w[i + 1], w[i + 2]); if (q.length > 12) { const h = wrap(q, 26); if (!flat(h)) out.push(h); } }
      if (out.length > 8) return out.map((h) => Float32Array.from(h));
    }
  }
  return [Float32Array.from(wrap(P, 180))];
}
// ---------- small files for the objects that ship with the studio ----------
export function pack(o, textures) { // textures: [Uint8Array webp | null] per part
  const bufs = [], ref = (a) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at = bufs.reduce((t, x) => t + x.length, 0); bufs.push(b); const pad = (4 - (b.length % 4)) % 4; if (pad) bufs.push(new Uint8Array(pad)); return [at, a.length]; };
  const S = Math.max(...o.size) / 2 / 32767, H = { ...o, S, parts: o.parts.map((p, i) => { const um = p.uv.reduce((m, v) => Math.max(m, Math.abs(v)), 1) / 32767; return { pos: ref(Int16Array.from(p.pos, (v) => Math.round(v / S))), nor: ref(Int8Array.from(p.nor, (v) => Math.round(v * 127))), uv: ref(Int16Array.from(p.uv, (v) => Math.round(v / um))), um, index: ref(p.pos.length / 3 < 65536 ? Uint16Array.from(p.index) : p.index), wide: p.pos.length / 3 >= 65536, tint: p.tint, img: textures[i] ? ref(textures[i]) : null }; }), hulls: o.hulls.map((x) => [...x].map((v) => +v.toFixed(5))) };
  let j = new TextEncoder().encode(JSON.stringify(H)); const pad = (4 - (j.length % 4)) % 4; j = Uint8Array.from([...j, ...new Array(pad).fill(32)]); const out = new Uint8Array(4 + j.length + bufs.reduce((t, x) => t + x.length, 0)); new DataView(out.buffer).setUint32(0, j.length, true); out.set(j, 4); let at = 4 + j.length; for (const b of bufs) { out.set(b, at); at += b.length; } return out;
}
export function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = 4 + n, get = (T, [o, l]) => new T(buf, at + o, l);
  return { ...H, hulls: H.hulls.map((x) => Float32Array.from(x)), parts: H.parts.map((p) => ({ pos: Float32Array.from(get(Int16Array, p.pos), (v) => v * H.S), nor: Float32Array.from(get(Int8Array, p.nor), (v) => v / 127), uv: Float32Array.from(get(Int16Array, p.uv), (v) => v * p.um), index: get(p.wide ? Uint32Array : Uint16Array, p.index), tint: p.tint, img: p.img ? get(Uint8Array, p.img) : null })) };
}
