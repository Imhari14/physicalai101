// The Microduck beside the arm. It is the real walking policy: it steps to its place, turns its head to what you explore and reacts.
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), cl = (x, a) => Math.max(-a, Math.min(a, x));
export class Companion {
  constructor(view, sound) { this.view = view; this.w = view.world; this.sound = sound; this.home = [0, 0]; this.mood = null; this.t = 0; this.talk = 0; this.look = null; this.yaw0 = 0; }
  /** Everything here is in the arm's coordinates: x forward, y left. */
  enter(from, home, face) { this.home = home; this.face = face; this.w.setWorld({ friction: 1, motor_strength: 1, extra_load_g: 0 }); this.w.sim.policyOn = true; this.w.policy = this.w.stock; this.view.place.position.set(0, 0, 0); this.view.place.rotation.z = 0; this.w.reset({ x: from[0], y: from[1], yaw: Math.atan2(home[1] - from[1], home[0] - from[0]) }); }
  say(mood) { this.sound.quack(mood); this.talk = mood === 'happy' ? 0.55 : 0.3; if (mood === 'happy') this.act('happy', 2.2); else if (mood === 'sad') this.act('sad', 1.8); else if (mood === 'hm') this.act('think', 1.2); }
  act(kind, secs) { this.mood = { kind, end: this.t + secs, t0: this.t }; }
  frame(dt) {
    this.t += dt; const s = this.w.sim, p = s.pose, c = s.command; if (this.mood && this.t > this.mood.end) this.mood = null; if (s.fallen) { this.down = (this.down || 0) + dt; if (this.down > 1.6) { this.down = 0; s.policyOn = true; this.onUp?.(); this.w.reset({ x: p.x, y: p.y, yaw: p.yaw }); this.say('hi'); } return; } this.down = 0;
    const dx = this.home[0] - p.x, dy = this.home[1] - p.y, d = Math.hypot(dx, dy); if (d > 0.12) this.walking = true; if (d < 0.045) this.walking = false;
    let vx = 0, wz = 0; if (this.walking) { const e = wrap(Math.atan2(dy, dx) - p.yaw); vx = Math.abs(e) < 0.8 ? 0.34 : 0; wz = cl(e * 2, 1.2); } else { const e = wrap(Math.atan2(this.face[1] - p.y, this.face[0] - p.x) - p.yaw); if (Math.abs(e) > 0.45) this.turning = true; if (Math.abs(e) < 0.12) this.turning = false; if (this.turning) wz = Math.sign(e) * Math.max(0.6, Math.min(1.1, Math.abs(e) * 2)); }
    if (this.mood?.kind === 'happy') wz = 1.1 * Math.sin((this.t - this.mood.t0) * 7); c[0] = vx; c[1] = 0; c[2] = wz;
    let pitch = 0, yaw = 0, roll = 0; const L = this.look; if (L) { const ax = L[0] - p.x, ay = L[1] - p.y; yaw = cl(wrap(Math.atan2(ay, ax) - p.yaw), 0.9); pitch = cl(Math.atan2(0.24 - L[2], Math.hypot(ax, ay)), 0.5); }
    if (this.mood?.kind === 'happy') pitch += 0.28 * Math.sin((this.t - this.mood.t0) * 15); if (this.mood?.kind === 'think') roll = 0.35; if (this.mood?.kind === 'sad') pitch = 0.5; if (this.thinking) { roll = 0.32 * Math.sin(this.t * 1.6); }
    const k = 1 - Math.exp(-dt * 7); c[4] += (pitch - c[4]) * k; c[5] += (yaw - c[5]) * k; c[6] += (roll - c[6]) * k;
    this.talk = Math.max(0, this.talk - dt); s.data.ctrl[s.mouth] = this.talk > 0 ? 0.3 + 0.3 * Math.sin(this.t * 38) : 0;
  }
}
