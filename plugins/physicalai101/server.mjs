#!/usr/bin/env node
// Physical AI 101: local server. Serves the web app and passes tool calls from the plug-in to the page
// (where the physics runs). It never starts an AI, needs no key and listens on this computer only.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import os from 'node:os'; import { TOOLS } from './lib/tools.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(ROOT, 'web'), HOME = path.join(os.homedir(), 'physicalai101');
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const PORT = +(process.env.STUDIO_PORT || 7878), HOST = process.env.STUDIO_HOST || '127.0.0.1';
const stateFile = process.env.STUDIO_STATE || path.join(HOME, 'progress.json');
const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return { lessons: {} }; } };

// ---------- browser link ----------
const clients = new Set(), waiting = new Map(); let active = null;
const byId = (id) => [...clients].find((c) => c.studioId === id);
const push = (c, e) => c.write(`data: ${JSON.stringify(e)}\n\n`);
const broadcast = (e) => { for (const c of clients) push(c, e); };
function callTool(name, args = {}) {
  if (!TOOLS.some((t) => t.name === name)) return Promise.reject(new Error('Unknown tool ' + name));
  const page = byId(active) || [...clients].at(-1); // the tab the learner used last, or else the newest one
  if (!page) return Promise.reject(new Error(`The page is not open. Call open_page first.`));
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('The browser did not answer in time. Its tab may be in the background.')); }, 90000);
    waiting.set(id, { resolve, reject, timer }); push(page, { kind: 'tool', id, name, args });
  });
}

