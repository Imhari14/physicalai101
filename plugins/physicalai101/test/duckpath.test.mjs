// The duck shares a room with the arm. Its way must always go round the arm's space.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { WEB } from './helpers.mjs';
const src = fs.readFileSync(path.join(WEB, 'js', 'arm.js'), 'utf8'), cut = src.slice(src.indexOf('const TABLE'), src.indexOf('export class ArmPage')).replace('export function', 'function'); // the page itself needs a browser
const { wayRound, onTable, inRoom, ROOM } = new Function(cut + 'return { wayRound, onTable, inRoom, ROOM };')();
test('from any place to any other, the duck walks round the arm', () => {
  let n = 0; const r = ([a, b]) => a + Math.random() * (b - a), spot = () => { for (;;) { const p = [r(ROOM.x), r(ROOM.y)]; if (!onTable(...p)) return p; } };
  for (let k = 0; k < 300; k++) { const a = spot(), b = spot(), way = wayRound(a, b); assert.ok(way, a + ' to ' + b); assert.deepEqual(way.at(-1), b); let p = a; for (const q of way) { assert.ok(inRoom(...q)); for (let i = 1; i < 20; i++) assert.ok(!onTable(p[0] + ((q[0] - p[0]) * i) / 20, p[1] + ((q[1] - p[1]) * i) / 20)); p = q; } n += way.length > 1; } assert.ok(n > 30);
});
