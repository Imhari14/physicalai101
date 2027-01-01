import test from 'node:test'; import assert from 'node:assert/strict'; import { readPacket, parseReply, toRadians, RealArm } from '../web/js/real.js';
const reply = (id, t) => { const b = [id, 4, 0, t & 255, t >> 8]; return [255, 255, ...b, ~b.reduce((a, x) => a + x, 0) & 255]; };
test('reads a position and ignores noise and bad checksums', () => { assert.equal(parseReply([1, 255, ...reply(3, 3000)], 3), 3000); assert.equal(parseReply(reply(3, 3000), 2), null); const bad = reply(3, 3000); bad[7] ^= 1; assert.equal(parseReply(bad, 3), null); assert.equal(toRadians(2048, 0), 0); assert.ok(Math.abs(toRadians(3072, 0) - Math.PI / 2) < 1e-9); });
test('only ever sends read instructions, and copes with a missing motor', async () => {
  const sent = []; let ctl; const port = { open: async () => {}, close: async () => {}, readable: new ReadableStream({ start(c) { ctl = c; } }), writable: new WritableStream({ write(p) { sent.push([...p]); if (p[2] !== 4) ctl.enqueue(Uint8Array.from(reply(p[2], 2048 + p[2]))); } }) };
  const a = new RealArm(); await a.open(port); const pose = await new Promise((r) => a.stream(r)); await a.close(); assert.equal(pose.length, 6); assert.equal(pose[3], null); assert.ok(pose[0] > 0); assert.ok(sent.length >= 6 && sent.every((p) => p[4] === 2)); assert.deepEqual([...readPacket(1)], [255, 255, 1, 4, 2, 56, 2, 190]);
});
