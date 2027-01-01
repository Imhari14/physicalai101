// The Lab: both robots and imported objects in one world.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { loadMj, robotFiles, loadPolicy, WEB } from './helpers.mjs';
import { LabWorld, stock, armFile, duckFile } from '../web/js/lab.js'; import { unpack, readUsda, okName } from '../web/js/objects.js'; import { TOOLS } from '../lib/tools.mjs';
const dir = path.join(WEB, 'objects'), J = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), obj = (n) => { const b = fs.readFileSync(path.join(dir, n + '.obj3')); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const item = (id, name, start) => ({ id, name, label: id, obj: obj(name), start });
let W; const world = () => (W ??= (async () => { const mj = await loadMj(), a = robotFiles('so101', 'so101_new_calib.xml'), d = robotFiles('microduck', 'robot_walk.xml'); a['so101_new_calib.xml'] = armFile(a['so101_new_calib.xml']); d['robot_walk.xml'] = duckFile(d['robot_walk.xml']); stock(mj, a, d); return new LabWorld(mj, await loadPolicy('velstand'), await loadPolicy('ground_pick')); })());
const run = async (w, s) => { for (let i = 0; i < s * 50; i++) await w.tick(); };

test('every starter object opens, and its size matches the list', () => {
  const list = J('starters.json'), names = new Set(J('catalog.json').map((x) => x[0])); assert.ok(list.length >= 24 && names.size > 3000);
  for (const s of list) { assert.ok(names.has(s.name) && okName(s.name) && fs.existsSync(path.join(dir, s.name + '.webp')), s.name); const o = obj(s.name); s.size.forEach((v, i) => assert.ok(Math.abs(o.size[i] * 100 - v) < 0.1, s.name)); assert.ok(o.hulls.length && o.parts.length && o.mass > 0); }
});
test('names that could leave the objects folder are refused', () => { for (const n of ['../secret', 'a/b', 'https://x.y', '']) assert.ok(!okName(n), n); });
test('reads a small OpenUSD text file', () => { assert.ok(readUsda('#usda 1.0\ndef Xform "a"\n{\n    double3 xformOp:scale = (1, 2, 3)\n}\n')); });
test('the duck keeps standing next to the arm, also after a new object arrives', async () => {
  const w = await world(); w.build([item('egg', 'food_egg_chicken_a01', [0.22, 0.05, 0])]); await run(w, 2); assert.ok(!w.duck.fallen); const before = [...w.at(w.items[0])]; w.build([...w.items, item('ball', 'misc_golfBall_a01', [0.25, -0.05, 0])]); assert.ok(Math.hypot(...w.at(w.items[0]).map((v, i) => v - before[i])) < 0.002, 'the egg stayed where it was'); await run(w, 2); assert.ok(!w.duck.fallen); assert.equal(w.items.length, 2);
});
for (const [a, b, min] of [['food_produce_strawberry_a01', 'kitchenware_bowl_q01', 9], ['food_egg_chicken_a01', 'cleaning_sponge_b01', 8]]) test(`the arm puts ${a} on or in ${b}`, async () => { const w = await world(); w.build([]); w.build([item('a', a, [0.21, 0.1, 0.3]), item('b', b, [0.25, -0.04, 0])]); await run(w, 1.5); const r = await w.trial({ item: 'a', to: 'b', tries: 10 }); assert.ok(r.ok >= min, JSON.stringify(r)); });
test('a donut is too wide, and the arm says so', async () => { const w = await world(); w.build([]); w.build([item('d', 'food_prepared_donut_d01', [0.24, 0.05, 0])]); await run(w, 0.5); assert.match(w.grip(w.items[0]).no, /cm across/); });
test('gravity really changes how things fall', async () => { const w = await world(), fall = async (g) => { w.build([]); w.build([item('b', 'misc_golfBall_a01', [0.6, -0.4, 0])]); w.setEnv({ gravity: g }); w.place(w.items[0], [0.6, -0.4, 0], 0.5); const t = w.time; while (w.at(w.items[0])[2] > 0.05 && w.time < t + 3) await w.tick(); return w.time - t; }; const e = await fall(9.81), m = await fall(1.62); w.setEnv({ gravity: 9.81 }); assert.ok(m / e > 2.2 && m / e < 2.7, `${m / e}`); });
test('the AI has the Lab tools', () => { for (const n of ['lab_state', 'lab_find_objects', 'lab_build', 'lab_arm', 'lab_duck', 'lab_open', 'lab_duck_brain', 'lab_move_robot', 'lab_test']) assert.ok(TOOLS.some((t) => t.name === n), n); });
test('things fall off the edge of the table, and nothing else changes', async () => {
  const w = await world(); w.build([]); w.build([item('ball', 'misc_golfBall_a01', [1.05, 0.3, 0]), item('egg', 'food_egg_chicken_a01', [0.22, 0.05, 0])]); w.bounds = [-0.55, 1.15, -0.9, 0.9]; const fell = []; w.onFall = (k) => fell.push(k.id || k);
  await run(w, 0.5); w.data.qvel[w.items[0].v] = 1; await run(w, 2); assert.deepEqual(fell, ['ball']); const z = w.at(w.items[0])[2]; assert.ok(z < -0.65 && z > -0.76, `it lies on the room floor: ${z}`); assert.ok(Math.abs(w.at(w.items[1])[2] - w.items[1].obj.size[2] / 2) < 0.01, 'the egg stayed'); assert.ok(!w.duck.fallen);
  w.place(w.items[0], [0.6, -0.4, 0]); await run(w, 0.6); assert.ok(w.at(w.items[0])[2] > 0.01, 'and it can be put back'); assert.ok(Math.abs(w.inBounds(5, 5)[0] - 1.05) < 1e-9);
  w.duck.stand({ x: 0.4, y: 1.0, yaw: 0 }); await run(w, 1.2); assert.ok(w.data.qpos[w.duck.q0 + 2] < -0.3, 'the duck falls too'); await run(w, 5); assert.ok(w.data.qpos[w.duck.q0 + 2] > 0.05 && !w.duck.fallen, 'and comes back'); w.bounds = null; w.onFall = null;
});
