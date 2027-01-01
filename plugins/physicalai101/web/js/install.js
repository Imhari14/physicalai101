// "Use your own AI": one line, one command to copy, and a real recording of it running.
import { h, icon, toast } from './ui.js';
export const REPO = 'Imhari14/physicalai101';
const N = 'physicalai101', TOOLS = [
  ['Codex', `codex plugin marketplace add ${REPO}\ncodex plugin add ${N}@${N}`],
  ['Claude Code', `claude plugin install ${N} --marketplace ${REPO}`],
];
export function ownAi() {
  const pre = h('pre'), pick = h('div.own-pick', { role: 'group', 'aria-label': 'Your coding tool' }), then = h('p.own-then'); let cmd = '';
  const show = (i) => { cmd = TOOLS[i][1]; pre.textContent = cmd; [...pick.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); then.replaceChildren(`Then open ${TOOLS[i][0]} and say `, h('b', '“Open the robot arm.”')); };
  pick.append(...TOOLS.map(([t], i) => h('button', { onclick: () => show(i) }, t))); show(0);
  const copy = h('button.btn.primary', { onclick: () => navigator.clipboard.writeText(cmd).then(() => { copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy'), 1800); }, () => toast('Select the text and copy it.')) }, 'Copy');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = h('video', { src: '/media/codex-run.mp4', poster: '/media/codex-run.jpg', loop: true, playsinline: true, preload: 'metadata', 'aria-label': 'Codex, in the chat on the right, is asked to stack three cubes and walk the duck over. The robots on the left do it.' }); video.muted = true; if (still) video.controls = true; else video.autoplay = true;
  return h('section.own', h('h1', 'Use your own AI.'), h('p.own-line', matchMedia('(pointer: coarse) and (hover: none)').matches ? 'On your computer, paste this in the terminal.' : 'Paste this in your terminal.'), pick, h('div.own-code', pre, copy), then,
    h('figure', video, h('figcaption', 'A real run of Codex inside VS Code, recorded on 1 January 2027. It plays 4 times faster, and some waiting is cut out. The robots are simulated.')),
    h('p.own-more', 'Want your own scene? Build it in ', h('a', { href: '#/lab' }, 'Free play'), ' and press “Use with your AI”.'),
    h('p.own-more', 'Free and open source. Needs Node.js. ', h('a', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'Code, and other tools', icon('out'))));
}
