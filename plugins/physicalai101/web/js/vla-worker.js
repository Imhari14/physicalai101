import * as ort from '/vendor/ort/ort.wasm.min.mjs';
ort.env.wasm.wasmPaths = '/vendor/ort/'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) >> 1)) : 1;
let s;
onmessage = async ({ data: m }) => {
  try {
    if (m.load) { s = await ort.InferenceSession.create(new Uint8Array(m.load), { graphOptimizationLevel: 'all' }); postMessage({ id: m.id, ok: true }); return; }
    const t = performance.now(), f = Float32Array.from(m.px), r = await s.run({ pixels: new ort.Tensor('float32', f, [f.length]), words: new ort.Tensor('int64', BigInt64Array.from(m.words.map(BigInt)), [1, m.words.length]), joints: new ort.Tensor('float32', Float32Array.from(m.joints), [1, 6]) });
    postMessage({ id: m.id, actions: r.actions.data.slice(), looked: r.looked.data.slice(), ms: performance.now() - t });
  } catch (e) { postMessage({ id: m.id, error: e.message }); }
};
