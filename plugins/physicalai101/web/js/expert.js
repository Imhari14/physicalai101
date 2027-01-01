// The teacher. It reads exact positions from the simulator and always knows the next move from wherever the arm is,
// so it can also show how to recover from a mistake. The small model learns by copying it.
import { COLORS, CUBE } from './sim.js';
export const SKILLS = ['lift', 'place'], OPEN = 0.8, SHUT = -0.1;
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export class Expert {
  constructor(sim, { color = 'red', skill = 'place', speed = 1.5 } = {}) { this.sim = sim; this.i = COLORS.indexOf(color); this.skill = skill; this.speed = speed; this.done = false; this.key = ''; this.hold = 0; }
  goto(name, p, o = {}) { // solve once per stage, again only if the target moved
    const key = name + p.map((x) => x.toFixed(3)).join(); if (key !== this.key) { this.wp = this.sim.ik(p, { yaw: o.yaw ?? 0, seed: this.sim.target }); this.key = key; if (this.wp && o.roll !== undefined) this.wp[4] = o.roll; }
    this.phase = name; return this.wp;
  }
  step(dt) {
    const s = this.sim, c = s.cubeAt(this.i), p = s.site().p, g = s.joints[5], yaw = s.yawOf(this.i), near = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) < 0.026, shut = s.target[5] < -0.05 && g > 0.02 && g < 0.6 && (c[2] > CUBE + 0.004 || Math.abs(s.data.qvel[s.vGrip]) < 0.25), off = hyp(p, c), roll = s.target[4];
    let q, grip = OPEN; const placed = this.skill === 'place' && s.onGoal(this.i);
    if (placed && !(near && shut && this.lowering !== true && c[2] > CUBE + 0.006)) { // let go and back away
      this.lowering = false; if (g > 0.6 || !near) { q = this.goto('Back away', [s.goal[0], s.goal[1], 0.09], { roll }); if (p[2] > 0.08) this.done = true; } else { this.phase = 'Release'; q = null; }
    } else if (near && shut) {
      grip = SHUT; const far = hyp(p, s.goal);
      if (this.skill === 'lift') { q = this.goto('Lift', [this.at?.[0] ?? c[0], this.at?.[1] ?? c[1], 0.098], { roll }); if (p[2] > 0.085) { this.hold += dt; if (this.hold > 0.4) this.done = true; } else this.hold = 0; }
      else if (far > 0.018 && p[2] < 0.07 && far > 0.05) q = this.goto('Lift', [this.at?.[0] ?? c[0], this.at?.[1] ?? c[1], 0.095], { roll });
      else if (far > 0.018) q = this.goto('Carry', [s.goal[0], s.goal[1], 0.085], { yaw: 0 });
      else q = this.goto('Lower', [s.goal[0], s.goal[1], 0.013], { yaw: 0 });
    } else if (off < (p[2] < 0.05 ? 0.013 : 0.0105)) {
      if (p[2] > 0.0195 && !(this.phase === 'Grip' && g > 0.02 && p[2] < 0.03)) { if (g > 0.6) q = this.goto('Lower to the cube', [c[0], c[1], 0.014], { yaw }); else this.phase = 'Open'; } else { this.phase = 'Grip'; grip = SHUT; this.at = [c[0], c[1]]; }
    } else if (p[2] < 0.05 && off < 0.13) q = this.goto('Rise', [p[0], p[1], 0.075], { roll });
    else q = this.goto('Reach above', [c[0], c[1], 0.075], { yaw });
    if (this.phase === 'Rise' && this.key.startsWith('Rise') === false) this.key = '';
    if (q) { let d = 0; for (let k = 0; k < 5; k++) d = Math.max(d, Math.abs(q[k] - s.target[k])); const v = Math.min(this.speed, 4.5 * d + 0.12) * dt, f = d > v ? v / d : 1; for (let k = 0; k < 5; k++) s.setTarget(k, s.target[k] + (q[k] - s.target[k]) * f); }
    s.setTarget(5, s.target[5] + Math.max(-3 * dt, Math.min(3 * dt, grip - s.target[5])));
    return q !== undefined && !(q === null && this.phase !== 'Release');
  }
}
/** Three cubes, apart from each other and clear of the target circle. */
export function randomScene(goal, rnd = Math.random) {
  for (;;) { const cs = []; for (let t = 0; t < 200 && cs.length < 3; t++) { const c = [0.176 + rnd() * 0.11, -0.13 + rnd() * 0.28, (rnd() - 0.5) * 0.7]; if (hyp(c, goal) > 0.085 && cs.every((o) => hyp(o, c) > 0.062)) cs.push(c); } if (cs.length === 3) return cs; }
}
