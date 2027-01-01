// Shared by the plug-in (mcp.mjs) and the one-step starter (play.mjs): starts the small local server,
// opens the page where the person can see it, and passes moves to it.
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const PORT = +(process.env.STUDIO_PORT || 7878), at = (p) => `http://127.0.0.1:${p}`;
export let BASE = at(PORT); // moves up when that port is taken by something else, such as an older copy that is still running
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), H = { 'content-type': 'application/json', 'x-studio': '1' };
export const post = async (p, body) => (await fetch(BASE + p, { method: 'POST', headers: H, body: JSON.stringify(body || {}) })).json();
/** Finds the running server of this same version. If there is none, BASE is the first free port. */
export async function health() {
  const mine = (r) => r?.name === 'physicalai101' && r.version === VERSION, look = async (base, ms) => { try { return { base, r: await (await fetch(base + '/api/health', { signal: AbortSignal.timeout(ms) })).json() }; } catch (e) { return { base, free: e.cause?.code === 'ECONNREFUSED' }; } };
  const now = await look(BASE, 1500); if (mine(now.r)) return now.r; // the usual case needs one quick question
  const all = [0, 1, 2, 3, 4].map((i) => look(at(PORT + i), 1500)), hit = await Promise.any(all.map((x) => x.then((y) => (mine(y.r) ? y : Promise.reject())))).catch(() => null); if (hit) { BASE = hit.base; return hit.r; }
  BASE = (await Promise.all(all)).find((x) => x.free)?.base || BASE; return null;
}
export async function ensureServer() {
  if (await health()) return true;
  spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, STUDIO_PORT: new URL(BASE).port, STUDIO_AUTOSTOP: '1' } }).unref();
  for (let i = 0; i < 40; i++) { await wait(250); if (await health()) return true; } return false;
}
export const seen = (h) => (h ? h.visible ?? h.pages : 0);
/** Opens Free play. A tab that is open but covered does not count: the person has to see it. `link` is a scene to open on. */
export async function openPage({ where = 'browser', link } = {}) {
  if (!(await ensureServer())) throw new Error('The local server did not start. Is Node.js 20 or newer installed?'); const url = BASE + '/play';
  if (seen(await health())) { if (link) { const r = await call('lab_open', { link }); if (!r.ok) throw new Error(r.error); } return { open: true, url, was: true }; }
  await post('/api/scene', { link }).catch(() => {}); if (where === 'link') return { open: false, url };
  const [c, a] = process.platform === 'win32' ? ['explorer', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]; if (!process.env.STUDIO_NO_BROWSER) spawn(c, a, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  for (let i = 0; i < 80; i++) { await wait(250); if (seen(await health())) return { open: true, url }; } return { open: false, url };
}
export const call = (name, args) => post('/api/tools/' + encodeURIComponent(name), args);
/** True the first time only. Kept in the folder that also holds the person's progress. */
export function firstTime() { const f = path.join(os.homedir(), 'physicalai101', 'opened'); try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, '', { flag: 'wx' }); return true; } catch { return false; } }
