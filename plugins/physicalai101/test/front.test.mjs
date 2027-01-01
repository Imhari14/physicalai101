// The robot arm page: the written steps work at the start and fail when the cube moves, and the recorded AI run really works.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { loadMj, robotFiles, WEB } from './helpers.mjs';
import { ArmSim, ARM_SCENE, ARM_READY, CUBE, COLORS, compile, patchArmXml } from '../web/js/sim.js';
const START = [0.255, 0.06], OTHERS = [[0.285, -0.065, 0], [0.175, -0.05, 0]], SPOTS = [[0.205, 0.03], [0.28, 0.115], [0.255, 0.005]];
const arm = async () => { const mj = await loadMj(), f = robotFiles('so101', 'so101_new_calib.xml'); f['so101_new_calib.xml'] = patchArmXml(f['so101_new_calib.xml']); return new ArmSim(mj, compile(mj, 'so101', f, ARM_SCENE)); };
const run = (s, plan) => { s.run(plan); while (s.busy) s.tick(); for (let i = 0; i < 20; i++) s.tick(); };
test('the written steps get the cube at the start and miss it in every other place', async () => {
  const s = await arm(); s.reset({ cubes: [[...START, 0], ...OTHERS], pose: ARM_READY }); const plan = s.planPick({ from: [...START, CUBE], yaw: 0 }); run(s, plan); assert.ok(s.onGoal(0));
  for (const p of SPOTS) { s.reset({ cubes: [[...p, 0], ...OTHERS], pose: ARM_READY }); run(s, plan); assert.ok(!s.onGoal(0), p.join()); }
});
test('the recorded AI run stacks all three cubes in the circle', async () => {
  const s = await arm(), d = JSON.parse(fs.readFileSync(path.join(WEB, 'media', 'agent-run.json'), 'utf8')); s.reset({ cubes: d.cubes, pose: ARM_READY });
  for (const { tool, args: a } of d.events) { if (tool !== 'move_cube') continue; const i = COLORS.indexOf(a.cube), k = COLORS.indexOf(a.to.replace('on_', '')), to = k < 0 ? s.goal : s.cubeAt(k); run(s, s.planPick({ from: s.cubeAt(i), yaw: s.yawOf(i), to, h: k < 0 ? 0 : to[2] + CUBE })); }
  const z = [0, 1, 2].map((i) => s.cubeAt(i)[2]).sort((a, b) => a - b); assert.ok(z[1] > 0.03 && z[2] > 0.054, z.join()); for (const i of [0, 1, 2]) assert.ok(Math.hypot(s.cubeAt(i)[0] - s.goal[0], s.cubeAt(i)[1] - s.goal[1]) < 0.035);
});
