// Places with a purpose, robots that can stand anywhere, driving by hand, and the duck's beak.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { loadMj, robotFiles, loadPolicy, WEB } from './helpers.mjs';
import { LabWorld, stock, armFile, duckFile, AREA } from '../web/js/lab.js'; import { unpack } from '../web/js/objects.js'; import { SETS, OPEN_GROUND, GROUND_HOME, setFor } from '../web/js/sets.js';
const dir = path.join(WEB, 'objects'), list = JSON.parse(fs.readFileSync(path.join(dir, 'starters.json'), 'utf8')), label = new Map(list.map((s) => [s.name, s.label])), places = JSON.parse(fs.readFileSync(path.join(WEB, 'places', 'starters.json'), 'utf8'));
const obj = (n) => { const b = fs.readFileSync(path.join(dir, n + '.obj3')); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }, item = (name, start, i = 0) => ({ id: `t_${i}`, name, label: label.get(name), obj: obj(name), start });
let W; const world = () => (W ??= (async () => { const mj = await loadMj(), a = robotFiles('so101', 'so101_new_calib.xml'), d = robotFiles('microduck', 'robot_walk.xml'); a['so101_new_calib.xml'] = armFile(a['so101_new_calib.xml']); d['robot_walk.xml'] = duckFile(d['robot_walk.xml']); stock(mj, a, d); const w = new LabWorld(mj, await loadPolicy('velstand'), await loadPolicy('ground_pick')); w.wait = (s) => new Promise((ok) => (w.T ??= []).push({ end: (w.time || 0) + s, ok })); return w; })());
const run = async (w, s) => { for (let i = 0; i < s * 50; i++) await w.tick(); };
/** Keep the world going until a job is done. */
const pump = async (w, p, max = 200) => { let r, err, done = false; p.then((x) => { r = x; done = true; }, (e) => { err = e; done = true; }); const end = (w.time || 0) + max; while (!done && w.time < end) { await w.tick(); for (const t of (w.T || []).filter((t) => w.time >= t.end)) { w.T.splice(w.T.indexOf(t), 1); t.ok(); } await new Promise((k) => setImmediate(k)); } if (err) throw err; assert.ok(done, 'it finished in time'); return r; };

