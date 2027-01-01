// One pointer for the whole site, so there is never more than one thing asking for attention.
// A button asks for itself: after time to read, its own arrow moves a little. Nothing floats next to it.
// Keys, sliders, text boxes and things on the table can't do that, so they get a ring and one short word.
import { h, icon } from './ui.js'; import { TOUCH } from './journey.js';
const seen = (e) => e && !e.disabled && !e.closest('[hidden],.gone') && e.offsetParent !== null;

/** What each lesson wants next. `el` is a control, `p` a place on the table. Nothing means: just watch. */
const keys = (q) => ({ el: q('.armkeys')?.firstElementChild, say: TOUCH ? 'Move the arm' : 'Use arrow keys' });
const LESSONS = {
  wake: (R, b, q) => (TOUCH ? null : keys(q)), // on a phone the hand carries its own handle
  duck: (R, b) => (R.flags.pushed && R.duckView.world.sim.policyOn ? b('Switch off balance') : b('Push it')),
  inside: (R, b, q) => ({ el: q('input[type=range]'), say: 'Slide this' }),
  motor: (R, b) => { const v = R.motor.sim.volts, F = R.flags; return !R.motor.plugged ? b('Connect the battery') : (v < 0 && F.forward && !F.backward) || (v > 0 && F.backward && !F.forward) ? b('Turn the battery round') : null; }, // let it turn long enough to see it
  gears: (R, b) => { const m = R.motor.sim; return m.volts ? (R.flags.gearHint ? b(m.pairs ? 'Three pairs' : 'One pair') : null) : b('Power on'); },
  angle: (R, b) => (R.motor.sim.sensor ? (R.flags.shoved ? null : b('Push the lever')) : b('Add a sensor') || b('Run for')),
  actuator: (R, b, q) => (R.flags.packed ? { el: q('input[type=range]'), say: 'Slide this' } : b('Put them')),
  byhand: (R, b, q) => keys(q),
  reach: (R, b, q) => (TOUCH ? { p: R.ballAt, say: 'Drag the cube' } : keys(q)),
  how: (R, b, q) => ({ el: q('.guide>.acts .primary') }), classic: (R, b, q) => ({ el: q('.guide>.acts .primary') }), model: (R, b, q) => ({ el: q('.guide>.acts .primary') }),
  recipe: (R, b) => { const c = R.cube('red'); return R.flags.recipeWorked && (c[2] > 0.03 || Math.hypot(c[0] - 0.25, c[1] - 0.12) < 0.02) ? b('Move the red cube') : b('Run it'); },
  eyes: (R, b, q) => (TOUCH ? { p: R.cube('red'), say: 'Drag the cube' } : keys(q)),
  policy: (R, b) => { if (R.moves && R.cueMoves !== R.moves) R.cueUsed = true; const x = b('Go above red'); return R.cueUsed || !x ? null : { el: x.el.parentElement }; }, // the order is the puzzle, so it does not give that away
  amount: (R, b, q) => { const o = q('.opts'); return o ? { el: o } : R.job ? null : b('Record one here'); },
  run: (R) => { const t = R.input.value.trim(), sent = t && t === R.sent; if (R.pilot?.on || (sent && R.saying !== t)) return null; return t && !sent ? { el: R.sendB } : { el: R.input, say: R.flags.colors?.size ? 'Another colour' : 'Type here' }; },
  agent: (R, b, q) => (q('.agent-log')?.children.length ? null : b('Watch a real run')),
};
function wanted({ room: R, lab: L }) {
  if (R?.pieces && R.step && !R.introOn && !R.composed && !R.finished) {
    const box = R.pieces.box, q = (s) => [...box.querySelectorAll(s)].find(seen), b = (t) => { const el = [...box.querySelectorAll('button')].find((e) => e.textContent.startsWith(t) && seen(e)); return el && { el }; };
    const w = LESSONS[R.step.id]?.(R, b, q); return w && (w.p || seen(w.el)) ? { ...w, at: R.step.id } : null;
  }
  if (L?.w && !L.cueUsed) { const el = !L.tour && !L.copied && !L.building && L.guide?.querySelector('.agents-row'); return el && seen(el) ? { el, at: 'lab' } : null; }
  return null;
}

