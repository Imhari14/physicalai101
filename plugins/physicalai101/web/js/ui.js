export const $ = (s, r = document) => r.querySelector(s);
/** h('button.primary', {onclick}, 'Text') */
export function h(spec, props, ...kids) {
  if (props instanceof Node || typeof props !== 'object' || Array.isArray(props) || props === null) { kids.unshift(props); props = {}; }
  const [tag, ...cls] = spec.split('.'), el = document.createElement(tag || 'div'); if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) { if (v === null || v === undefined || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'html') el.innerHTML = v; else if (k in el && !['list', 'type', 'form'].includes(k) && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v); }
  el.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false).map((x) => (x instanceof Node ? x : String(x)))); return el;
}
export const post = async (u, b = {}) => { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify(b) }), j = await r.json(); if (!r.ok) throw new Error(j.error || 'That did not work.'); return j; };
export const getJSON = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('Could not reach the page.'); return r.json(); };
let tt; export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 4200); }
const I = {
  check: 'M5 12.5l4.5 4.5L19 7.5', arrow: 'M5 12h13M13 6l6 6-6 6', close: 'M6 6l12 12M18 6L6 18', up: 'M12 19V6M6 11l6-6 6 6', down: 'M12 5v13M6 13l6 6 6-6', left: 'M19 12H6M11 6l-6 6 6 6', right: 'M5 12h13M13 6l6 6-6 6',
  turnl: 'M9 6L4 11l5 5M4 11h10a5 5 0 015 5v2', turnr: 'M15 6l5 5-5 5M20 11H10a5 5 0 00-5 5v2', out: 'M8 16L17 7M9 7h8v8', back: 'M15 5l-7 7 7 7', send: 'M12 19V6M6 11l6-6 6 6', stop: 'M8 8h8v8H8z', chat: 'M5 6h14v10H11l-4 3.5V16H5z', sound: 'M4 10v4h3.5L12 18V6L7.5 10zM15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11', mute: 'M4 10v4h3.5L12 18V6L7.5 10zM16 9.5l5 5M21 9.5l-5 5', reset: 'M5 12a7 7 0 107-7H7M10 2L7 5l3 3',
};
export const icon = (n) => h('span.i', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${I[n]}"/></svg>` });
export function slider({ label, min, max, step = 1, value, unit = '', fmt = (v) => v, oninput }) {
  const out = h('output', `${fmt(value)}${unit}`), inp = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label });
  inp.value = value; const paint = () => { inp.style.setProperty('--f', `${((inp.value - min) / (max - min)) * 100}%`); out.textContent = `${fmt(+inp.value)}${unit}`; }; paint();
  inp.addEventListener('input', () => { paint(); oninput?.(+inp.value); });
  const el = h('label.slider', h('span', label), out, inp); el.set = (v) => { inp.value = v; paint(); }; el.get = () => +inp.value; el.active = () => document.activeElement === inp && inp.matches(':active'); return el;
}
/** A success rate drawn with its likely range, so few trials look uncertain. */
export function resultView(r, title) {
  const [a, b] = r.likely_range_pct;
  return h('div.result', h('div.result-n', h('b', `${r.rate_pct}%`), h('span', `${title}. ${r.successes} of ${r.trials} tries.`)),
    h('div.range', { role: 'img', 'aria-label': `Likely between ${a}% and ${b}%` }, h('i', { style: `left:${a}%;width:${Math.max(1, b - a)}%` }), h('u', { style: `left:${r.rate_pct}%` })), h('small', `The true rate is likely between ${a}% and ${b}%.`));
}
/** Small, safe Markdown: text is escaped by building nodes, never by injecting HTML. */
export function md(text) {
  const out = h('div.md'); let list = null, code = null;
  const inline = (s) => { const f = document.createDocumentFragment(); for (const p of s.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:[^)\s]+\))/)) { if (!p) continue; let m; if (p[0] === '`' && p.length > 2) f.append(h('code', p.slice(1, -1))); else if (p.startsWith('**') && p.length > 4) f.append(h('strong', p.slice(2, -2))); else if ((m = p.match(/^\[([^\]]+)\]\((https?:[^)\s]+)\)$/))) f.append(h('a', { href: m[2], target: '_blank', rel: 'noopener' }, m[1])); else f.append(p); } return f; };
  for (const l of text.split('\n')) {
    if (l.startsWith('```')) { if (code) { out.append(h('pre', code.join('\n'))); code = null; } else code = []; continue; } if (code) { code.push(l); continue; }
    const li = l.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/); if (li) { if (!list) out.append((list = h('ul'))); list.append(h('li', inline(li[1]))); continue; } list = null;
    if (l.trim()) out.append(h('p', inline(l.replace(/^#+\s*/, ''))));
  }
  if (code) out.append(h('pre', code.join('\n'))); return out;
}
/** Who made this. Shown on the home page, after the last lesson and at the foot of the scrolling pages, nowhere else. */
export const madeBy = () => h('span.made', 'Made by ', h('a', { href: 'https://www.linkedin.com/in/imhari-pv', target: '_blank', rel: 'noopener', 'aria-label': 'Hari on LinkedIn' }, 'Hari'));