// ---------- http ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.onnx': 'application/octet-stream', '.xml': 'text/xml', '.urdf': 'text/xml' };
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const body = (req) => new Promise((ok, no) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 2e6) { req.destroy(); no(new Error('Too large')); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { no(new Error('Bad JSON')); } }); });
// Other websites must not be able to talk to this server:
// only local host names are accepted (stops DNS rebinding) and every change needs a header that cross-site pages cannot send.
const localHost = (h) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(h || '');
function allowed(req) {
  if (!localHost(req.headers.host)) return false;
  const o = req.headers.origin; if (o && !localHost(o.replace(/^https?:\/\//, ''))) return false;
  return req.method === 'GET' || req.headers['x-studio'] === '1';
}
// ---------- recorded datasets: written only into their own folder, only as the files LeRobot expects ----------
const DATASETS = path.resolve(process.env.STUDIO_DATASETS || path.join(HOME, 'datasets')), openSets = new Set();
const SETFILE = /^(README\.md|meta\/(info\.json|stats\.json|tasks\.parquet|episodes\/chunk-000\/file-000\.parquet)|data\/chunk-000\/file-000\.parquet|videos\/observation\.images\.(front|wrist)\/chunk-000\/file-000\.mp4)$/;
function newDataset(b) {
  const base = String(b.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'my-dataset'; let name = base; fs.mkdirSync(DATASETS, { recursive: true });
  for (let i = 2; ; i++) { try { fs.mkdirSync(path.join(DATASETS, name)); break; } catch (e) { if (e.code !== 'EEXIST') throw new Error('The datasets folder cannot be written to.'); name = `${base}-${i}`; } } openSets.add(name); return { name, path: path.join(DATASETS, name) };
}
function saveFile(req, url) {
  const name = url.searchParams.get('name'), rel = url.searchParams.get('path') || ''; if (!openSets.has(name) || !SETFILE.test(rel)) { req.resume(); throw new Error('That file cannot be saved.'); }
  const file = path.join(DATASETS, name, rel); fs.mkdirSync(path.dirname(file), { recursive: true });
  return new Promise((ok, no) => { let n = 0; const out = fs.createWriteStream(file); req.on('data', (d) => { if ((n += d.length) > 1.5e9) { req.destroy(); out.destroy(); no(new Error('That file is too large.')); } }); out.on('error', () => no(new Error('The file could not be written. Is the disk full?'))); out.on('finish', () => { if (rel === 'meta/info.json') openSets.delete(name); ok({ ok: true, bytes: n }); }); req.pipe(out); });
}
/** The part of a link that describes a scene. Anything that does not look like one is dropped. */
const sceneOf = (x) => { const s = String(x || '').split('#/lab/').pop(); return s.length < 6000 && /^[\w%:;,.~-]+$/.test(s) ? s : ''; }; let next = null;
const routes = {
  'GET /api/health': () => ({ ok: true, name: 'physicalai101', version: VERSION, pid: process.pid, pages: clients.size, visible: [...clients].filter((c) => c.seen !== false).length }),
  'GET /api/tools': () => TOOLS,
  'GET /api/state': () => readState(),
  'POST /api/state': (b) => { fs.mkdirSync(path.dirname(stateFile), { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify({ lessons: b.lessons || {}, step: String(b.step || '').slice(0, 40) }, null, 2)); return { ok: true }; },
  'POST /api/tool-result': (b) => { const w = waiting.get(b.id); if (w) { clearTimeout(w.timer); waiting.delete(b.id); b.error ? w.reject(new Error(b.error)) : w.resolve(b.result); } return { ok: !!w }; },
  'POST /api/datasets/new': (b) => newDataset(b),
  'POST /api/focus': (b) => { const c = byId(b.client); if (!c) return { ok: true }; if (typeof b.visible === 'boolean') c.seen = b.visible; if (b.scene !== undefined) c.scene = sceneOf(b.scene); if (b.visible === undefined || (b.visible && byId(active)?.seen === false)) active = b.client; return { ok: true }; },
  // The next tab opens on this scene, or else on the one in the tab nobody can see. That tab then steps aside.
  'POST /api/scene': (b) => { const old = [...clients].filter((c) => c.seen === false), from = old.find((c) => c.studioId === active) || old.at(-1); next = { scene: sceneOf(b.link) || from?.scene || '', at: Date.now(), old }; return { ok: true }; },
};
export const server = http.createServer(async (req, res) => {
  if (!allowed(req)) return send(res, 403, { error: 'Not allowed' });
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  try {
    if (p === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' }); res.studioId = crypto.randomUUID(); clients.add(res); push(res, { kind: 'hello', id: res.studioId }); req.on('close', () => clients.delete(res)); return; }
    if (req.method === 'POST' && p.startsWith('/api/tools/')) { try { return send(res, 200, { ok: true, result: await callTool(p.slice(11), await body(req)) }); } catch (e) { return send(res, 200, { ok: false, error: e.message }); } }
    if (req.method === 'POST' && p === '/api/datasets/file') return send(res, 200, await saveFile(req, new URL(req.url, 'http://x')));
    const h = routes[`${req.method} ${p}`];
    if (h) return send(res, 200, await h(req.method === 'POST' ? await body(req) : null));
    if (p === '/play') { const n = next && Date.now() - next.at < 120e3 ? next : null; next = null; n?.old.forEach((c) => clients.has(c) && c.seen === false && push(c, { kind: 'moved' })); res.writeHead(302, { location: '/#/lab' + (n?.scene ? '/' + n.scene : ''), 'cache-control': 'no-store' }); return res.end(); } // where a coding tool starts
    if (p === '/arm') { res.writeHead(302, { location: '/#/arm' }); return res.end(); } // a short address that opens straight on the arm
    if (p.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    const file = path.normalize(path.join(WEB, p === '/' ? 'index.html' : p));
    if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
    const st = fs.statSync(file), etag = `"${st.size}-${st.mtimeMs | 0}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache', etag, 'content-length': st.size, 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' }); // lets the model use several processor cores
    fs.createReadStream(file).pipe(res);
  } catch (e) { send(res, 400, { error: e.message }); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. It may already be open at http://127.0.0.1:${PORT}` : e.message); process.exit(1); });
server.listen(PORT, HOST, () => {
  const url = `http://127.0.0.1:${PORT}`; console.log(`\n  Physical AI 101 is ready: ${url}\n  Press Ctrl+C to stop.\n`);
  if (process.argv.includes('--open')) { const [c, a] = process.platform === 'win32' ? ['explorer', [url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]]; spawn(c, a, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); }
});
// When a coding tool started this server, it closes itself half an hour after the last page closed.
if (process.env.STUDIO_AUTOSTOP) { let last = Date.now(); setInterval(() => { if (clients.size) last = Date.now(); else if (Date.now() - last > 30 * 60e3) process.exit(0); }, 60e3).unref(); }
