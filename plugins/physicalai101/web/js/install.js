// "Use your own AI": one message to copy, and a real recording of it running.
import { h, icon, toast } from './ui.js';
export const REPO = 'Imhari14/physicalai101';
/** The whole thing in one message for any AI that can run commands: the job, the scene, and how to get there the first time. */
export function ask(goal, link) {
  const run = `git clone --depth 1 https://github.com/${REPO} "$HOME/.physicalai101"; node "$HOME/.physicalai101/play.mjs"${link ? ` "${link}"` : ''}`;
  return `${goal}\n\nDo this with the simulated robots in Physical AI 101, so I can watch. ${link ? `If you already have the physicalai101 tools, open this scene with lab_open: ${link}` : 'If you already have the physicalai101 tools, start with open_page.'}\n\nIf you don’t, run this one line exactly as it is, then follow what it prints. If git says the folder already exists, that is fine.\n\n${run}`;
}
function box() {
  const text = ask('Open the robots and give me two ideas to try.'), copy = h('button.btn.primary', { onclick: () => navigator.clipboard.writeText(text).then(() => { copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy'), 1800); }, () => toast('Select the text and copy it.')) }, 'Copy');
  return h('div.own-code', h('pre', text), copy);
}
export function ownAi() {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = h('video', { src: '/media/codex-run.mp4', poster: '/media/codex-run.jpg', loop: true, playsinline: true, preload: 'metadata', 'aria-label': 'Codex, in the chat on the right, is asked to stack three cubes and walk the duck over. The robots on the left do it.' }); video.muted = true; if (still) video.controls = true; else video.autoplay = true;
  return h('section.own', h('h1', 'Use your own AI.'), h('p.own-line', 'Paste this in Claude Code or Codex on your computer. It does the rest.'), box(),
    h('figure', video, h('figcaption', 'A real run of Codex inside VS Code, recorded on 1 January 2027. It plays 3 times faster. The robots are simulated.')),
    h('p.own-more', 'Then pick a place and a job in ', h('a', { href: '#/lab' }, 'Free play'), '.'),
    h('p.own-more', 'Free and open source. Needs Node.js and Git. ', h('a', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'Code, and other tools', icon('out'))));
}
