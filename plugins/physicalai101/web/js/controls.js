// The controls dock. The playground shows them all in tabs.
import { h, icon, slider, resultView, toast } from './ui.js';
import { RealArm, supported } from './real.js';
const deg = 57.2958;
const JOINTS = [['Base turn', 0], ['Shoulder', 1], ['Elbow', 2], ['Wrist tilt', 3], ['Wrist turn', 4], ['Gripper', 5]];
const NAMES = ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'];
const btn = (label, onclick, cls = '', ic) => h('button.btn' + cls, { onclick }, ic && icon(ic), label);
const guard = (f) => async (e) => { const b = e?.currentTarget; if (b) b.disabled = true; try { await f(); } catch (x) { toast(x.message); } finally { if (b) b.disabled = false; } };

/** Hold-to-move pad. keys: {ArrowUp: {icon, label, on}}; calls step(dt) while held, and stop() on release. */
/** `also`: other keys that do the same, such as the number pad. */
export function pad(keys, { step, stop, also = {} }) {
  const held = new Set(); let raf = 0, t0;
  const tick = (t) => { const dt = Math.min(0.05, (t - t0) / 1000); t0 = t; step(held, dt); raf = held.size ? requestAnimationFrame(tick) : 0; };
  const down = (k) => { if (held.has(k)) return; held.add(k); bs[k].classList.add('held'); if (!raf) { t0 = performance.now(); raf = requestAnimationFrame(tick); } };
  const up = (k) => { if (!held.delete(k)) return; bs[k].classList.remove('held'); if (!held.size) { cancelAnimationFrame(raf); raf = 0; stop?.(); } };
  const bs = {}; for (const [k, d] of Object.entries(keys)) bs[k] = h('button.key', { 'aria-label': d.label, title: `${d.label} (${d.hint})`, style: `grid-area:${d.area}`, onpointerdown: (e) => { e.preventDefault(); bs[k].setPointerCapture(e.pointerId); down(k); }, onpointerup: () => up(k), onpointercancel: () => up(k), onlostpointercapture: () => up(k), oncontextmenu: (e) => e.preventDefault(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); down(k); } }, onkeyup: (e) => { if (e.key === 'Enter' || e.key === ' ') up(k); }, onblur: () => up(k) }, icon(d.icon), h('span', d.short));
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey;
  const kd = (e) => { const k = also[e.code] || e.code; if (!typing(e) && keys[k]) { e.preventDefault(); down(k); } }, ku = (e) => up(also[e.code] || e.code), blur = () => [...held].forEach(up);
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', blur);
  return { el: h('div.pad', Object.values(bs)), off() { blur(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', blur); } };
}

/** Builds the requested groups. ctx: {arm, duck, view, emit(type, data), state}. Returns {el, frame(), off()} */
export function controls(ids, ctx) {
  const frames = [], offs = [], { arm, duck, emit } = ctx;
  const G = {
    push() { let s = 0.5; return ['Push', h('div.row', slider({ label: 'Strength', min: 0.1, max: 1.2, step: 0.05, value: s, unit: ' m/s', fmt: (v) => v.toFixed(2), oninput: (v) => (s = v) }), btn('Push the duck', () => { const a = Math.random() * 6.283; duck.sim.push(s * Math.cos(a), s * Math.sin(a)); emit('push', { s }); const on = duck.sim.policyOn; setTimeout(() => emit(duck.sim.fallen ? 'fell' : 'stood', { on }), 1600); }, '.primary'), btn('Stand up', () => duck.reset(), '', 'reset'))]; },
    joints() {
      const S = JOINTS.map(([label, i]) => { const [lo, hi] = arm.sim.range[i]; return slider({ label, min: Math.ceil(lo * deg), max: Math.floor(hi * deg), value: Math.round(arm.sim.target[i] * deg), unit: '°', oninput: (v) => { if (arm.sim.busy) arm.sim.program = null; arm.sim.setTarget(i, v / deg); emit('joint', { joint: NAMES[i] }); } }); });
      S.forEach((s, i) => s.addEventListener('pointerenter', () => ctx.view.highlight(NAMES[i]))); frames.push(() => S.forEach((s, i) => { if (!s.active()) s.set(Math.round(arm.sim.target[i] * deg)); }));
      return ['Joints', h('div.grid6', S)];
    },
    solve() { return ['', h('div.row.end', btn('Solve it', guard(async () => { const p = ctx.state.marker; if (!p) return; await arm.reach(p); emit('solve'); }), '.primary'), btn('New point', () => ctx.newMarker()), btn('Reset arm', () => arm.reset(), '', 'reset'))]; },
    hand() {
      let p = null;
      const P = pad({ ArrowUp: { icon: 'up', label: 'Forward', short: 'Forward', hint: 'Up arrow', area: '1/2' }, ArrowLeft: { icon: 'left', label: 'Left', short: 'Left', hint: 'Left arrow', area: '2/1' }, ArrowDown: { icon: 'down', label: 'Back', short: 'Back', hint: 'Down arrow', area: '2/2' }, ArrowRight: { icon: 'right', label: 'Right', short: 'Right', hint: 'Right arrow', area: '2/3' }, KeyW: { icon: 'up', label: 'Raise', short: 'Raise', hint: 'W', area: '1/4' }, KeyS: { icon: 'down', label: 'Lower', short: 'Lower', hint: 'S', area: '2/4' } },
        { step(k, dt) { if (arm.sim.busy) return; p ??= [...arm.sim.site().p]; const v = 0.09 * dt, n = [...p]; if (k.has('ArrowUp')) n[0] += v; if (k.has('ArrowDown')) n[0] -= v; if (k.has('ArrowLeft')) n[1] += v; if (k.has('ArrowRight')) n[1] -= v; if (k.has('KeyW')) n[2] += v; if (k.has('KeyS')) n[2] -= v; n[2] = Math.max(0.013, n[2]); const q = arm.sim.ik(n, { yaw: arm.sim.cubeYaw }); if (q) { p = n; for (let i = 0; i < 5; i++) arm.sim.setTarget(i, q[i]); emit('hand'); } }, stop() { p = null; } });
      offs.push(P.off); const grip = (v) => () => { arm.sim.setTarget(5, v); emit('hand'); };
      return ['Move the hand', h('div.row', P.el, h('div.stack', btn('Open gripper', grip(0.8)), btn('Close gripper', grip(-0.1), '.primary'), btn('Put cube back', () => arm.reset(), '', 'reset')))];
    },
    pick() { const phase = h('span.phase', 'Ready'); frames.push(() => (phase.textContent = arm.sim.phase || (arm.sim.success ? 'Cube is on the target' : 'Ready'))); return ['Scripted expert', h('div.row.end', phase, btn('Pick and place', guard(async () => emit('pick', await arm.pick(0))), '.primary'), btn('New cube position', () => arm.newCube(), '', 'reset'))]; },
    newcube: () => null,
    real() {
      let link = null; const say = h('p.hint', supported() ? 'Plug in your arm, then move it by hand. The arm on screen copies it. This only reads positions and never moves your arm.' : 'Your browser cannot talk to USB devices. Open the studio in Chrome or Edge.');
      const stop = async () => { const l = link; link = null; await l?.close(); b.lastChild.textContent = 'Connect my arm'; }, b = btn('Connect my arm', guard(async () => {
        if (link) return stop(); const l = new RealArm(); try { await l.open(); } catch (e) { if (e.name === 'NotFoundError') return; throw new Error('That port could not be opened. Close other programs that use the arm.'); }
        link = l; b.lastChild.textContent = 'Disconnect'; l.stream((q) => { if (link !== l) return; const n = q.filter((x) => x !== null).length; say.textContent = n === 6 ? 'Connected. Move your arm by hand.' : n ? `Only ${n} of 6 motors answered. Check the cables and the power supply.` : 'No motors answered. Check the power supply and that you chose the right port.'; if (n && !arm.sim.busy) q.forEach((x, i) => x !== null && arm.sim.setTarget(i, x)); }).finally(() => { if (link === l) { stop(); say.textContent = 'The arm was disconnected.'; } });
      }), '.primary'); b.disabled = !supported(); offs.push(stop); return ['Your real SO-101 (experimental)', h('div', say, h('div.row.end', b))];
    },
    armtest() {
      let err = 0; const out = h('div'), b = btn('Run 20 tries', guard(async () => { const r = await arm.evaluate({ episodes: 20, camera_error_mm: err }, (n, N) => out.replaceChildren(h('div.bar', h('i', { style: `width:${(n / N) * 100}%` })))); out.replaceChildren(resultView(r, `With ${err} mm of error`)); emit('arm_eval', { err, rate: r.rate_pct }); }), '.primary');
      return ['Test the arm', h('div', h('div.row', slider({ label: 'Camera error', min: 0, max: 30, value: 0, unit: ' mm', oninput: (v) => (err = v) }), b), out)];
    },
    policy() {
      const o = h('div.obs', { 'aria-hidden': 'true' }), bars = Array.from({ length: 61 }, () => o.appendChild(h('i'))); let n = 0;
      const b = btn('Turn policy off', () => { const on = !duck.sim.policyOn; duck.sim.policyOn = on; b.lastChild.textContent = on ? 'Turn policy off' : 'Turn policy on'; if (on) duck.reset(); emit('policy', { on }); });
      offs.push(() => { duck.sim.policyOn = true; }); frames.push(() => { if (n++ % 3) return; const v = duck.sim.observe(); for (let i = 0; i < 61; i++) bars[i].style.transform = `scaleY(${Math.min(1, 0.06 + Math.abs(Math.tanh(v[i] * (i >= 20 && i < 34 ? 0.25 : 1))))})`; });
      return ['What the policy sees right now', h('div', o, h('div.obs-key', h('span', 'Body'), h('span', 'Joint angles'), h('span', 'Joint speeds'), h('span', 'Last move'), h('span', 'Command')), h('div.row.end', b))];
    },
    drive() {
      const P = pad({ ArrowUp: { icon: 'up', label: 'Walk forward', short: 'Walk', hint: 'Up arrow', area: '1/2' }, ArrowLeft: { icon: 'turnl', label: 'Turn left', short: 'Turn', hint: 'Left arrow', area: '2/1' }, ArrowDown: { icon: 'down', label: 'Walk back', short: 'Back', hint: 'Down arrow', area: '2/2' }, ArrowRight: { icon: 'turnr', label: 'Turn right', short: 'Turn', hint: 'Right arrow', area: '2/3' } },
        { step(k) { duck.drive(k.has('ArrowUp') ? 0.35 : k.has('ArrowDown') ? -0.3 : 0, 0, k.has('ArrowLeft') ? 1 : k.has('ArrowRight') ? -1 : 0); emit('drive'); }, stop() { duck.drive(0, 0, 0); } });
      offs.push(P.off); return ['Drive', h('div.row', P.el, h('div.stack', h('p.hint', 'Hold a button, or use the arrow keys.'), btn('Stand up', () => duck.reset(), '', 'reset')))];
    },
    world() {
      const S = [slider({ label: 'Floor grip', min: 5, max: 150, value: Math.round(duck.world.friction * 100), unit: '%', oninput: (v) => duck.setWorld({ friction: v / 100 }) }), slider({ label: 'Motor strength', min: 30, max: 150, value: Math.round(duck.world.motor_strength * 100), unit: '%', oninput: (v) => duck.setWorld({ motor_strength: v / 100 }) }), slider({ label: 'Load on its back', min: 0, max: 400, step: 10, value: duck.world.extra_load_g, unit: ' g', oninput: (v) => duck.setWorld({ extra_load_g: v }) })];
      frames.push(() => [duck.world.friction * 100, duck.world.motor_strength * 100, duck.world.extra_load_g].forEach((v, i) => { if (!S[i].active() && S[i].get() !== Math.round(v)) S[i].set(Math.round(v)); }));
      return ['The world', h('div.grid3', S)];
    },
    ducktest() {
      let s = 0.5; const out = h('div'), b = btn('Run 20 tries', guard(async () => { const w = { ...duck.world }, r = await duck.evaluate({ trials: 20, push_speed: s }, (n, N) => out.replaceChildren(h('div.bar', h('i', { style: `width:${(n / N) * 100}%` })))); out.replaceChildren(resultView(r, `Stayed up after a ${s.toFixed(2)} m/s push`)); emit('duck_eval', { rate: r.rate_pct, changed: w.friction !== 1 || w.motor_strength !== 1 || w.extra_load_g !== 0 }); }), '.primary');
      return ['Test its balance', h('div', h('div.row', slider({ label: 'Push', min: 0, max: 1.5, step: 0.05, value: s, unit: ' m/s', fmt: (v) => v.toFixed(2), oninput: (v) => (s = v) }), b), out)];
    },
  };
  const groups = ids.map((id) => G[id]?.()).filter(Boolean).map(([title, el]) => h('section.group', title && h('h3', title), el));
  return { groups, frame() { frames.forEach((f) => f()); }, off() { offs.forEach((f) => f()); } };
}
