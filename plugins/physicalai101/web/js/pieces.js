// The floating interface. A screen is a short list of pieces; each one ties itself to a real part of the robot and finds its own place.
// The guided path and the AI tutor both build screens from exactly these pieces, so the tutor can make an interface that nobody drew beforehand.
import { h, icon, slider } from './ui.js'; import { paint, SIZE } from './eyes.js'; import { pad } from './controls.js'; import { TOUCH } from './journey.js';
const deg = 57.2958, SVG = 'http://www.w3.org/2000/svg';
export const PARTS = {
  shoulder_pan: { n: 0, name: 'Base', does: 'Turns the whole arm left and right.', more: 'Turn it a little and the hand moves a lot.' },
  shoulder_lift: { n: 1, name: 'Shoulder', does: 'Leans the arm forward and back.', more: 'It works the hardest, because it holds up the rest of the arm.' },
  elbow_flex: { n: 2, name: 'Elbow', does: 'Folds and stretches the arm.', more: 'The shoulder and elbow work together to reach near or far.' },
  wrist_flex: { n: 3, name: 'Wrist', does: 'Tilts the hand up and down.', more: 'It keeps the fingers pointing at the table while the arm moves.' },
  wrist_roll: { n: 4, name: 'Wrist turn', does: 'Spins the hand.', more: 'It turns the fingers to fit around an object.' },
  gripper: { n: 5, name: 'Gripper', does: 'Opens and closes one finger against the other.', more: 'When the fingers touch something, they stop and keep squeezing. That’s how it holds things.' },
};
export const partOfBody = ['', '', 'shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'];

/** Where the model looked, as a yellow glow over one camera picture. */
function glow(ctx, looked, k) { const im = ctx.createImageData(12, 12); for (let i = 0; i < 144; i++) { const y = 11 - ((i / 12) | 0), v = looked[k * 144 + (11 - y) * 12 + (i % 12)], b = (y * 12 + (i % 12)) * 4; im.data[b] = 255; im.data[b + 1] = 200; im.data[b + 2] = 0; im.data[b + 3] = Math.min(255, v * v * 255); } ctx.putImageData(im, 0, 0); }
const planBars = () => h('div.sparks.out', Array.from({ length: 96 }, () => h('i')));
const drawPlan = (el, actions, range) => [...el.children].forEach((e, i) => { const j = (i / 16) | 0, [lo, hi] = range[j]; e.style.transform = `scaleY(${0.08 + 0.92 * Math.max(0, Math.min(1, (actions[(i % 16) * 6 + j] - lo) / (hi - lo)))})`; });
const million = (n) => (n / 1e6).toFixed(1) + ' million';

/** One idea at a time, with one clear button. Each part: { t, tag, text, pic, on, next }, and `act` with `ready` when the button has a job to do before moving on. Reaching the end finishes the step, or the last part's own button does when it has one. */
function guide(R, parts, finish = () => R.flag('opened')) {
  const dots = parts.map(() => h('i')), title = h('h3'), name = h('b'), tag = h('p.tag', 'Engineers call this: ', name), words = (x) => (typeof x.text === 'function' ? x.text() : x.text), text = h('p'), pics = parts.map((x) => h('div.pic', x.pic)), next = h('button.btn.primary', { onclick: () => { const x = parts[at]; if (x.act && !x.ready()) x.act(); else if (parts[at + 1]) open(at + 1); else { next.hidden = true; finish(); } } }), back = h('button.btn', { onclick: () => open(at - 1) }, 'Back'); let at = -1, label = null;
  const open = (i) => { if (!parts[i]) return; const first = at < 0; at = i; const x = parts[i]; dots.forEach((d, k) => (d.className = k < i ? 'was' : k === i ? 'cur' : '')); title.textContent = `${i + 1}. ${x.t}`; tag.hidden = !x.tag; name.textContent = x.tag || ''; text.textContent = words(x); pics.forEach((p, k) => (p.hidden = k !== i)); back.hidden = !i; next.hidden = i === parts.length - 1 && !x.next; label = null; if (!first) R.sound.tick(); x.on?.(); if (i === parts.length - 1 && !x.next) finish(); el.dataset.at = i; R.pieces?.place(); };
  const el = h('div.guide', h('div.prog', { 'aria-hidden': 'true' }, dots), title, text, pics, tag, h('div.acts', next, back)); open(0);
  const frame = () => { const x = parts[at], busy = !!x.act && !x.ready(), t = busy ? x.actLabel : x.next || 'Next'; next.disabled = busy && !!x.busy?.(); const now = words(x); if (text.textContent !== now) { text.textContent = now; R.pieces?.place(); } if (t !== label) { label = t; next.replaceChildren(t, busy ? '' : icon('arrow')); R.pieces?.place(); } }; frame();
  return { el, at: () => at, frame };
}
const cm = (v) => (v * 100).toFixed(1) + ' cm', rows = (...r) => h('dl.pairs', r.map(([a, b]) => h('div', h('dt', a), h('dd', b))));

