import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { light, meshFiles } from '../web/js/sim.js';
export const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
export async function loadMj() {
  const { default: load } = await import('../web/vendor/mujoco/mujoco.js');
  return load({ wasmBinary: fs.readFileSync(path.join(WEB, 'vendor/mujoco/mujoco.wasm')) });
}
import { unpackMeshes } from '../web/js/unpack.js';
const packed = {}; for (const d of ['so101', 'microduck']) packed[d] = await unpackMeshes(fs.readFileSync(path.join(WEB, 'robots', d, 'touch.pack')));
export function robotFiles(dir, xmlName) {
  const base = path.join(WEB, 'robots', dir), xml = light(fs.readFileSync(path.join(base, xmlName), 'utf8'));
  const out = { [xmlName]: xml };
  for (const f of meshFiles(xml)) out['assets/' + f] = packed[dir][f];
  return out;
}
export async function loadPolicy(name) {
  const ort = await import('../web/vendor/ort/ort.wasm.min.mjs'); ort.env.wasm.numThreads = 1;
  const s = await ort.InferenceSession.create(new Uint8Array(fs.readFileSync(path.join(WEB, 'policies', name + '.onnx'))));
  return async (obs) => (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', obs, [1, obs.length]) }))[s.outputNames[0]].data;
}
