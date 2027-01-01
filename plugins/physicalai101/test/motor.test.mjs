import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
// motor.js draws with three.js, which only the browser has. Load just the simulation part.
const src = fs.readFileSync(new URL('../web/js/motor.js', import.meta.url), 'utf8').replace(/^import .*$/m, ''), { MotorSim } = await import('data:text/javascript,' + encodeURIComponent(src.slice(0, src.indexOf('function gearShape'))));
const run = (s, t) => { for (let i = 0; i < t * 60; i++) s.step(1 / 60); };
test('a DC motor turns both ways and stops with no electricity', () => { const s = new MotorSim(); s.volts = 1; run(s, 1); assert.ok(s.rotor > 5); s.volts = -1; run(s, 2); assert.ok(s.rotor < -5); const at = s.rotor; s.volts = 0; run(s, 1); assert.equal(s.rotor, at); });
test('only the full gear train lifts the weight', () => { const r = [0, 1, 3].map((n) => { const s = new MotorSim(); s.reset('lift'); s.setPairs(n); s.volts = 1; run(s, 5); return s.angle; }); assert.ok(r[0] < 0.2 && r[1] < 0.6 && r[2] > Math.PI / 2, r.join()); });
test('the same running time ends at different angles; with a sensor it stops on the mark and comes back from both sides', () => {
  const s = new MotorSim(); s.reset('servo'); s.goal = Math.PI / 2; const ends = [0.72, 1.24].map((k) => { s.runFor(1.75, k); run(s, 3); return s.angle; }); assert.ok(ends[0] < 1.3 && ends[1] > 1.8, ends.join());
  s.angle = 0; s.useSensor(true); run(s, 4); assert.ok(Math.abs(s.left) < 0.03); s.push(1); run(s, 0.3); assert.ok(s.left < -0.3 && s.volts < 0, 'too far drives it backward'); run(s, 3); assert.ok(Math.abs(s.left) < 0.03); s.push(-1); run(s, 0.3); assert.ok(s.left > 0.3 && s.volts > 0); run(s, 3); assert.ok(Math.abs(s.left) < 0.03);
});
