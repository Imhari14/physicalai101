// The short tour of Wander: drive the arm, drive the duck, then hand them to your own AI. One card, one thing at a time.
import { h, icon } from './ui.js'; import { TOUCH } from './journey.js'; import { agents } from './install.js'; import { rec } from './labrecord.js';
const KEYS = {
  arm: TOUCH ? [['move', 'Hold an arrow to move the hand'], ['lift', 'Hold Raise or Lower'], ['grip', 'Close and open the fingers']] : [['move', 'Arrow keys move the hand'], ['lift', 'W and S raise and lower it'], ['grip', 'The space bar closes and opens the fingers']],
  duck: TOUCH ? [['walk', 'Hold an arrow to walk or turn'], ['beak', 'Pick up uses the beak']] : [['walk', 'Arrow keys walk and turn'], ['beak', 'The space bar uses the beak']],
};
export class Tour {
  static get seen() { try { return !!localStorage.getItem('wander'); } catch { return true; } }
  constructor(lab) { this.L = lab; this.at = 'start'; this.did = new Set(); }
  go(at) { const L = this.L; this.at = at; this.did.clear(); this.from = null; L.driver.set(KEYS[at] ? at : null); L.drawGuide(); if (innerWidth <= 900) (KEYS[at] ? L.driver.el : L.guide).scrollIntoView({ block: 'end', behavior: 'smooth' }); } // on a phone the buttons are further down
  end() { const L = this.L; try { localStorage.setItem('wander', '1'); } catch { /* it will be offered again */ } L.tour = null; L.driver.set(null); L.drawGuide(); }
  /** One line of the list is done. */
  tick(id) { if (this.did.has(id) || !KEYS[this.at]?.some(([k]) => k === id)) return; this.did.add(id); this.L.sound.pop(); this.L.drawGuide(); }
  /** Every frame: has the robot really moved? */
  watch() {
    const { L } = this, w = L.w, who = L.driver.who; if (!KEYS[this.at] || !L.ready) return; if (who !== this.at) { this.end(); return; } // Escape leaves the tour
    if (who === 'arm') { const p = w.arm.site().p; this.from ??= { p: [...p], grip: rec.grip }; const f = this.from; if (rec.moving) { if (Math.hypot(p[0] - f.p[0], p[1] - f.p[1]) > 0.03) this.tick('move'); if (Math.abs(p[2] - f.p[2]) > 0.02) this.tick('lift'); } if (rec.grip !== f.grip) this.tick('grip'); }
    else { const p = w.duck.pose; this.from ??= { ...p }; const f = this.from; if (w.hands?.some(Boolean) && (Math.hypot(p.x - f.x, p.y - f.y) > 0.08 || Math.abs(p.yaw - f.yaw) > 0.4)) this.tick('walk'); }
  }
  draw() {
    const L = this.L, list = KEYS[this.at], out = h('button.btn.quiet', { onclick: () => this.end() }, 'Skip the tour');
    if (this.at === 'start') {
      const n = L.P ? (L.P.all.length + L.P.starters.length).toLocaleString('en') : '1,006', way = (pic, t, s, at) => h('button', { disabled: !L.ready, onclick: () => this.go(at) }, pic, h('span', h('b', t), h('small', s)));
      return [h('h1.big', 'Wander'), h('p', `Two robots and ${n} places. There are two ways to move them.`), h('div.tour-ways', way(h('i.who.both'), 'Drive them yourself', TOUCH ? 'With your finger' : 'With your keyboard', 'arm'),
        way(h('span.tour-ais', ['claude', 'codex', 'antigravity', 'cursor'].map((a) => h('img', { src: `/media/agents/${a}.svg`, alt: '' }))), 'Let your AI drive', 'You say what you want, it plans the moves', 'ai')), out];
    }
    if (this.at === 'ai') {
      const job = L.goals().find((g) => g.text === L.goal)?.title;
      return [h('h1', 'Let your AI drive.'), h('ol.tour-how', h('li', 'Pick your AI below. That copies a message.'), h('li', TOUCH ? 'Paste it in its chat on a computer.' : 'Paste it in its chat, on this computer.'), h('li', 'Your AI opens this place on the computer and moves the robots while you watch.')), job && h('p', `First job: ${job.toLowerCase()}. You can change it after the tour.`), agents((id) => L.message(id), () => { L.copied = true; }), h('button.btn.quiet', { onclick: () => this.end() }, 'Finish the tour')].filter(Boolean);
    }
    const all = list.every(([k]) => this.did.has(k)), arm = this.at === 'arm', next = h('button.btn' + (all ? '.primary' : '.quiet'), { onclick: () => this.go(arm ? 'duck' : 'ai') }, arm ? 'Now the duck' : 'Now let your AI drive', icon('arrow'));
    return [h('h1', all ? (arm ? 'You drove the arm.' : 'You drove the duck.') : arm ? 'Drive the arm.' : 'Drive the duck.'), h('ul.tour-keys', list.map(([k, t]) => h('li' + (this.did.has(k) ? '.done' : ''), t))), next, !all && out].filter(Boolean);
  }
}
