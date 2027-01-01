// Runs inside the page: records the expert at 10 pictures a second, including recoveries from knocks and moved cubes.
import { Expert, randomScene, SKILLS } from '/js/expert.js'; import { COLORS } from '/js/sim.js'; import { SIZE } from '/js/eyes.js';
export async function record({ sim, eyes, episodes, send }) {
  const N = SIZE * SIZE * 2, stat = { ok: 0, frames: 0 }; let P = [], M = [], last = 0;
  for (let e = 0; e < episodes; e++) {
    const skill = SKILLS[Math.random() < 0.6 ? 1 : 0], ci = (Math.random() * 3) | 0, cubes = randomScene(sim.goal); if (skill === 'lift' && Math.random() < 0.2) cubes[(ci + 1) % 3] = [sim.goal[0], sim.goal[1], 0];
    const j = () => (Math.random() - 0.5) * 0.5; sim.reset({ cubes, pose: [j() * 2, -0.6 + j(), 0.6 + j(), 1.3 + j(), j(), Math.random() * 0.9 - 0.05] }); eyes.jitter();
    const x = new Expert(sim, { color: COLORS[ci], skill, speed: 1.3 + Math.random() * 0.5 }), kicks = []; for (let t = 30; t < 420; t += 60 + Math.random() * 160 | 0) if (Math.random() < 0.5) kicks.push([t, 6 + Math.random() * 14 | 0, Array.from({ length: 6 }, (_, i) => (Math.random() - 0.5) * (i === 5 ? 0.12 : 0.05))]);
    const move = Math.random() < 0.25 ? 20 + Math.random() * 90 | 0 : -1; const px = [], mt = []; let after = 0;
    for (let i = 0; i < 700 && after < 40; i++) {
      const k = kicks.find(([t, n]) => i >= t && i < t + n);
      if (i === move && sim.cubeAt(ci)[2] < 0.014 && sim.target[5] > 0.5) { const s2 = randomScene(sim.goal); if (s2.every((c, q) => q === ci || true) && [0, 1, 2].every((q) => q === ci || Math.hypot(sim.cubeAt(q)[0] - s2[ci][0], sim.cubeAt(q)[1] - s2[ci][1]) > 0.062)) sim.placeCube(ci, s2[ci]); sim.forward(); }
      if (i % 5 === 0) { const im = eyes.look(), rgb = new Uint8Array(N * 3); for (let a = 0, b = 0; a < N * 4; a += 4) { rgb[b++] = im[a]; rgb[b++] = im[a + 1]; rgb[b++] = im[a + 2]; } px.push(rgb); mt.push([...sim.joints, ...sim.target, k ? 0 : 1, ci, SKILLS.indexOf(skill), 0]); }
      if (k) k[2].forEach((v, a) => sim.setTarget(a, sim.target[a] + v)); else if (!x.done) x.step(0.02); else after++;
      sim.tick();
    }
    if (x.done && (skill === 'place' ? sim.onGoal(ci) : sim.cubeAt(ci)[2] > 0.06)) { stat.ok++; stat.frames += px.length; mt.forEach((m) => (m[15] = last)); last++; P.push(...px); M.push(...mt); }
    if (P.length > 700 || (e === episodes - 1 && P.length)) { const f = new Float32Array(M.flat()), b = new Uint8Array(4 + f.byteLength + P.length * N * 3); new DataView(b.buffer).setUint32(0, P.length, true); b.set(new Uint8Array(f.buffer), 4); P.forEach((p, i) => b.set(p, 4 + f.byteLength + i * N * 3)); await send(b); P = []; M = []; }
    if (e % 4 === 0) await new Promise((r) => setTimeout(r));
  }
  return stat;
}
