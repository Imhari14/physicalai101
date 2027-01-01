// Opens the packed robot meshes (see tools/pack-meshes.mjs) and gives MuJoCo the STL files it expects.
export async function unpackMeshes(bytes) {
  const b = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), n = new DataView(b.buffer).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), base = 4 + n, out = {};
  for (const { f, nv, nt, v, i } of list) {
    const V = new Uint8Array(nv * 12), P = b.subarray(base + v, base + v + nv * 12), D = b.subarray(base + i, base + i + nt * 12), N = nt * 3; for (let k = 0; k < nv; k++) for (let c = 0; c < 12; c++) V[k * 12 + c] = P[c * nv + k];
    const s = new Uint8Array(84 + nt * 50); new DataView(s.buffer).setUint32(80, nt, true); let last = 0;
    for (let k = 0; k < N; k++) { const z = (D[k] | (D[N + k] << 8) | (D[2 * N + k] << 16) | (D[3 * N + k] << 24)) >>> 0; last += (z >>> 1) ^ -(z & 1); const o = 84 + ((k / 3) | 0) * 50 + 12 + (k % 3) * 12, a = last * 12; for (let c = 0; c < 12; c++) s[o + c] = V[a + c]; }
    out[f] = s;
  }
  return out;
}
