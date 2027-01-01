// The recorded run, explained while you scroll. First the camera moves in on what happens, then the window opens into layers to show how.
import { h } from './ui.js';
const W = 1280, H = 680, STEP = 0.8, mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ease = (t) => t * t * (3 - 2 * t);
/** Places in the recording, as parts of the whole picture: centre x, centre y, width, height. */
const SEE = { all: [0.5, 0.5, 1, 1], paste: [0.865, 0.8, 0.27, 0.3], allow: [0.863, 0.74, 0.27, 0.42], look: [0.475, 0.65, 0.39, 0.44], duck: [0.5, 0.65, 0.39, 0.44], arm: [0.44, 0.6, 0.33, 0.42], tell: [0.865, 0.55, 0.27, 0.62] };
/** `seg`: the seconds of the clip that play. `ring`: what to point at. `on`: how clearly each lifted layer shows (chat, order, motors). */
const BEATS = [
  { see: 'all', seg: [0, 37.1], cap: true },
  { see: 'paste', seg: [1.4, 3.2], ring: [0.865, 0.795, 0.262, 0.272], t: 'You paste one message.', p: 'It says what you want: the strawberry in the bowl. It also tells your AI how to open the robots on your computer.' },
  { see: 'allow', seg: [6.4, 7.7], ring: [0.863, 0.903, 0.234, 0.04], t: 'It asks you first.', p: 'Codex wants to download the robots and open the garden. It waits until you say yes.' },
  { see: 'look', seg: [11, 13], ring: [0.592, 0.618, 0.03, 0.05], t: 'It looks around.', p: 'The strawberry is too far away for the arm. But it is small enough for the duck’s beak.' },
  { see: 'duck', seg: [13.5, 27.6], t: 'The duck goes to get it.', p: 'It walks over, lines up its beak, picks up the strawberry and carries it back to the arm.' },
  { see: 'arm', seg: [28.4, 32], t: 'The arm finishes the job.', p: 'It picks up the strawberry and puts it in the bowl.' },
  { see: 'tell', seg: [32.8, 37.1], t: 'It tells you how it went.', p: 'In plain words, with three ideas for what to do next.' },
  { how: 1, on: [1, 0, 0], lit: 'chat', seg: [13.5, 31], t: 'So how do words move a robot?', p: 'Your AI can’t touch the robots. The page gives it two things: a list of what is there, and short orders it can send.' },
  { how: 1, on: [0, 0, 0], lit: 'list', seg: [11, 12.9], t: 'First, it gets a list.', p: 'Every object, how far away it is, and who can pick it up. That is why it sent the duck.', note: 'Real values from this run.' },
  { how: 1, on: [0.05, 1, 0], lit: 'order', seg: [13.5, 31], t: 'It writes a short order.', p: 'It says what to do, not how to move each leg.', note: 'The real order from this run.' },
  { how: 1, on: [0, 0.05, 1], lit: 'motors', seg: [13.5, 31], t: 'The robots work out the movement.', p: 'A small brain in the duck sets its 14 motors, 50 times a second. The arm’s software works out how far each of its 6 motors should turn.', note: 'The moving bars are a drawing.' },
  { how: 1, on: [0, 0, 0.08], lit: 'world', seg: [13.5, 31], t: 'Then physics decides.', p: 'Weight, balance and grip are all worked out as it runs. The strawberry can slip. The duck can fall.' },
  { how: 1, on: [1, 1, 1], lit: 'back', seg: [13.5, 31], t: 'And the answer comes back.', p: 'Your AI hears if it worked, tells you, and picks the next move. Here the simulator says where everything is. A real robot needs cameras for that.' },
  { see: 'all', seg: [0, 37.1], end: true },
];
const UP = { chat: 800, order: 500, motors: 240 }, HOW = BEATS.findIndex((b) => b.how), LAST = BEATS.length - 1;
export const CAPTION = 'A real run of Codex inside VS Code, recorded on 2 January 2027. It plays 3 times faster, and the wait before “Allow” is cut. Wander was still called Free play. The robots are simulated.';
const LABEL = 'The message is pasted in Codex, on the right. On the left, the duck brings a strawberry to the arm, and the arm puts it in a bowl.';
/** Words beside the picture when there is room, under it on a phone held upright. The style sheet uses the same rule. */
const sideways = (w, hh) => w > 900 || w / hh > 1.25;
const clip = (small) => `/media/codex-run${small ? '' : '-large'}.mp4`;

