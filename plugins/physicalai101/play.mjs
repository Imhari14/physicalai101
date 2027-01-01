#!/usr/bin/env node
// One step from a chat to the robots. An AI in any coding tool can run this; no plug-in or restart is needed.
//   node play.mjs                         opens the page and explains how to move the robots
//   node play.mjs "<scene link>"          the same, on that scene
//   node play.mjs lab_arm object=walnut_1 to=tray_3 then lab_state
// It also adds the plug-in to the tool it was started from, for later chats. It reads none of your files and needs no key.
import { spawn } from 'node:child_process'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { TOOLS } from './lib/tools.mjs'; import { ROOT, call, openPage, health, seen, firstTime } from './lib/local.mjs';

const REPO = path.join(ROOT, '..', '..'), HERE = path.join(REPO, 'play.mjs'), ME = `node "${HERE}"`, say = (...a) => console.log(...a);
const run = (cmd, ms) => new Promise((ok) => { const p = spawn(cmd, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d)); const t = setTimeout(() => { p.kill(); ok({ ok: false, out }); }, ms); p.on('close', (c) => { clearTimeout(t); ok({ ok: c === 0, out }); }); p.on('error', () => { clearTimeout(t); ok({ ok: false, out }); }); });

/** "name@x,y,turn; name@x,y" and "x,y; x,y" are easier to type in a shell than JSON. */
function value(tool, k, v) {
  const s = TOOLS.find((t) => t.name === tool).inputSchema.properties[k]; if (!s) throw new Error(`${tool} has no "${k}". It takes: ${Object.keys(TOOLS.find((t) => t.name === tool).inputSchema.properties).join(', ') || 'nothing'}.`);
  if (s.type === 'number' || s.type === 'integer') { if (!Number.isFinite(+v)) throw new Error(`${k} must be a number.`); return +v; } if (s.type === 'boolean') return v === 'true'; if (s.type !== 'array') return v;
  if (/^\s*\[/.test(v)) return JSON.parse(v); return v.split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const [name, at] = x.includes('@') ? x.split('@') : [null, x], n = at.split(',').map(Number); return { ...(name && { name }), x: n[0], y: n[1], ...(n[2] !== undefined && { turn_deg: n[2] }) }; });
}
function help() { for (const t of TOOLS) say(`${t.name}  ${Object.entries(t.inputSchema.properties).map(([k, p]) => `${k}=${p.enum ? p.enum.join('|') : k === 'objects' ? '"name@x,y,turn; name@x,y"' : k === 'points' ? '"x,y; x,y"' : p.type}`).join(' ')}\n    ${t.description}`); }
async function moves(words) {
  const jobs = [[]]; for (const w of words) w === 'then' ? jobs.push([]) : jobs.at(-1).push(w); let shown = 0;
  for (const [name, ...args] of jobs.filter((j) => j.length)) if (!TOOLS.some((t) => t.name === name)) throw new Error(`There is no "${name}". Run ${ME} help`);
  if (!seen(await health())) await openPage(); // the person should see every move
  for (const [name, ...args] of jobs.filter((j) => j.length)) {
    const a = Object.fromEntries(args.map((x) => { const i = x.indexOf('='); if (i < 1) throw new Error(`Write ${x} as name=value.`); return [x.slice(0, i), value(name, x.slice(0, i), x.slice(i + 1))]; })), r = await call(name, a); shown++;
    say(`${name}: ${r.ok ? JSON.stringify(r.result) : 'Error: ' + r.error}`); if (!r.ok || r.result?.worked === false) { if (shown < jobs.length) say('Stopped here, because that did not work. Look again before the next move.'); process.exitCode = r.ok ? 0 : 1; return; }
  }
}
/** Later chats get the robots as a plug-in, with its own tools. This chat does not need it. */
async function addPlugin() {
  const env = Object.keys(process.env), q = JSON.stringify(REPO), id = 'physicalai101@physicalai101';
  if (process.env.CLAUDECODE) { const r = await run(`claude plugin install physicalai101 --marketplace ${q} --scope user`, 45000); if (!r.ok || /already/i.test(r.out)) { await run('claude plugin marketplace update physicalai101', 45000); if (!r.ok) await run(`claude plugin install ${id} --scope user`, 30000); await run(`claude plugin update ${id}`, 30000); } // an older copy is brought up to date
    const l = await run('claude plugin list --json', 15000); return l.out.includes(id) ? 'Next time, in a new chat, the person can just type /physicalai101:play' : ''; }
  if (env.some((k) => k.startsWith('CODEX_'))) { const a = await run(`codex plugin marketplace add ${q}`, 45000); if (!a.ok) await run('codex plugin marketplace upgrade physicalai101', 45000); const r = await run(`codex plugin add ${id}`, 45000); return r.ok ? 'Next time, in a new chat, the person can just say: let me play with the robots.' : ''; }
  return '';
}
async function start(link) {
  const opening = openPage({ link }), adding = process.env.STUDIO_NO_PLUGIN ? '' : addPlugin().catch(() => ''); firstTime(); // opens first; the plug-in is added meanwhile
  const o = await opening; if (!o.open) say(`The browser did not open by itself. Ask the person to open ${o.url} and then go on.`);
  const s = o.open ? await call('lab_state', {}) : null, note = await adding;
  if (o.open) say(`Free play of Physical AI 101 is open in the person's browser: ${o.url}`);
  say(`
You now move two simulated robots, an SO-101 arm and a small walking duck, in a real place with real objects. The person is watching. Nothing is scripted: you choose every move.

Move them with this command. What is there now is listed at the end, so plan the job and send it as one command, with "then" between the moves. It stops when one does not work.
  ${ME} lab_arm object=<id> to=<id>
  ${ME} lab_arm object=<id> x=0.25 y=0.05 then lab_duck do=walk x=0.6 y=0.2
  ${ME} lab_duck do=bring object=<id> x=0.24 y=0.1
  ${ME} lab_find_objects query=apple
  ${ME} lab_build place=symmetrical_garden_02 title=Picnic objects="food_produce_strawberry_a01@0.25,0.05; kitchenware_bowl_q01@0.24,-0.12"
  ${ME} lab_state
  ${ME} help      (every tool and what it takes)

Read "worked" for each move, and try another way if one failed. If the person gave you no job, offer two ideas that use what is here. Finish with one or two plain sentences: what you did and whether it worked. This is a simulator; a real robot would need a camera.
If this app asks the person before every command, tell them once that they can allow this one for the whole chat.${note ? '\n' + note : ''}
`);
  if (s) say('What is there now: ' + (s.ok ? JSON.stringify(s.result) : s.error));
}
try {
  const a = process.argv.slice(2); if (+process.versions.node.split('.')[0] < 20) throw new Error('This needs Node.js 20 or newer.');
  if (a[0] === 'help') help(); else if (!a.length || /#\/lab\/|^https?:/.test(a[0])) { if (path.basename(REPO) === '.physicalai101') await run(`git -C ${JSON.stringify(REPO)} pull -q --ff-only`, 8000); await start(a[0]); } else await moves(a);
} catch (e) { say('Error: ' + e.message); process.exitCode = 1; }
