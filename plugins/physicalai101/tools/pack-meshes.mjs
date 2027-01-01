// Packs a robot's STL files into one small file. Shapes stay exactly the same: shared corners are stored once, then gzipped.
// Run: node tools/pack-meshes.mjs   (only needed when the robot files change)
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { meshFiles } from '../web/js/sim.js';
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web', 'robots');
/** Pack named STL files into one small file that web/js/unpack.js opens. */
export function packMeshes(files) {
  const list = [], parts = []; let at = 0; const add = (b) => { const o = at; parts.push(b); at += b.length; const pad = -at & 3; if (pad) { parts.push(Buffer.alloc(pad)); at += pad; } return o; };
  for (const [f, b] of Object.entries(files)) {
    const n = b.readUInt32LE(80); if (b.length !== 84 + n * 50) throw new Error(f + ' is not a binary STL');
    const ids = new Map(), v = [], ix = new Uint32Array(n * 3);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = 84 + t * 50 + 12 + k * 12, key = b.toString('latin1', o, o + 12); let i = ids.get(key); if (i === undefined) { i = ids.size; ids.set(key, i); v.push(b.subarray(o, o + 12)); } ix[t * 3 + k] = i; }
    // Numbers that change little are stored as differences and byte by byte, which gzip likes.
    const nv = v.length, V = Buffer.concat(v), planes = Buffer.alloc(nv * 12); for (let i = 0; i < nv; i++) for (let c = 0; c < 12; c++) planes[c * nv + i] = V[i * 12 + c];
    const d = Buffer.alloc(ix.length * 4); let last = 0; for (let i = 0; i < ix.length; i++) { const x = ix[i] - last; last = ix[i]; const z = ((x << 1) ^ (x >> 31)) >>> 0; for (let c = 0; c < 4; c++) d[c * ix.length + i] = (z >>> (c * 8)) & 255; }
    list.push({ f, nv, nt: n, v: add(planes), i: add(d) });
  }
  const head = Buffer.from(JSON.stringify(list)), len = Buffer.alloc(4); len.writeUInt32LE(head.length); return zlib.gzipSync(Buffer.concat([len, head, ...parts]), { level: 9 });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const [dir, xml] of [['so101', 'so101_new_calib.xml'], ['microduck', 'robot_walk.xml']]) {
  const files = {}; let raw = 0; for (const f of meshFiles(fs.readFileSync(path.join(WEB, dir, xml), 'utf8'))) { files[f] = fs.readFileSync(path.join(WEB, dir, 'assets', f)); raw += files[f].length; }
  const out = packMeshes(files); fs.writeFileSync(path.join(WEB, dir, 'meshes.pack'), out); console.log(dir, (raw / 1e6).toFixed(1), 'MB ->', (out.length / 1e6).toFixed(1), 'MB');
}