/** For people who asked for less motion: the same words, no camera. */
function calm() {
  const v = h('video', { src: clip(true), poster: '/media/codex-run.jpg', controls: true, playsinline: true, preload: 'metadata', 'aria-label': LABEL }); v.muted = true;
  const part = (title, list) => [h('h2', title), h('ol', list.map((b) => h('li', h('h3', b.t), h('p', b.p))))];
  return h('section.film-calm', h('figure', v, h('figcaption', CAPTION)), part('What happens', BEATS.filter((b) => b.t && !b.how)), part('How it works', BEATS.filter((b) => b.how)));
}

export function film() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return calm();
  const video = h('video', { poster: '/media/codex-run.jpg', playsinline: true, loop: true, preload: 'auto', 'aria-label': LABEL }); video.muted = true;
  const chat = h('canvas.fl-chat', { width: 684, height: 807, 'aria-hidden': 'true' }), ring = h('i.fl-ring'), shade = h('i.fl-shade');
  const order = h('div.fl-card.fl-order', { 'aria-hidden': 'true' }, h('code', h('b', 'lab_duck'), ' do=bring object=strawberry_10'), h('code', 'then ', h('b', 'lab_arm'), ' object=strawberry_10 to=bowl_11'));
  const bars = (n) => Array.from({ length: n }, () => h('i')), duckBars = bars(14), armBars = bars(6);
  const motors = h('div.fl-card.fl-motors', { 'aria-hidden': 'true' }, h('div', h('b', 'Duck, 14 motors'), h('span', duckBars)), h('div', h('b', 'Arm, 6 motors'), h('span', armBars)));
  const tag = (name, far, yes, x, y, side) => Object.assign(h(`div.fl-tag.${side}`, h('b', name), h('span', `${far} cm from the arm`), yes.map(([t, ok]) => h(ok ? 'span.ok' : 'span.no', t))), { style: `left:${x}px;top:${y}px` });
  const tags = [tag('Strawberry', 73, [['Arm can’t reach it', 0], ['Fits the duck’s beak', 1]], 758, 412, 'up'), tag('Bowl', 27, [['Arm can reach it', 1]], 566, 530, 'down')];
  const beads = Array.from({ length: 5 }, () => h('i.fl-bead')), scene = h('div.fl-scene', { 'aria-hidden': 'true' }, motors, order, chat, beads, tags);
  scene.prepend(video, shade, ring); scene.removeAttribute('aria-hidden');
  const words = BEATS.map((b) => b.cap ? h('div.fl-words.first', h('p.fl-go', 'Scroll to see what happens, and how'), h('p.fl-cap', CAPTION)) : b.t ? h('div.fl-words', h('h2', b.t), h('p', b.p), b.note ? h('p.fl-cap', b.note) : null) : null);
  const go = (i) => scrollTo({ top: root.getBoundingClientRect().top + scrollY + (i + 0.05) * STEP * innerHeight, behavior: 'smooth' });
  const tabs = [[1, 'What happens'], [HOW, 'How it works']].map(([i, t]) => h('button', { onclick: () => go(i) }, t, h('i')));
  const nav = h('nav.fl-nav', { 'aria-label': 'Parts of the explanation' }, tabs), view = h('div.fl-view', scene, h('i.fl-scrim'), words, nav), root = h('section.film', { 'aria-label': 'How it works' }, view);
  root.style.height = `${(LAST * STEP + 1.08) * 100}vh`;

  // The clip is fetched whole, so jumping to any second is instant on every host.
  let ready = false, link = null; const small = innerWidth < 700;
  fetch(clip(small)).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then((b) => { if (!root.isConnected) return; link = URL.createObjectURL(b); video.src = link; ready = true; video.play().catch(() => {}); }).catch(() => { video.src = clip(small); ready = true; });

  // One camera per beat: the point it looks at (x, y, height above the window), where that lands on the screen, how close, and the tilt.
  const pose = (b, w, hh) => {
    const wide = sideways(w, hh), top = 60, flat = { z: 0, rx: 0, rz: 0, dim: 1, lift: 0, on: [1, 0, 0] };
    if (b.how) {
      const base = { ax: wide ? w * 0.69 : w / 2, ay: wide ? top + (hh - top) / 2 : hh * 0.33, dim: 1, lift: 1, on: b.on }, near = wide ? Math.min(w * 0.52 / 680, 1.3) : w * 0.9 / 680;
      if (b.lit === 'order' || b.lit === 'motors') return { ...base, x: -90, y: b.lit === 'order' ? -80 : -40, z: b.lit === 'order' ? UP.order : UP.motors, s: b.lit === 'order' ? near * 0.89 : near, rx: 36, rz: -11 };
      if (b.lit === 'list') return { ...base, ax: wide ? w * 0.755 : w / 2, x: 30, y: 70, z: 0, s: near * (wide ? 0.95 : 0.8), rx: 34, rz: -9 };
      if (b.lit === 'world') return { ...base, ax: wide ? w * 0.75 : w / 2, x: 10, y: 70, z: 0, s: near * (wide ? 0.78 : 0.85), rx: 40, rz: -13 };
      return { ...base, x: -20, y: 20, z: 300, s: wide ? Math.min(w * 0.5 / W, hh / 1640) : Math.min(w * 0.94 / W, hh / 2500), rx: 54, rz: -26 };
    }
    if (b.see === 'all') { const s = Math.min(w * 0.94, 1175, (hh - top - 130) * W / H) / W; return { ...flat, x: 0, y: 0, ax: w / 2, ay: b.end ? hh - H * s / 2 - 28 : top + 16 + H * s / 2, s, dim: 0 }; }
    const [cx, cy, cw, ch] = SEE[b.see], aw = wide ? w * 0.56 : w * 0.94, ah = wide ? hh - top - 90 : hh * 0.5;
    return { ...flat, x: (cx - 0.5) * W, y: (cy - 0.5) * H, ax: wide ? w * 0.68 : w / 2, ay: wide ? top + (hh - top) / 2 : top + ah / 2 + 10, s: Math.min(aw / (cw * W), ah / (ch * H), 2.4) };
  };
  const between = (a, b, t) => Object.fromEntries(Object.keys(b).map((k) => [k, Array.isArray(b[k]) ? b[k].map((v, i) => mix(a[k][i], v, t)) : mix(a[k], b[k], t)]));
  const aim = (p, w, hh) => { // put the point the camera looks at exactly where it should land
    const q = Math.PI / 180, cz = Math.cos(p.rz * q), sz = Math.sin(p.rz * q), cx = Math.cos(p.rx * q), sx = Math.sin(p.rx * q), x = p.x * cz - p.y * sz, y = p.x * sz + p.y * cz;
    return `translate3d(${p.ax - w / 2 - p.s * x}px,${p.ay - hh / 2 - p.s * (y * cx - p.z * sx)}px,${-p.s * (y * sx + p.z * cx)}px) scale3d(${p.s},${p.s},${p.s}) rotateX(${p.rx}deg) rotateZ(${p.rz}deg)`;
  };
  let at = null, now = -1, last = 0; const pen = chat.getContext('2d');
  const show = (i) => {
    now = i; const b = BEATS[i]; words.forEach((el, k) => el?.classList.toggle('on', k === i)); view.dataset.lit = b.lit || ''; view.classList.toggle('how', !!b.how);
    ring.style.opacity = b.ring ? 1 : 0; if (b.ring) { const [x, y, w, hh] = b.ring; Object.assign(ring.style, { left: `${(x - w / 2) * 100}%`, top: `${(y - hh / 2) * 100}%`, width: `${w * 100}%`, height: `${hh * 100}%` }); }
    tabs.forEach((t, k) => t.toggleAttribute('aria-current', i > 0 && i < LAST && (k === 1) === !!b.how)); nav.classList.toggle('on', i > 0 && i < LAST);
    if (ready && (video.currentTime < b.seg[0] || video.currentTime > b.seg[1])) video.currentTime = b.seg[0];
  };
  const frame = (t) => {
    if (!root.isConnected) { if (link) URL.revokeObjectURL(link); document.body.classList.remove('dark'); return; }
    requestAnimationFrame(frame); const dt = Math.min(0.1, (t - last) / 1000); last = t;
    const box = root.getBoundingClientRect(), hh = innerHeight, w = view.clientWidth, near = box.top < hh && box.bottom > 0;
    if (!near) { if (!video.paused) video.pause(); document.body.classList.remove('dark'); return; } if (ready && video.paused) video.play().catch(() => {});
    const want = clamp(-box.top / (STEP * hh), 0, LAST); at = at === null ? want : Math.abs(want - at) < 0.0005 ? want : mix(at, want, 1 - Math.exp(-dt * 10));
    const i = Math.min(LAST - 1, Math.floor(at)), f = at - i, hold = i ? 0.5 : 0.12, k = ease(clamp((f - hold) / (1 - hold))), p = between(pose(BEATS[i], w, hh), pose(BEATS[i + 1], w, hh), k), active = f > (i ? 0.72 : 0.6) ? i + 1 : i;
    if (active !== now) show(active); const seg = BEATS[now].seg; if (ready && !video.seeking && (video.currentTime > seg[1] || video.currentTime < seg[0] - 0.3)) video.currentTime = seg[0];
    scene.style.transform = aim(p, w, hh); scene.style.setProperty('--line', `${3 / p.s}px`);
    view.style.setProperty('--dim', p.dim); document.body.classList.toggle('dark', p.dim > 0.5 && box.top < 30 && box.bottom > 60);
    const a = p.lift, [o, b, c] = p.on, lay = a > 0.002; scene.classList.toggle('open', lay); shade.style.opacity = clamp(a * 2);
    if (lay) {
      if (video.readyState > 1) pen.drawImage(video, video.videoWidth * 0.733, video.videoHeight * 0.36, video.videoWidth * 0.267, video.videoHeight * 0.593, 0, 0, 684, 807);
      chat.style.transform = `translate3d(${-470 * a}px,${-90 * a}px,${UP.chat * a}px)`; chat.style.opacity = o; order.style.transform = `translateZ(${UP.order * a}px)`; order.style.opacity = b; motors.style.transform = `translateZ(${UP.motors * a}px)`; motors.style.opacity = c;
      if (c > 0) { const s = t / 1000; duckBars.forEach((e, n) => (e.style.transform = `scaleY(${0.5 + 0.42 * Math.sin(s * 6 + n * 1.9) * Math.cos(s * 1.3 + n)})`)); armBars.forEach((e, n) => (e.style.transform = `scaleY(${0.5 + 0.4 * Math.sin(s * 1.1 + n * 1.4)})`)); }
      for (const e of tags) e.style.transform = `translate(-50%,${e.classList.contains('up') ? '-100%' : '0'}) translateZ(${e.classList.contains('up') ? 2 : 120}px) rotateZ(${-p.rz}deg) rotateX(${-p.rx}deg) scale(${(w > 900 ? 1 : 0.86) / p.s})`;
      const up = BEATS[now].lit === 'back', top = UP.chat; beads.forEach((e, n) => { const q = (t / 2600 + n / beads.length) % 1, z = (up ? q : 1 - q) * top; e.style.transform = `translate3d(0,0,${z}px) rotateZ(${-p.rz}deg) rotateX(${-p.rx}deg)`; e.style.opacity = a * (now > HOW + 1 ? 1 : 0) * Math.min(1, q * 6, (1 - q) * 6); });
    }
  };
  requestAnimationFrame((t) => { last = t; frame(t); });
  return root;
}