/** A small person who touches their nose, again and again. The two bends are worked out from where the hand should be. */
function ownArm() {
  const el = h('div.own-arm', { html: '<svg viewBox="0 0 300 168" role="img" aria-label="A person thinks about their nose, and their arm bends to touch it."><path class="b" d="M62 168v-46a32 32 0 0 1 64 0v46z"/><path class="b" d="M88 66h18v32H88z"/><circle class="b" cx="98" cy="48" r="27"/><path class="b" d="M122 42l12 9-12 6z"/><g class="t"><circle cx="146" cy="30" r="3"/><circle cx="157" cy="24" r="4.5"/><rect x="168" y="4" width="112" height="36" rx="18"/><text x="224" y="27.5" text-anchor="middle">My nose</text></g><path class="a"/><circle class="j" r="5"/><circle class="j" r="5"/><circle class="h" r="8"/></svg>' });
  const arm = el.querySelector('.a'), [s, e] = el.querySelectorAll('.j'), hand = el.querySelector('.h'), S = [94, 112], A = 42, B = 42, still = matchMedia('(prefers-reduced-motion: reduce)').matches, put = (c, p) => { c.setAttribute('cx', p[0]); c.setAttribute('cy', p[1]); };
  const frame = () => { const t = still ? 1.6 : (performance.now() / 1000) % 3.6, u = t < 0.9 ? t / 0.9 : t < 2.3 ? 1 : t < 3.1 ? (3.1 - t) / 0.8 : 0, k = u * u * (3 - 2 * u), x = 118 + 18 * k + 22 * Math.sin(Math.PI * k), y = 158 - 106 * k, dx = x - S[0], dy = y - S[1], d = Math.min(A + B - 0.5, Math.hypot(dx, dy)), a = Math.atan2(dy, dx) + Math.acos(Math.min(1, (A * A + d * d - B * B) / (2 * A * d))), E = [S[0] + A * Math.cos(a), S[1] + A * Math.sin(a)], b = Math.atan2(y - E[1], x - E[0]), H = [E[0] + B * Math.cos(b), E[1] + B * Math.sin(b)];
    arm.setAttribute('d', `M${S}L${E}L${H}`); put(s, S); put(e, E); put(hand, H); };
  frame(); return { el, frame };
}

/** Drive the shoulder and elbow with the arrow keys. The keys on screen work too, for touch. */
function armKeys(R, onmove) {
  const now = [1, 2].map(() => h('b', '')), s = R.arm.sim, el = h('div.armkeys');
  const P = pad({ ArrowUp: { icon: 'up', label: 'Elbow up', short: 'Up', hint: 'Up arrow', area: '1/2' }, ArrowLeft: { icon: 'left', label: 'Shoulder back', short: 'Back', hint: 'Left arrow', area: '2/1' }, ArrowDown: { icon: 'down', label: 'Elbow down', short: 'Down', hint: 'Down arrow', area: '2/2' }, ArrowRight: { icon: 'right', label: 'Shoulder forward', short: 'Forward', hint: 'Right arrow', area: '2/3' } },
    { step(k, dt) { if (!el.offsetParent) return; const v = 0.6 * dt, a = (k.has('ArrowRight') - k.has('ArrowLeft')) * v, b = (k.has('ArrowDown') - k.has('ArrowUp')) * v; if (!a && !b) return; if (s.program || s.driver) R.takeOver(); s.setTarget(1, s.target[1] + a); s.setTarget(2, s.target[2] + b); R.handDown(); onmove?.(dt); } });
  el.append(P.el, h('dl.pairs', ['Shoulder', 'Elbow'].map((t, i) => h('div', h('dt', h('kbd', i ? '↑' : '←'), h('kbd', i ? '↓' : '→'), t), h('dd', now[i])))));
  return { el, off: P.off, frame: () => now.forEach((e, i) => (e.textContent = Math.round(s.joints[i + 1] * deg) + '°')) };
}

