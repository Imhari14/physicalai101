// Turns recorded episodes into a LeRobot v3.0 dataset: the same files and column names lerobot-record makes.
import { parquetWriteBuffer } from '../vendor/record/parquet.mjs';
export const FPS = 30, CAMS = ['front', 'wrist'], WIDTH = 640, HEIGHT = 480;
export const JOINTS = ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'].map((n) => n + '.pos');
/** LeRobot's units for the SO-101: degrees for five joints, and 0 (closed) to 100 (open) for the gripper. */
export const toUnits = (q, range) => q.map((v, i) => (i < 5 ? (v * 180) / Math.PI : (100 * (v - range[5][0])) / (range[5][1] - range[5][0])));

/** Listens to a world and writes down 30 moments every second: where the joints are, what they were told, and where everything is. */
export class Tape {
  constructor(w) { this.w = w; this.range = w.arm.range; this.ticks = 0; this.n = 0; this.state = []; this.action = []; this.pose = []; this.prev = this.look(); }
  look() { const { data, arm } = this.w; return { j: arm.joints, p: Float32Array.from(data.xpos), q: Float32Array.from(data.xquat) }; }
  step() {
    const now = this.look(), was = this.prev, { data, arm } = this.w, told = toUnits(arm.a.slice(0, 6).map((a) => data.ctrl[a]), this.range), T = this.ticks / 50;
    for (let t; (t = this.n / FPS) < T + 0.02 - 1e-9; this.n++) { const k = (t - T) * 50, mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k); this.state.push(toUnits(mix(was.j, now.j), this.range)); this.action.push(told); this.pose.push({ p: mix(was.p, now.p), q: turn(was.q, now.q, k) }); }
    this.ticks++; this.prev = now;
  }
  get seconds() { return this.n / FPS; }
  /** Leave out the waiting before the first move and after the last one. */
  cut() {
    const A = this.action, moved = (a, b) => a.some((v, i) => Math.abs(v - b[i]) > 0.4); let s = 0, e = A.length - 1; while (s < e && !moved(A[s], A[0])) s++; while (e > s && !moved(A[e], A[A.length - 1])) e--; if (s >= e) return null;
    s = Math.max(0, s - 6); e = Math.min(A.length, e + 16); const c = (x) => x.slice(s, e); return { n: e - s, state: c(this.state), action: c(A), pose: c(this.pose) };
  }
}
function turn(a, b, k) { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 4) { const s = a[i] * b[i] + a[i + 1] * b[i + 1] + a[i + 2] * b[i + 2] + a[i + 3] * b[i + 3] < 0 ? -1 : 1; let L = 0; for (let c = 0; c < 4; c++) { o[i + c] = a[i + c] * (1 - k) + s * b[i + c] * k; L += o[i + c] ** 2; } L = Math.sqrt(L) || 1; for (let c = 0; c < 4; c++) o[i + c] /= L; } return o; }

const Q = { q01: 0.01, q10: 0.1, q50: 0.5, q90: 0.9, q99: 0.99 };
/** rows: a list of equally long number lists. */
export function stats(rows) {
  const d = rows[0].length, n = rows.length, out = { min: [], max: [], mean: [], std: [], count: [n], ...Object.fromEntries(Object.keys(Q).map((k) => [k, []])) };
  for (let c = 0; c < d; c++) { const v = Float64Array.from(rows, (r) => r[c]).sort(); let m = 0; for (const x of v) m += x; m /= n; let s = 0; for (const x of v) s += (x - m) ** 2; out.min.push(v[0]); out.max.push(v[n - 1]); out.mean.push(m); out.std.push(Math.sqrt(s / n)); for (const k in Q) { const f = Q[k] * (n - 1), i = Math.floor(f); out[k].push(v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (f - i)); } }
  return out;
}
/** Picture statistics are kept per colour, in the nested shape LeRobot uses: [[[r]], [[g]], [[b]]]. */
const nest = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'count' ? v.map((n) => Math.max(1, Math.round(n / 300))) : v.map((x) => [[x]])]));