test('every place has things that exist, and its goals are only words', () => {
  assert.deepEqual(Object.keys(SETS).sort(), places.map((p) => p.id).sort()); for (const [id, S] of [...Object.entries(SETS), ['open ground', OPEN_GROUND]]) { const names = S.things.map(([n, x, y]) => { assert.ok(label.has(n), n); assert.ok(x >= AREA.x[0] && x <= AREA.x[1] && y >= AREA.y[0] && y <= AREA.y[1], `${id} ${n}`); return (n + ' ' + label.get(n)).toLowerCase(); }); assert.ok(names.length); assert.ok(S.goals.length >= 2, id); for (const g of S.goals) { assert.ok(g.title && g.text && ['arm', 'duck', 'both'].includes(g.who)); assert.deepEqual(Object.keys(g).sort(), ['text', 'title', 'who'], 'a goal is only words'); } }
  assert.equal(setFor('some_forest'), OPEN_GROUND);
});
// Starts are random and about 84% work (135 of 160 measured on 2 Jan 2027), so ask for 9 of 12. By chance alone this can still miss now and then.
test('the arm works just as well somewhere else, turned another way', async () => {
  const w = await world(); w.build([]); w.setArm({ x: 0.9, y: -0.4, yaw: 2.2 }); w.home = { x: 0, y: 0.9, yaw: 0 }; w.resetDuck(); w.build([item('primitives_block_red_a01', [...w.world(0.22, 0.1), 0.4], 1), item('kitchenware_bowl_q01', [...w.world(0.25, -0.08), 0], 2)]); assert.ok(w.reaches(w.at(w.items[0])) && !w.reaches([0.2, 0, 0])); await run(w, 1);
  const r = await w.trial({ item: 't_1', to: 't_2', tries: 12 }); assert.ok(r.ok >= 9, JSON.stringify(r)); w.goHome(); assert.ok(!w.moved);
});
test('a robot put down on top of something lands next to it and touches nothing', async () => {
  const w = await world(); w.build([]); w.goHome(GROUND_HOME); w.build([item('dishware_mug_a01', [0.6, 0.3, 0], 1)]); await run(w, 0.5);
  for (const who of ['arm', 'duck']) { const m = w.at(w.items[0]); w.pickUp(who); Object.assign(w.carry, { x: 0.6, y: 0.3, yaw: 1 }); await run(w, 0.5); const r = w.setDown(); assert.ok(r.far, who); await run(w, 2); const n = w.at(w.items[0]); assert.ok(Math.hypot(n[0] - m[0], n[1] - m[1]) < 0.01, `the mug stayed (${who})`); assert.ok(!w.duck.fallen); w.goHome(GROUND_HOME); await run(w, 0.3); }
});
test('the keys walk the duck forward, back and round, and it stays inside the place', async () => {
  const w = await world(); w.build([]); w.home = { x: 0, y: 0.8, yaw: 0 }; w.goHome(w.home); const go = async (h, s) => { const a = w.duck.pose; w.hands = h; await run(w, s); w.hands = [0, 0]; await run(w, 0.6); const b = w.duck.pose; return [b.x - a.x, b.yaw - a.yaw]; };
  assert.ok((await go([1, 0], 3))[0] > 0.3); assert.ok((await go([-1, 0], 3))[0] < -0.2); assert.ok((await go([0, 1], 2))[1] > 0.5); assert.ok((await go([0, -1], 2))[1] < -0.5); w.duck.stand({ x: AREA.x[1] - 0.1, y: 0.8, yaw: 0 }); w.hands = [1, 0]; await run(w, 4); assert.ok(w.atEdge, 'it knows it is at the edge'); assert.ok(w.duck.pose.x < AREA.x[1] + 0.15); w.hands = null;
});
test('the beak picks up small things, carries them and puts them down', async () => {
  const w = await world(); let ok = 0; const said = []; for (const [n, x, y] of [['food_produce_strawberry_a01', 0.7, 0.2], ['grocery_walnut_dried_a01', 0.8, -0.1], ['toy_marble_a01', 0.6, 0.5]]) { w.build([]); w.goHome(GROUND_HOME); w.build([item(n, [x, y, 0.5], 1)]); await run(w, 0.6); const r = await pump(w, w.fetch(w.items[0], 0.3, 0.35)); said.push(r); if (r.worked) { ok++; const p = w.at(w.items[0]); assert.ok(Math.hypot(p[0] - 0.3, p[1] - 0.35) < 0.08); } } assert.ok(ok >= 2, JSON.stringify(said)); assert.equal(w.model.opt.noslip_iterations, 0);
});
test('the beak says no to what it cannot hold', async () => { const w = await world(); w.build([]); w.build([item('primitives_block_red_a01', [0.7, 0.2, 0], 1), item('power_battery_9v_a01', [0.7, -0.2, 0], 2)]); await run(w, 0.5); assert.match(w.beakFit(w.items[0]).no, /cm across/); assert.match(w.beakFit(w.items[1]).no, /too heavy/); });
test('duck and arm together: it fetches the strawberry, the arm puts it in the bowl', async () => {
  const w = await world(), S = SETS.symmetrical_garden_02; let r; for (let n = 0; n < 2 && !r?.worked; n++) { w.build([]); w.goHome(GROUND_HOME); w.build(S.things.map(([name, ...at], i) => item(name, at, i))); await run(w, 0.8); const f = (q) => w.items.find((i) => i.label.toLowerCase().includes(q)), it = f('strawberry');
    r = await pump(w, (async () => { await w.fold(); let r = await w.fetch(it, 0.22, 0.17); for (let k = 0; k < 3 && r.worked !== false && w.reaches(w.at(it)); k++) { r = await w.put(it, f('bowl')); if (r.worked) return r; r.worked = undefined; } return { ...r, worked: false }; })()); } assert.ok(r.worked, JSON.stringify(r));
});