export class Cue {
  constructor(pages, screen) {
    Object.assign(this, { pages, screen, last: 0, key: '', since: 0 }); this.ring = h('i'); this.word = h('span'); this.pill = h('b', this.word, icon('arrow')); this.root = h('div.nextup', { 'aria-hidden': 'true' }, this.ring, this.pill); this.root.hidden = true; document.body.append(this.root);
    const act = (e) => { this.last = performance.now(); this.down = e.type === 'pointerdown'; const L = this.pages().lab; if (L?.w && e.type === 'pointerdown') L.cueUsed = true; };
    for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'input']) addEventListener(t, act, true); const go = () => { requestAnimationFrame(go); this.draw(); }; go();
  }
  /** The button that gently asks for itself, or nothing. */
  nudge(el) { if (el === this.asks) return; this.asks?.classList.remove('nudge'); this.asks = el; el?.classList.add('nudge'); }
  draw() {
    const pages = this.pages(), w = wanted(pages), now = performance.now(), key = w ? w.at + (w.say || w.el.textContent) : ''; if (key !== this.key) { this.key = key; this.since = now; }
    const soft = w && !w.say && !w.p, read = soft && w.el.closest('.guide') ? 5000 : 2500, off = soft && w.el.getBoundingClientRect().bottom > innerHeight - 4; // off: further down the page on a phone
    this.nudge(soft && !off && !this.down && now - this.since > read && now - this.last > 2500 ? w.el : null);
    const show = w && (!soft || off) && !this.down && now - this.since > 500 && now - this.last > 900; this.root.hidden = !show; if (!show) return;
    let r, side; const W = innerWidth, small = W <= 900, card = w.el?.closest('.piece,.foot.docked,.lab-guide'), slide = w.el?.type === 'range';
    if (w.p) { const s = this.screen([w.p[0], w.p[1], w.p[2]]); r = { left: s[0] - 24, top: s[1] - 24, width: 48, height: 48 }; side = 'top'; } else { r = w.el.getBoundingClientRect(); if (slide) { const f = (w.el.value - w.el.min) / (w.el.max - w.el.min), k = 26; r = { left: r.left + f * (r.width - k), top: r.top + r.height / 2 - k / 2, width: k, height: k }; } }
    const below = r.top + r.height > innerHeight - 4; if (r.top + r.height < 56) { this.root.hidden = true; return; } this.ring.hidden = below; this.pill.hidden = false; // on a phone the control can be further down the page
    const say = below ? 'Scroll down' : w.say; if (this.word.textContent !== say) this.word.textContent = say; const pw = this.pill.offsetWidth, ph = this.pill.offsetHeight, g = 14, cy = r.top + r.height / 2; let x, y;
    if (!side) { if (card && !small) side = card.getBoundingClientRect().left > W / 2 ? 'left' : 'right'; else if (small && !below) { const free = card && !slide && r.left + r.width + g + pw + 12 < W && !seen(w.el.nextElementSibling); side = free ? 'right' : 'bottom'; this.pill.hidden = !free && !slide; } else side = 'top'; }
    const edge = card && !small ? card.getBoundingClientRect() : r; // beside the whole card, so it never covers the next button
    if (side === 'left') { x = edge.left - g - pw; y = cy - ph / 2; } else if (side === 'right') { x = edge.left + edge.width + g; y = cy - ph / 2; } else { x = r.left + r.width / 2 - pw / 2; y = side === 'top' ? r.top - g - ph : r.top + r.height + g; }
    if (below) { side = 'top'; x = W / 2 - pw / 2; y = innerHeight - ph - 22; }
    x = Math.max(8, Math.min(W - pw - 8, x)); this.pill.dataset.side = side; this.pill.style.translate = `${x}px ${y}px`; const o = w.p ? 0 : 5; Object.assign(this.ring.style, { translate: `${r.left - o}px ${r.top - o}px`, width: r.width + 2 * o + 'px', height: r.height + 2 * o + 'px' }); this.ring.className = w.p || slide ? 'round' : w.el.tagName === 'BUTTON' || w.el.tagName === 'INPUT' ? 'pill' : ''; this.ring.dataset.slide = slide ? 1 : 0;
  }
}