const list = (name, depth, type) => { const o = []; for (let i = 0; i < depth; i++) o.push({ name: i ? 'element' : name, repetition_type: 'OPTIONAL', converted_type: 'LIST', num_children: 1 }, { name: 'list', repetition_type: 'REPEATED', num_children: 1 }); o.push({ name: depth ? 'element' : name, type: type === 'STRING' ? 'BYTE_ARRAY' : type, ...(type === 'STRING' && { converted_type: 'UTF8' }), repetition_type: 'OPTIONAL' }); return o; };
/** cols: [name, how deeply nested, type, values] */
function parquet(cols, kvMetadata) { const big = (v) => (Array.isArray(v) ? v.map(big) : BigInt(v)); return new Uint8Array(parquetWriteBuffer({ columnData: cols.map(([name, , type, data]) => ({ name, data: type === 'INT64' ? data.map(big) : data })), schema: [{ name: 'root', num_children: cols.length }, ...cols.flatMap(([n, d, t]) => list(n, d, t))], ...(kvMetadata && { kvMetadata }) })); }

/** episodes: [{task, n, state, action, img: {front: [[r, g, b], ...], wrist: ...}}]. Returns every file except the videos. */
export function datasetFiles({ name, episodes, codec = 'h264' }) {
  const tasks = [...new Set(episodes.map((e) => e.task))], all = episodes.flatMap((e, k) => Array.from({ length: e.n }, (_, i) => ({ e, k, i }))), N = all.length, files = {};
  files['data/chunk-000/file-000.parquet'] = parquet([['action', 1, 'FLOAT', all.map(({ e, i }) => [...e.action[i]])], ['observation.state', 1, 'FLOAT', all.map(({ e, i }) => [...e.state[i]])], ['timestamp', 0, 'FLOAT', all.map(({ i }) => i / FPS)], ['frame_index', 0, 'INT64', all.map(({ i }) => i)], ['episode_index', 0, 'INT64', all.map(({ k }) => k)], ['index', 0, 'INT64', all.map((_, i) => i)], ['task_index', 0, 'INT64', all.map(({ e }) => tasks.indexOf(e.task))]]);
  files['meta/tasks.parquet'] = parquet([['task_index', 0, 'INT64', tasks.map((_, i) => i)], ['task', 0, 'STRING', tasks]], [{ key: 'pandas', value: JSON.stringify({ index_columns: ['task'], column_indexes: [{ name: null, field_name: null, pandas_type: 'unicode', numpy_type: 'object', metadata: { encoding: 'UTF-8' } }], columns: [{ name: 'task_index', field_name: 'task_index', pandas_type: 'int64', numpy_type: 'int64', metadata: null }, { name: 'task', field_name: 'task', pandas_type: 'unicode', numpy_type: 'object', metadata: null }], creator: { library: 'pyarrow', version: '21.0.0' }, pandas_version: '2.3.1' }) }]);
  let at = 0; const E = episodes.map((e, k) => { const from = at, one = (v) => Array.from({ length: e.n }, (_, i) => [v(i)]); at += e.n; return { e, k, from, to: at, stats: { action: stats(e.action), 'observation.state': stats(e.state), ...Object.fromEntries(CAMS.map((c) => [`observation.images.${c}`, nest(stats(e.img[c]))])), timestamp: stats(one((i) => i / FPS)), frame_index: stats(one((i) => i)), episode_index: stats(one(() => k)), index: stats(one((i) => from + i)), task_index: stats(one(() => tasks.indexOf(e.task))) } }; });
  const zero = E.map(() => 0), keys = Object.keys(E[0].stats), kinds = Object.keys(E[0].stats.action);
  files['meta/episodes/chunk-000/file-000.parquet'] = parquet([['episode_index', 0, 'INT64', E.map((x) => x.k)], ['data/chunk_index', 0, 'INT64', zero], ['data/file_index', 0, 'INT64', zero], ['dataset_from_index', 0, 'INT64', E.map((x) => x.from)], ['dataset_to_index', 0, 'INT64', E.map((x) => x.to)],
    ...CAMS.flatMap((c) => { const v = `videos/observation.images.${c}/`; return [[v + 'chunk_index', 0, 'INT64', zero], [v + 'file_index', 0, 'INT64', zero], [v + 'from_timestamp', 0, 'DOUBLE', E.map((x) => x.from / FPS)], [v + 'to_timestamp', 0, 'DOUBLE', E.map((x) => x.to / FPS)]]; }),
    ['tasks', 1, 'STRING', E.map((x) => [x.e.task])], ['length', 0, 'INT64', E.map((x) => x.e.n)], ...keys.flatMap((k) => kinds.map((s) => [`stats/${k}/${s}`, k.includes('images') && s !== 'count' ? 3 : 1, s === 'count' ? 'INT64' : 'DOUBLE', E.map((x) => x.stats[k][s])])), ['meta/episodes/chunk_index', 0, 'INT64', zero], ['meta/episodes/file_index', 0, 'INT64', zero]]);
  const rows = (f) => all.map(f), total = { action: stats(rows(({ e, i }) => e.action[i])), 'observation.state': stats(rows(({ e, i }) => e.state[i])), ...Object.fromEntries(CAMS.map((c) => [`observation.images.${c}`, nest(stats(episodes.flatMap((e) => e.img[c])))])), timestamp: stats(rows(({ i }) => [i / FPS])), frame_index: stats(rows(({ i }) => [i])), episode_index: stats(rows(({ k }) => [k])), index: stats(all.map((_, i) => [i])), task_index: stats(rows(({ e }) => [tasks.indexOf(e.task)])) };
  files['meta/stats.json'] = JSON.stringify(total, null, 4);
  const six = { dtype: 'float32', shape: [6], names: JOINTS }, int = { dtype: 'int64', shape: [1], names: null };
  files['README.md'] = card(name, episodes, tasks, N);
  files['meta/info.json'] = JSON.stringify({ codebase_version: 'v3.0', robot_type: 'so101_follower', total_episodes: episodes.length, total_frames: N, total_tasks: tasks.length, chunks_size: 1000, data_files_size_in_mb: 100, video_files_size_in_mb: 500, fps: FPS, splits: { train: `0:${episodes.length}` }, data_path: 'data/chunk-{chunk_index:03d}/file-{file_index:03d}.parquet', video_path: 'videos/{video_key}/chunk-{chunk_index:03d}/file-{file_index:03d}.mp4',
    features: { action: six, 'observation.state': six, ...Object.fromEntries(CAMS.map((c) => [`observation.images.${c}`, { dtype: 'video', shape: [HEIGHT, WIDTH, 3], names: ['height', 'width', 'channels'], info: { 'video.height': HEIGHT, 'video.width': WIDTH, 'video.codec': codec, 'video.pix_fmt': 'yuv420p', 'video.is_depth_map': false, 'video.fps': FPS, 'video.channels': 3, has_audio: false } }])), timestamp: { dtype: 'float32', shape: [1], names: null }, frame_index: int, episode_index: int, index: int, task_index: int } }, null, 4);
  return files;
}
const card = (name, eps, tasks, n) => `---
tags:
- LeRobot
- so101
- simulation
task_categories:
- robotics
configs:
- config_name: default
  data_files: data/*/*.parquet
---

# ${name}

${eps.length} recordings of a **simulated** SO-101 arm (${n} frames, ${FPS} per second), made in Physical AI 101 with MuJoCo.

Tasks:
${tasks.map((t) => `- ${t}: ${eps.filter((e) => e.task === t).length} recordings`).join('\n')}

- \`action\` is the position each motor was told to go to. \`observation.state\` is where it was. Degrees for five joints, 0 to 100 for the gripper.
- Cameras: \`front\` and \`wrist\`, ${WIDTH} by ${HEIGHT}. The pictures are drawn by the simulator, not by a real camera.
- ${eps.filter((e) => e.by === 'you').length} recordings were driven by hand. In the others, inverse kinematics moved the arm.

A model trained only on this will probably not work on a real arm without real recordings as well.

The objects are from [NVIDIA SimReady Assets](https://huggingface.co/datasets/nvidia/simready-assets) (CC BY 4.0). The arm model is by The Robot Studio (Apache 2.0). Not affiliated with either.
`;
