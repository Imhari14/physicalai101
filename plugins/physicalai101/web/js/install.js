// "Use your own AI": one message to copy, and a real recording of it running.
import { h, icon, toast } from './ui.js';
export const REPO = 'Imhari14/physicalai101';
/** The tools people can paste into. Their commands run under different rules, so each gets its own message. */
export const AGENTS = [['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Antigravity'], ['cursor', 'Cursor']];
const FIRST = { claude: '', codex: ' It downloads the robots and opens my browser, which your sandbox blocks, so ask me to run it outside the sandbox.', antigravity: ' It downloads the robots and opens my browser. Run it in the terminal.', cursor: ' It downloads the robots and opens my browser, which your sandbox blocks, so ask me to run it outside the sandbox.' };
/** The whole thing in one message: the job, how the AI should guide the person, and how to get there the first time. */
export function ask(goal, link, agent = 'claude') {
  const run = `git clone --depth 1 https://github.com/${REPO} "$HOME/.physicalai101"; node "$HOME/.physicalai101/play.mjs"${link ? ` "${link}"` : ''}`;
  return `${goal}\n\nUse Physical AI 101 for this: a simulated robot arm and a small walking duck, on a page in my browser. You run the whole page, and you are my guide. Say in simple words what you are about to do and why, do it while I watch, then tell me how it went. After that, offer me another job, a new scene, or a short tour of how robots work.\n\n${link ? `If you already have the physicalai101 tools, open this scene with lab_open: ${link}` : 'If you already have the physicalai101 tools, start with open_page.'}\n\nIf you don’t, or if that fails, run this one line exactly as it is, then follow what it prints.${FIRST[agent] || ''} If git says the folder already exists, that is fine.\n\n${run}`;
}
/** Four logos. Pressing one copies the message for that tool. `text` gives the message, `then` hears which one was pressed. */
export function agents(text, then) {
  const say = h('p.agents-say', { role: 'status' }), row = h('div.agents-row', AGENTS.map(([id, name]) => h('button', { 'aria-label': `Copy for ${name}`, 'aria-pressed': 'false', onclick: async (e) => {
    const b = e.currentTarget; try { await navigator.clipboard.writeText(text(id)); } catch { toast('The browser did not allow copying.'); return; }
    row.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); say.replaceChildren(h('b', `Copied. Paste it in ${name}`), ' on your computer. It needs Node.js and Git.'); then?.(id);
  } }, h('img', { src: `/media/agents/${id}.svg`, alt: '', width: 26, height: 26 }), h('span', name.replace(' Code', '')))));
  return h('div.agents', h('p.agents-t', 'Copy to your coding agent'), row, say);
}
export function ownAi() {
  const GOAL = 'Open the robots and give me two ideas to try.', pre = h('pre', ask(GOAL, '')), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const video = h('video', { src: '/media/codex-run.mp4', poster: '/media/codex-run.jpg', loop: true, playsinline: true, preload: 'metadata', 'aria-label': 'The message is pasted in Codex, on the right. On the left, the duck brings a strawberry to the arm, and the arm puts it in a bowl.' }); video.muted = true; if (still) video.controls = true; else video.autoplay = true;
  return h('section.own', h('h1', 'Use your own AI.'), h('p.own-line', 'Pick your AI and paste in its chat. It opens the robots, plays and explains.'), agents((id) => (pre.textContent = ask(GOAL, '', id)), () => {}), h('details.own-see', h('summary', 'See the message'), pre),
    h('figure', video, h('figcaption', 'A real run of Codex inside VS Code, recorded on 2 January 2027. It plays 3 times faster, and the wait before “Allow” is cut. The robots are simulated.')),
    h('p.own-more', 'Then pick a place and a job in ', h('a', { href: '#/lab' }, 'Free play'), '.'),
    h('p.own-more', 'Free and open source. Needs Node.js and Git. ', h('a', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'Code, and other tools', icon('out'))), h('p.own-more', 'An independent project. The logos belong to their owners.'));
}