const KIND = {
  keys(p, R) { // the arrow keys move the hand or the red cube, always the way the arrow points on the screen
    const dir = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }, cube = p.what === 'cube', word = cube ? ['Away', 'Nearer'] : ['Up', 'Down'];
    const K = pad({ ArrowUp: { icon: 'up', label: word[0], short: word[0], hint: 'Up arrow', area: '1/2' }, ArrowLeft: { icon: 'left', label: 'Left', short: 'Left', hint: 'Left arrow', area: '2/1' }, ArrowDown: { icon: 'down', label: word[1], short: word[1], hint: 'Down arrow', area: '2/2' }, ArrowRight: { icon: 'right', label: 'Right', short: 'Right', hint: 'Right arrow', area: '2/3' } },
      { step(held, dt) { let x = 0, y = 0; for (const k of held) { x += dir[k][0]; y += dir[k][1]; } if (cube) R.nudgeCube(x, y, dt); else R.nudgeHand(x, y, dt); }, stop: () => R.nudgeEnd(cube) });
    return { el: h('div', h('h3', cube ? 'Move the red cube' : 'Move the hand'), h('div.armkeys', K.el)), off: K.off };
  },
  part(p, R) {
    const j = PARTS[p.part]; if (!j) throw new Error('Unknown part ' + p.part); const [lo, hi] = R.arm.sim.range[j.n];
    const s = slider({ label: 'Angle', min: Math.ceil(lo * deg), max: Math.floor(hi * deg), value: Math.round(R.arm.sim.target[j.n] * deg), unit: '°', oninput: (v) => { R.takeOver(); R.arm.sim.setTarget(j.n, v / deg); R.moved(p.part); } });
    return { el: h('div', h('h3', p.title || j.name), h('p', p.text || j.does), h('p.more', p.text ? null : j.more), s), at: () => R.joint(j.n), frame: () => { if (!s.active()) s.set(Math.round(R.arm.sim.joints[j.n] * deg)); } };
  },
  note(p, R) { return { el: h('div', p.title && h('h3', p.title), h('p', p.text)), at: anchor(p, R) }; },
  camera(p, R) {
    const k = p.camera === 'wrist' ? 1 : 0, cv = h('canvas', { width: SIZE, height: SIZE, 'aria-label': k ? 'What the wrist camera sees' : 'What the table camera sees' }), hv = h('canvas.heat', { width: 12, height: 12 }), c = cv.getContext('2d'), hc = hv.getContext('2d'); let n = 0;
    return { wide: true, el: h('div.cam', h('div.cam-pic', cv, hv), h('p', p.text || (k ? 'Wrist camera. It rides on the hand.' : 'Table camera. It sees the whole scene.'))), at: () => R.camera(k), frame: () => {
      if (n++ % 6 === 0) { const P = R.pilot; if (!P?.on || !P.last) R.eyes.look(); paint(c, R.eyes.px, k); if (R.covered === k) { c.fillStyle = '#282828'; c.fillRect(0, 0, SIZE, SIZE); }
        const L = P?.on && P.last?.looked; hv.classList.toggle('on', !!L); if (L) glow(hc, L, k); } } };
  },
  numbers(p, R) {
    const os = Object.values(PARTS).map((j) => h('b', '0°')), el = h('div', h('h3', p.title || 'Six numbers'), h('p', p.text || 'This is everything the arm knows about its own body.'), h('div.nums', Object.values(PARTS).map((j, i) => h('div', h('span', j.name), os[i]))));
    return { el, at: () => R.joint(1), frame: () => R.arm.sim.joints.forEach((v, i) => (os[i].textContent = Math.round(v * deg) + '°')) };
  },
  flow(p, R) { // the policy, drawn as what goes in and what comes out, with live values
    const cv = h('canvas', { width: SIZE, height: SIZE }), c = cv.getContext('2d'), w = h('div.flow-words'), nin = h('div.sparks', Array.from({ length: 6 }, () => h('i'))), out = planBars(), ms = h('small'); let last, n = 0;
    const el = h('div.flow', h('div.flow-in', h('div', cv, h('small', 'Pictures')), h('div', w, h('small', 'Words')), h('div', nin, h('small', 'Joint angles'))), h('div.flow-net', h('b', 'Our tiny VLA model'), h('small', p.text || `We made it for this app. It has ${million(R.brainInfo?.parameters || 3278726)} numbers inside and runs in your browser.`), h('ol.layers', h('li', 'Two vision networks'), h('li', '4-layer transformer'), h('li', 'Action head'))), h('div.flow-out', out, h('small', 'How it will move for the next 1.6 seconds'), ms));
    return { wide: true, el, frame: () => { const P = R.pilot; if (n++ % 6 === 0 && !P?.on) { R.eyes.look(); paint(c, R.eyes.px, 0); } [...nin.children].forEach((e, i) => { const [lo, hi] = R.arm.sim.range[i]; e.style.height = 10 + 90 * (R.arm.sim.joints[i] - lo) / (hi - lo) + '%'; }); const t = R.saying || 'pick up the red cube'; if (w.dataset.t !== t) { w.dataset.t = t; w.replaceChildren(...t.split(' ').slice(0, 9).map((x) => h('span', x))); }
      if (P?.last && P.last !== last) { last = P.last; paint(c, P.last.px, 0); el.classList.remove('fire'); void el.offsetWidth; el.classList.add('fire'); ms.textContent = `Worked out in ${Math.round(last.ms)} ms on this computer`; drawPlan(out, last.actions, R.arm.sim.range); } } };
  },
  inside(p, R) { // the same model, opened up one part at a time, filled with its latest real prediction
    const cams = [0, 1].map(() => { const a = h('canvas', { width: SIZE, height: SIZE }), b = h('canvas.heat.on', { width: 12, height: 12 }); return { a: a.getContext('2d'), b: b.getContext('2d'), el: h('div.cam-pic', a, b) }; }), chips = h('div.flow-words'), list = h('dl.pairs'), out = planBars(); let last;
    const g = guide(R, [
      { t: 'It sees', tag: 'Two vision networks', text: () => `It looks at the picture from each camera. ${R.wanted ? `It was asked for the ${R.wanted} cube, so it pays more attention to ${R.wanted} things. ` : ''}The yellow glow shows where it looked.`, pic: h('div.two', cams.map((x) => x.el)), next: 'Then it reads' },
      { t: 'It reads', tag: 'Word vectors', text: `It knows ${(R.brainInfo?.words.length || 41) - 2} words. A computer can’t use words directly, so each word is turned into a list of 192 numbers.`, pic: chips, next: 'Then it combines' },
      { t: 'It combines', tag: '4-layer transformer', text: 'It puts the pictures, your words and the arm’s joint angles together. Now it can match your words to what it sees and to where the arm is.', pic: list, next: 'Then it moves' },
      { t: 'It moves', tag: 'Action head', text: 'It decides how to move all six joints for the next 1.6 seconds. The arm starts moving, and a moment later the model looks again and updates the plan.', pic: out },
    ]);
    return { wide: true, el: g.el, frame: () => { g.frame(); const P = R.pilot; if (!P?.last || P.last === last) return; last = P.last; cams.forEach((x, k) => { paint(x.a, last.px, k); glow(x.b, last.looked, k); }); const w = P.said?.words || []; chips.replaceChildren(...w.map((x) => h('span' + (x.known ? '' : '.odd'), x.t))); list.replaceChildren(...[['Small squares of the pictures', 288], ['Words', w.length], ['Joint angles', 6]].map(([a, b]) => h('div', h('dt', a), h('dd', h('b', b))))); drawPlan(out, last.actions, R.arm.sim.range); } };
  },
  clip(p, R) { // real recordings of a real arm: both cameras, the joint angles and the sentence, in step
    const v = h('video', { muted: true, loop: true, playsInline: true, 'aria-label': 'Recording of a real SO-101 arm putting a brick in a box, from a top camera and a side camera' }), cv = h('canvas', { width: 680, height: 120, 'aria-hidden': 'true' }), c = cv.getContext('2d'), name = h('span', 'Demonstration'), task = h('b'), hues = ['#16181d', '#e5484d', '#f0a800', '#2f9e63', '#2f6fed', '#8b5cf6']; let d, url, dead = false; v.muted = true;
    const play = h('button.clip-pic', { 'aria-label': 'Play or pause the recording', onclick: () => (v.paused ? v.play() : v.pause()) }, v, h('i', 'Top camera'), h('i', 'Side camera')), el = h('div.clip', h('h3', h('span.rec'), name), play, cv, h('small', 'Six joint angles'), h('p', 'Task: ', task), h('p.more', h('a', { href: 'https://huggingface.co/datasets/lerobot/svla_so101_pickplace', target: '_blank', rel: 'noopener' }, 'Real recordings by the LeRobot team')));
    Promise.all([fetch('/media/so101-demonstrations.json').then((r) => r.json()), fetch('/media/so101-demonstrations.mp4').then((r) => { if (!r.ok) throw new Error('missing'); return r.blob(); })]).then(([a, b]) => { if (dead) return; d = a; task.textContent = `“${d.task}”`; for (const k of d.clips) k.span = [0, 1, 2, 3, 4, 5].map((j) => { const q = k.joints.map((r) => r[j]); return [Math.min(...q), Math.max(...q)]; }); v.src = url = URL.createObjectURL(b); if (!matchMedia('(prefers-reduced-motion:reduce)').matches) v.play().catch(() => {}); }).catch(() => { name.textContent = 'The recording could not load.'; });
    return { wide: true, el, off: () => { dead = true; v.pause(); if (url) URL.revokeObjectURL(url); }, frame: () => {
      if (!d) return; const k = d.clips.find((x) => v.currentTime < x.end) || d.clips.at(-1), n = k.joints.length, at = Math.min(n - 1, Math.max(0, (v.currentTime - k.start) * d.hz)); name.textContent = `Demonstration ${k.episode} of ${d.total}`; el.classList.toggle('on', !v.paused); c.clearRect(0, 0, 680, 120); c.lineWidth = 3; c.lineJoin = 'round';
      hues.forEach((hue, j) => { const [lo, hi] = k.span[j], y = (r) => 112 - (104 * (r[j] - lo)) / (hi - lo || 1); for (const [to, alpha] of [[n - 1, 0.14], [at, 1]]) { c.globalAlpha = alpha; c.strokeStyle = hue; c.beginPath(); for (let i = 0; i <= to; i++) c.lineTo((680 * i) / (n - 1), y(k.joints[i])); c.stroke(); } }); c.globalAlpha = 1; c.fillStyle = '#16181d'; c.fillRect((680 * at) / (n - 1) - 1, 0, 2, 120); } };
  },
  motor(p, R) { // the battery: connect it, then turn it round
    let t0 = 0; const M = () => R.motor, go = h('button.btn.primary', { onclick: () => { M().plugged ? M().flip() : M().plug(); R.sound.tick(); } }, 'Connect the battery'), flow = h('b', 'none'), rod = h('b', 'still'), s = slider({ label: 'How much electricity', min: 20, max: 100, step: 5, value: 70, unit: '%', oninput: (v) => (M().amount = v / 100) });
    return { el: h('div', h('div.acts', go), h('dl.pairs', h('div', h('dt', 'Electricity'), h('dd', flow)), h('div', h('dt', 'Rod'), h('dd', rod))), s), at: anchor(p, R), frame: () => { const m = M(), v = m.sim.volts; go.textContent = m.plugged ? 'Turn the battery round' : 'Connect the battery'; go.disabled = m.plugged && !v; flow.textContent = v < 0 ? 'forward' : v > 0 ? 'backward' : 'none'; rod.textContent = v < 0 ? 'clockwise ↻' : v > 0 ? 'anticlockwise ↺' : 'still'; if (v) { t0 ||= performance.now(); if (performance.now() - t0 > 1400) R.flag(v < 0 ? 'forward' : 'backward'); } else t0 = 0; } };
  },
  gears(p, R) {
    const m = () => R.motor.sim, opts = [[0, 'No gears'], [1, 'One pair'], [3, 'Three pairs']], st = h('p', { role: 'status' }, 'The motor turns the lever directly. One turn makes one turn.');
    const bs = opts.map(([n, t]) => h('button', { 'aria-pressed': String(n === 0), onclick: () => { m().volts = 0; m().setPairs(n); bs.forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === n))); st.textContent = n ? `${3 ** n} turns of the motor make one turn of the lever. That’s slower, but about ${3 ** n} times stronger.` : 'The motor turns the lever directly. One turn makes one turn.'; R.pieces.drop('gearnote'); if (n) R.pieces.show([{ type: 'note', key: 'gearnote', motor: 'gears', tag: [60, -120], title: 'Gears', text: 'Slower, but stronger.' }], { keep: true }); R.sound.tick(); } }, t));
    const go = h('button.btn.primary', { onclick: () => { m().volts = m().volts ? 0 : 1; if (m().volts) tried = performance.now(); } }, 'Power on'); let tried = 0;
    return { el: h('div', h('div.seg', { role: 'group', 'aria-label': 'Gears' }, bs), st, h('div.acts', go)), at: anchor(p, R), frame: () => { const s = m(); go.textContent = s.volts ? 'Power off' : 'Power on'; if (s.lifted) { R.flag('lifted'); } else if (s.volts && performance.now() - tried > 1500) R.flag('gearHint', s.pairs === 0 ? 'It’s stuck. The motor isn’t strong enough. Add gears.' : s.pairs === 1 ? 'That’s stronger, but still not enough. Add more gears.' : ''); else if (!s.volts) R.flag('gearHint', ''); } };
  },
  servo(p, R) { // first guess, then add a sensor and let a small controller do the work
    const m = () => R.motor.sim, tries = h('ol.tries'), run = h('button.btn.primary', { onclick: () => { const g = [0.72, 1.24, 0.86, 1.13][n++ % 4]; m().runFor(1.75, g); busy = true; run.disabled = true; R.flag('servoHint', ''); } }, 'Run for 1.75 seconds'), add = h('button.btn', { hidden: true, onclick: () => { m().angle = 0; m().useSensor(true); R.flag('sensed'); R.flag('servoHint', 'Now it can read its own angle. Watch it stop at the mark.'); blind.hidden = true; loop.hidden = false; R.sound.wake(2); R.pieces.show([{ type: 'note', key: 'sensor', motor: 'sensor', tag: [110, -70], title: 'Angle sensor', text: 'Reads where the joint is.' }, { type: 'note', key: 'board', motor: 'board', tag: [-60, 90], title: 'Controller', text: 'Checks the angle and drives the motor.' }], { keep: true }); R.pieces.place(); } }, 'Add a sensor and a controller'); let n = 0, busy = false, ways = 0, calm = 0;
    const is = h('b', '0°'), left = h('b', ''), what = h('b', ''), push = h('button.btn.primary', { onclick: () => { m().push(ways++ % 2 ? -1 : 1); R.flag('shoved'); calm = performance.now(); R.sound.thud(); } }, 'Push the lever'), row = (a, b) => h('div', h('dt', a), h('dd', b));
    const blind = h('div', tries, h('div.acts', run, add)), loop = h('div', { hidden: true }, h('dl.pairs', row('Goal', h('b', '90°')), row('Sensor says', is), row('Still to go', left), row('So the motor gets', what)), h('div.acts', push));
    return { el: h('div', blind, loop), at: anchor(p, R), frame: () => { const q = m(), a = Math.round(q.angle * deg), d = 90 - a; if (busy && q.burst <= 0) { busy = false; run.disabled = false; tries.append(h('li', h('span', `Try ${n}`), h('b', a + '°'), h('small', a < 90 ? 'too short' : 'too far'))); while (tries.children.length > 3) tries.firstChild.remove(); R.sound.oops(); if (n >= 2) { add.hidden = false; add.classList.add('primary'); run.classList.remove('primary'); R.flag('servoHint', 'You ran it for the same time, but it stopped in a different place. The motor can’t tell where it is.'); } R.pieces.place(); }
      if (!q.sensor) return; is.textContent = a + '°'; left.textContent = (d > 0 ? '+' : '') + d + '°'; what.textContent = Math.abs(d) < 2 ? 'nothing. Stop.' : d > 0 ? 'forward' : 'backward'; push.disabled = Math.abs(d) >= 3; if (Math.abs(d) < 2) { if (R.flags.shoved && performance.now() - calm > 1200) R.flag('returned'); else if (!R.flags.shoved) R.flag('servoHint', 'It stopped by itself. Now push it past the mark.'); } else if (R.flags.shoved) R.flag('servoHint', d < 0 ? 'Too far, so the motor runs backward.' : 'Too low, so the motor runs forward.'); } };
  },
  block(p, R) { // four parts, one box
    const M = () => R.motor, go = h('button.btn.primary', { onclick: () => { M().packTo = 1; go.disabled = true; R.pieces.drop('p1'); R.pieces.drop('p2'); R.pieces.drop('p3'); R.pieces.drop('p4'); R.sound.tick(); } }, 'Put them in one box'), s = slider({ label: 'Go to', min: 0, max: 130, step: 5, value: 0, unit: '°', oninput: (v) => { M().sim.goal = v / deg; } }), is = h('b', '0°'), ask = h('div', { hidden: true }, s, h('p.now', 'It’s at ', is)); let done = false;
    const acts = h('div.acts', go); return { el: h('div', acts, ask), at: anchor(p, R), frame: () => { const m = M(); if (m.pack >= 1 && !done) { done = true; acts.hidden = true; ask.hidden = false; R.sound.thud(); R.flag('packed'); R.pieces.place(); } const a = Math.round(m.sim.angle * deg); is.textContent = a + '°'; if (done && m.sim.goal > 0.6 && Math.abs(m.sim.left) < 0.05) R.flag('asked'); } };
  },
  byhand(p, R) { // two angles, one place: harder than it looks
    const far = h('b', ''), show = h('button.btn', { hidden: true, onclick: () => R.showReach() }, 'Show me'), K = armKeys(R, (dt) => (moved += dt)), t0 = performance.now(); let moved = 0;
    return { el: h('div', K.el, h('p.now', 'Distance to go ', far), h('div.acts', show)), at: () => R.joint(2), off: K.off, frame: () => { K.frame(); const s = R.arm.sim, a = s.site().p, b = R.lightAt; if (!b) return; const d = Math.hypot(a[0] - b[0], a[2] - b[2]) * 100; far.textContent = d.toFixed(1) + ' cm'; if (R.finished) { if (!show.hidden) { show.hidden = true; R.pieces.place(); } } else if (show.hidden && (moved > 5 || performance.now() - t0 > 20000)) { show.hidden = false; R.pieces.place(); } if ((moved || R.flags.shown) && d < 1.8 && s.joints.every((q, i) => Math.abs(q - s.target[i]) < 0.06)) R.flag('there'); } };
  },
  reach(p, R) { // the place goes in, the angles come out
    const place = h('b', ''), out = ['Base', 'Shoulder', 'Elbow', 'Wrist'].map((t) => [t, h('b', '')]);
    return { el: h('div', h('h3', 'You choose the place'), h('p.now', place), h('div.then', icon('arrow')), h('h3', 'The computer finds the angles'), h('dl.pairs', out.map(([t, b]) => h('div', h('dt', t), h('dd', b))))), at: () => R.ballAt, frame: () => { const b = R.ballAt, s = R.arm.sim; if (!b) return; const y = Math.round(b[1] * 100); place.textContent = `${Math.round(b[0] * 100)} cm forward, ${Math.abs(y)} cm ${y < 0 ? 'right' : 'left'}`; out.forEach(([, e], i) => (e.textContent = Math.round(s.target[i] * deg) + '°')); } };
  },
  solver(p, R) { // how a computer finds the bends: your own arm first, then a game of warmer and colder played by the real solver, one guess at a time
    const you = ownArm(), word = h('b', ''), far = h('span', ''), mark = h('i'), again = h('button.btn', { hidden: true, onclick: () => R.startGuess() }, 'Play it again'), won = () => !!R.guess?.done, found = () => R.guess && R.guess.i === R.guess.list.length - 1;
    const names = [['Shoulder', 'shoulder_lift', [-120, -40]], ['Elbow', 'elbow_flex', [-90, -64]], ['Wrist', 'wrist_flex', [120, -50]]], tags = (on) => (on && innerWidth > 900 ? R.pieces.show(names.map(([title, part, tag]) => ({ type: 'note', key: 'its-' + part, part, title, tag })), { keep: true }) : names.forEach(([, part]) => R.pieces?.drop('its-' + part)));
    const g = guide(R, [
      { t: 'Start with your own arm', text: 'Touch your nose. You thought about your nose, not your elbow. Your arm worked out the bending by itself.', pic: you.el, on: () => { tags(false); R.showBones(false); }, next: 'And a robot?' },
      { t: 'A robot has to work it out', text: 'It has a shoulder, an elbow and a wrist too. But you can only tell each motor how far to bend. So how far should each one go to reach the blue light?', pic: rows(['Shoulder', '?'], ['Elbow', '?'], ['Wrist', '?']), on: () => { R.showBones(); tags(true); }, next: 'Find out' },
      { t: 'It plays warmer, colder', text: () => (found() ? 'Found it. Guessing was safe, because only the thick line moved. Now the real arm goes there, in one smooth move.' : 'It imagines bending each joint a little. Is the hand closer to the blue light? Then it keeps that bend and tries again. The real arm waits.'), pic: h('div', h('div.warm', h('div', word, far), h('p', mark), h('div', h('span', 'Cold'), h('span', 'Hot'))), h('div.acts', again)), on: () => { tags(false); R.startGuess(); }, act: () => R.nextGuess(), actLabel: 'Guess again', busy: found, ready: won, next: 'What if it’s too far?' },
      { t: 'Too far is too far', text: 'Now the blue light is further away than the arm is long. No bend can reach it, like a shelf that’s too high for you. So the computer says no, and the arm stays still.', on: () => R.tooFar(), next: 'What is this called?' },
    ]);
    return { wide: true, el: g.el, frame: () => { g.frame(); if (g.at() === 0) you.frame(); const q = R.guess; if (!q || g.at() !== 2) return; const d = q.list[q.i].miss * 100, t = found() ? 'Found it!' : d > 8 ? 'Cold' : d > 4 ? 'Warmer' : d > 1 ? 'Hot' : 'Very hot'; if (word.textContent !== t) { word.textContent = t; far.textContent = found() ? '' : d < 1 ? 'less than 1 cm away' : `${Math.round(d)} cm away`; mark.style.left = `${Math.max(3, Math.min(97, 100 - d * 9))}%`; } if (again.hidden === won()) { again.hidden = !won(); R.pieces.place(); } } };
  },
  classic(p, R) { // the learner builds a classical program in four presses, and each press adds something to the scene
    const s = R.arm.sim, spots = ['Above the cube', 'At the cube', 'Above the circle', 'In the circle'].map((t) => h('li', t)), names = ['Base', 'Shoulder', 'Elbow', 'Wrist'], which = h('b', ''), ang = names.map(() => h('b', '')), goal = names.map(() => h('b', '')), says = names.map(() => h('b', '')), run = h('button.btn', { onclick: () => R.runPlan() }, 'Run it again'); let t0 = 0;
    const g = guide(R, [
      { t: 'Choose the places', tag: 'Waypoints', text: 'A person marks where the hand should go. Look for the four numbers on the table.', pic: h('ol.recipe', spots), on: () => R.planStage(0), next: 'Find the bends' },
      { t: 'Find the bends', tag: 'Inverse kinematics', text: 'The computer plays warmer, colder for each number, and finds how far to bend each joint. No motor has moved yet.', pic: h('dl.pairs', h('div', h('dt', 'Place'), h('dd', which)), names.map((x, i) => h('div', h('dt', x), h('dd', ang[i])))), on: () => { R.planStage(1); t0 = performance.now(); }, next: 'Join them up' },
      { t: 'Join them into a path', tag: 'Trajectory', text: 'Each dot is where the hand should be at one moment. Close dots mean slow, so the arm starts and stops gently.', on: () => R.planStage(2), next: 'Run it' },
      { t: 'The motors follow', tag: 'Control loop', text: 'Each motor chases its goal and checks its own sensor. It’s the loop you built earlier.', pic: h('div', h('div.angles', h('span'), h('span', 'Goal'), h('span', 'Sensor'), names.map((x, i) => [h('b', x), goal[i], says[i]])), h('div.acts', run)), on: () => R.runPlan() },
    ], () => {});
    return { wide: true, el: g.el, frame: () => { g.frame(); const at = g.at(); if (at === 1) { const k = ((performance.now() - t0) / 1500 | 0) % 4; if (which.textContent !== `${k + 1} of 4`) { which.textContent = `${k + 1} of 4`; R.pointAt(k); ang.forEach((e, i) => (e.textContent = Math.round(R.plan.q[k][i] * deg) + '°')); } } else which.textContent = ''; if (at === 3) { goal.forEach((e, i) => (e.textContent = Math.round(s.target[i] * deg) + '°')); says.forEach((e, i) => (e.textContent = Math.round(s.joints[i] * deg) + '°')); run.disabled = !!s.program; } } };
  },
  recipe(p, R) {
    const steps = ['Go above 25 cm forward, 12 cm left', 'Lower the hand', 'Close the fingers', 'Lift'], li = steps.map((t) => h('li', t)), run = h('button.btn.primary', { onclick: () => R.runRecipe() }, 'Run it'), mv = h('button.btn', { onclick: () => R.moveRed() }, 'Move the red cube');
    return { el: h('div', h('h3', 'Pick up the red cube'), h('ol.recipe', li), h('div.acts', run, mv)), at: () => R.cube('red'), frame: () => { const k = R.arm.sim.program?.i ?? -1; li.forEach((e, i) => e.classList.toggle('on', i === k)); run.disabled = k >= 0; mv.disabled = k >= 0; } };
  },
  brain(p, R) { // the short agent card: steps while it works, then only the result, so it never outgrows its place
    const text = h('p', p.text), log = h('ol.agent-log', { 'aria-live': 'polite' }); R.agentClear = () => { log.replaceChildren(); text.hidden = true; };
    R.agentLog = (t, kind = '') => { if (kind === 'you') return; if (kind === 'end' || kind === 'bad') log.replaceChildren(); log.lastElementChild?.classList.remove('live'); log.append(h('li' + (kind ? '.' + kind : '.live'), t)); while (log.children.length > 4) log.firstChild.remove(); };
    return { el: h('div', h('h3', p.title), text, log, h('div.acts', p.actions.map((a) => R.button(a, true)))) };
  },
  agent(p, R) { // what an AI is doing with the arm, as it happens
    const local = R.S.local, log = h('ol.agent-log', { 'aria-live': 'polite' }), empty = h('p', local ? 'In your chat, say: “Stack all three cubes in the circle.” Or watch a real run first.' : 'Watch a real run. The commands were recorded, and the arm carries them out again here.'); R.agentLog = (t, kind = '') => { empty.hidden = true; log.lastElementChild?.classList.remove('live'); log.append(h('li' + (kind ? '.' + kind : '.live'), t)); while (log.children.length > 7) log.firstChild.remove(); }; R.agentClear = () => log.replaceChildren();
    return { wide: true, el: h('div', empty, log, h('div.goals', h('button.btn.primary', { onclick: () => R.recorded().catch((e) => R.note(e.message)) }, 'Watch a real run'), !local && h('a.opt', { href: '#/ai' }, 'Do it with your own AI'))) };
  },
  choice(p, R) {
    const fb = h('p.fb', { role: 'status' }), bs = p.options.map((o, i) => h('button.opt', { onclick: () => { const ok = i === p.answer; bs.forEach((b) => b.classList.remove('ok', 'no')); bs[i].classList.add(ok ? 'ok' : 'no'); fb.textContent = o.why || (ok ? 'Yes.' : 'Not quite. Try another.'); R.answered(ok, p); } }, o.label || o));
    return { el: h('div', h('h3', p.question), h('div.opts', bs), fb), at: anchor(p, R) };
  },
  bars(p) { const top = p.max || Math.max(...p.bars.map((b) => b.value), 1); return { el: h('div', h('h3', p.title), h('div.bars', p.bars.map((b) => h('div', h('span', b.label), h('i', h('u', { style: `width:${Math.max(1.5, (100 * b.value) / top)}%` })), h('b', b.value + (p.unit || ''))))), p.text && h('p', p.text)) }; },
  buttons(p, R) { return { bare: !p.title && !p.text, el: h('div', p.title && h('h3', p.title), p.text && h('p', p.text), h('div.acts', p.actions.map((a, i) => R.button(a, i === 0)))), at: p.part || p.cube ? anchor(p, R) : null }; },
  apart(p, R) { const s = slider({ label: 'Pull apart', min: 0, max: 100, value: 0, unit: '%', oninput: (v) => { R.pull(v / 100); if (v > 60) R.flag('apart'); } }); return { el: h('div', p.title && h('h3', p.title), p.text && h('p', p.text), s), off: () => R.pull(0) }; },
  score(p, R) {
    const count = p.tries || 10, out = h('div.dots10');
    const t = h('p', { role: 'status' }, p.text || (p.predict ? 'Make a guess before you run the test.' : 'One try can be luck. Ten tries say more.'));
    const prediction = p.predict && slider({ label: 'Your guess', min: 0, max: count, value: Math.round(count / 2), unit: ' / ' + count, oninput() {} });
    const b = h('button.btn.primary', { onclick: async () => {
      const guess = prediction && prediction.get();
      b.disabled = true;
      if (prediction) prediction.inert = true;
      out.replaceChildren(); t.textContent = 'Running new trials…';
      try {
        const r = await R.testModel({ tries: count }, (ok, i) => {
          out.append(h('i' + (ok ? '.ok' : '')));
          t.textContent = `${i + 1} of ${count} trials complete`;
        });
        const comparison = prediction ? (guess === r.successes ? 'You got it exactly. ' : `You predicted ${guess}. `) : '';
        t.textContent = `${comparison}${r.successes} of ${r.trials} worked. The estimated range is ${r.likely_range_pct[0]}% to ${r.likely_range_pct[1]}%.`;
      } catch (e) { t.textContent = e.message; }
      b.disabled = false;
      if (prediction) prediction.inert = false;
      b.textContent = 'Test again';
    } }, `Test it ${count} times`);
    return { el: h('div', h('h3', p.title || 'How good is it?'), prediction, t, out, b) };
  },
  links(p) { return { el: h('div', h('h3', p.title), h('div.links', p.links.map((l) => h('a', { href: l.url, ...(l.url[0] !== '#' && { target: '_blank', rel: 'noopener' }) }, h('span', h('b', l.title), h('small', l.text)), icon(l.url[0] === '#' ? 'arrow' : 'out'))))) }; },
};
const anchor = (p, R) => (p.motor ? () => R.motor?.at(p.motor) : p.duck ? () => R.duckPart(p.duck) : p.part && PARTS[p.part] ? () => R.joint(PARTS[p.part].n) : p.cube ? () => R.cube(p.cube) : null);
export const TYPES = Object.keys(KIND);
/** Things to look at, not to press. They sit on the right, beside the picture. */
const VIEWS = ['camera', 'clip', 'flow'];

