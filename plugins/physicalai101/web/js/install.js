// "Use your own AI": one line, one command to copy, and a real recording of it running.
import { h, icon, toast } from './ui.js';
export const REPO = 'Imhari14/physicalai101';
const N = 'physicalai101', TOOLS = [
  ['Codex', `codex plugin marketplace add ${REPO}\ncodex plugin add ${N}@${N}`],
  ['Claude Code', `claude plugin install ${N} --marketplace ${REPO}`],
];
/** Pick a tool, copy its command, and the sentence to say. Shown here and in Free play. */
export function commands(again) {
  const pre = h('pre'), pick = h('div.own-pick', { role: 'group', 'aria-label': 'Your coding tool' }), then = h('p.own-then'); let cmd = '';
  const show = (i) => { cmd = TOOLS[i][1]; pre.textContent = cmd; [...pick.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); then.replaceChildren(...(again ? [`Then open ${TOOLS[i][0]} and paste the message.`] : [`Then open ${TOOLS[i][0]} and say `, h('b', '“Let me play with the robots.”')])); };
  pick.append(...TOOLS.map(([t], i) => h('button', { onclick: () => show(i) }, t))); show(0);
  const copy = h('button.btn.primary', { onclick: () => navigator.clipboard.writeText(cmd).then(() => { copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy'), 1800); }, () => toast('Select the text and copy it.')) }, 'Copy');
  return [pick, h('div.own-code', pre, copy), then, ...(again ? [again] : [])];
}
export function ownAi() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = h('video', { src: '/media/codex-run.mp4', poster: '/media/codex-run.jpg', loop: true, playsinline: true, preload: 'metadata', 'aria-label': 'Codex, in the chat on the right, is asked to stack three cubes and walk the duck over. The robots on the left do it.' }); video.muted = true; if (still) video.controls = true; else video.autoplay = true;
  return h('section.own', h('h1', 'Use your own AI.'), h('p.own-line', matchMedia('(pointer: coarse) and (hover: none)').matches ? 'On your computer, paste this in the terminal.' : 'Paste this in your terminal.'), ...commands(),
    h('figure', video, h('figcaption', 'A real run of Codex inside VS Code, recorded on 1 January 2027. It plays 3 times faster. The robots are simulated.')),
    h('p.own-more', 'Then pick a place and a job in ', h('a', { href: '#/lab' }, 'Free play'), '.'),
    h('p.own-more', 'Free and open source. Needs Node.js. ', h('a', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'Code, and other tools', icon('out'))));
}