export class Pieces {
  constructor(host, R) { this.host = host; this.R = R; this.live = []; this.svg = document.createElementNS(SVG, 'svg'); this.svg.setAttribute('class', 'threads'); this.svg.setAttribute('aria-hidden', 'true'); this.box = h('div.pieces'); host.append(this.svg, this.box); this.ro = new ResizeObserver(() => this.place()); this.ro.observe(host); if (R.foot) this.ro.observe(R.foot); }
  /** Swap the screen. Pieces with the same key stay where they are, so the screen changes rather than reloads. */
  show(specs, { keep = false } = {}) {
    const old = new Map(this.live.map((p) => [p.key, p])), next = keep ? [...this.live] : []; let fresh = 0;
    for (const s of specs) {
      const key = s.key || s.type + (s.what || s.part || s.camera || s.title || s.question || ''); if (next.some((p) => p.key === key)) continue; if (old.has(key)) { next.push(old.get(key)); continue; }
      const k = KIND[s.type]; if (!k) throw new Error(`Unknown piece "${s.type}". Use: ${TYPES.join(', ')}.`); const p = k(s, this.R); p.key = key; p.spec = s; p.card = h('section.piece' + (p.wide ? '.wide' : '') + (p.bare ? '.bare' : '') + (s.type === 'note' ? '.info' : ''), { style: `--d:${fresh * 90}ms` }, p.el); if (s.closable) p.card.append(h('button.x', { 'aria-label': 'Close', onclick: () => this.drop(key) }, icon('close')));
      this.box.append(p.card); this.ro.observe(p.card); if (p.at) { p.line = document.createElementNS(SVG, 'path'); p.dot = document.createElementNS(SVG, 'circle'); p.dot.setAttribute('r', 4.5); this.svg.append(p.line, p.dot); } this.R.sound.pop(fresh++); next.push(p);
    }
    for (const p of this.live) if (!next.includes(p)) this.leave(p); this.live = next; this.place();
  }
  leave(p) { p.off?.(); p.line?.remove(); p.dot?.remove(); this.ro.unobserve(p.card); p.card.inert = true; p.card.classList.add('gone'); setTimeout(() => p.card.remove(), 260); }
  drop(key) { const p = this.live.find((x) => x.key === key); if (p) { this.leave(p); this.live = this.live.filter((x) => x !== p); this.place(); } }
  /** One rule for every step. Left is the guide: title, one instruction, then everything you can press or read, in order.
   * The rest is the picture: name tags on the parts, and what the cameras see on the right. Nothing to press there. */
  place() {
    const W = this.host.clientWidth, H = this.host.clientHeight, foot = this.R.foot, ask = this.R.asks?.(), wideRoom = W > 900; foot?.classList.toggle('docked', !!ask && wideRoom); this.host.classList.remove('tight');
    if (!W || !wideRoom) { for (const p of this.live) { p.card.style.transform = ''; p.card.classList.remove('tag', 'away', 'step-card'); } if (foot) foot.style.transform = ''; return; }
    for (const p of this.live) { p.role = p.spec.type === 'note' && p.spec.tag ? 'tag' : VIEWS.includes(p.spec.type) ? 'view' : 'dock'; p.card.classList.toggle('tag', p.role === 'tag'); p.card.classList.toggle('step-card', p.role === 'dock'); p.card.classList.remove('away'); }
    const top = 84, bot = H - 28, gap = 14, L = this.live.filter((p) => p.role === 'dock'), R = this.live.filter((p) => p.role === 'view'), start = () => { const c = this.R.caption.getBoundingClientRect(), t = this.host.getBoundingClientRect().top; return Math.max(top, c.bottom - t + 18); }, size = () => { for (const p of this.live) { p.w = p.card.offsetWidth; p.h = p.card.offsetHeight; } }, need = () => L.reduce((t, p) => t + p.h + gap, ask && foot.offsetHeight ? foot.offsetHeight + gap : 0) - gap;
    size(); let y = start(); if (y + need() > bot) { this.host.classList.add('tight'); size(); y = start(); }
    if (ask) { foot.style.transform = `translate(32px, ${Math.round(y)}px)`; if (foot.offsetHeight) y += foot.offsetHeight + gap; } else if (foot) foot.style.transform = '';
    L.forEach((p, i) => { if (y + p.h > bot && (i || this.R.finished)) { if (this.R.finished && !this.R.composed) p.card.classList.add('away'); else R.push(p); return; } p.x = 32; p.y = Math.round(y); y += p.h + gap; });
    let v = top; for (const p of R) { p.x = W - p.w - 28; p.y = v; v += p.h + gap; } for (const p of [...L, ...R]) if (p.x !== undefined) p.card.style.transform = `translate(${p.x}px, ${p.y}px)`;
    this.edge = [32 + 340 + 16, R.length ? Math.min(...R.map((p) => p.x)) - 12 : W - 12]; if (!this.R.introOn) this.R.stage.centre((this.edge[0] - (W - this.edge[1])) / 2 / W);
  }
  frame() {
    const hr = this.host.getBoundingClientRect(), narrow = hr.width <= 900;
    for (const p of this.live) {
      p.frame?.(); if (!p.at) continue; const a = !narrow && (p.role === 'tag' || p.spec.type === 'note') && p.at(), s = a && this.R.stage.screen(a); p.line.style.opacity = p.dot.style.opacity = s && p.w ? '' : 0; if (!s || !p.w) continue;
      const x = s[0] - hr.left, y = s[1] - hr.top; if (p.role === 'tag') { const [dx, dy] = p.spec.tag; p.x = Math.max(this.edge[0], Math.min(this.edge[1] - p.w, x + dx - p.w / 2)); p.y = Math.max(76, y + dy - p.h / 2); p.card.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; }
      const ex = Math.max(p.x + 10, Math.min(p.x + p.w - 10, x)), ey = y < p.y ? p.y : y > p.y + p.h ? p.y + p.h : y, sx = ey === y ? (x < p.x ? p.x : p.x + p.w) : ex; p.line.setAttribute('d', `M${sx} ${ey}L${x} ${y}`); p.dot.setAttribute('cx', x); p.dot.setAttribute('cy', y);
    }
  }
  off() { this.ro.disconnect(); this.live.forEach((p) => p.off?.()); this.svg.remove(); this.box.remove(); }
}
