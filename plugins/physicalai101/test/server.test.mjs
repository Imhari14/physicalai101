import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 7951, MOCK = 7952, H = { 'content-type': 'application/json', 'x-studio': '1' }, base = `http://127.0.0.1:${PORT}`;
const env = { ...process.env, STUDIO_PORT: PORT, STUDIO_NO_BROWSER: '1', STUDIO_STATE: path.join(os.tmpdir(), `studio-test-${process.pid}.json`), STUDIO_TEST_BASE: `http://127.0.0.1:${MOCK}/v1` }; delete env.STUDIO_HOST;
let srv, mock, seen = [];
const raw = (o, body) => new Promise((ok, no) => { const r = http.request({ host: '127.0.0.1', port: PORT, ...o }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => ok({ status: res.statusCode, body: b })); }); r.on('error', no); r.end(body); });
/** A stand-in for the browser: answers tool calls and records tutor events. */
async function tab(answer) { const ac = new AbortController(), r = await fetch(base + '/api/events', { signal: ac.signal }), events = []; (async () => { let b = ''; const d = new TextDecoder(); try { for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const e = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); events.push(e); if (e.kind === 'tool') fetch(base + '/api/tool-result', { method: 'POST', headers: H, body: JSON.stringify({ id: e.id, ...answer(e) }) }); } } } catch { /* closed */ } })(); return { events, close: () => ac.abort() }; }
const until = async (f, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timed out'); };
test.before(async () => {
  mock = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => { s.setHeader('content-type', 'application/json'); if (q.url.endsWith('/models')) return s.end('{"data":[{"id":"test-model"}]}'); const j = JSON.parse(b); seen.push(j); const last = j.messages.at(-1); s.end(JSON.stringify({ choices: [{ message: last.role === 'tool' ? { content: 'It moved: ' + last.content } : { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'lab_duck', arguments: '{"speed":0.4}' } }] } }] })); }); }).listen(MOCK, '127.0.0.1');
  srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env, stdio: 'ignore' }); for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/health')).ok) return; } catch { await new Promise((r) => setTimeout(r, 50)); } } throw new Error('server did not start');
});
test.after(() => { srv.kill(); mock.close(); });
test('refuses other hosts, other sites and plain cross-site posts', async () => {
  assert.equal((await raw({ path: '/api/health', headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await raw({ path: '/api/health', headers: { host: `127.0.0.1:${PORT}`, origin: 'https://evil.example' } })).status, 403);
  assert.equal((await raw({ path: '/api/state', method: 'POST', headers: { host: `127.0.0.1:${PORT}` } }, '{}')).status, 403);
  assert.notEqual((await raw({ path: '/..%2fserver.mjs' })).status, 200);
});
test('a tool call reaches the browser and its answer comes back', async () => {
  const none = await (await fetch(base + '/api/tools/lab_duck', { method: 'POST', headers: H, body: '{}' })).json(); assert.match(none.error, /not open/);
  const t = await tab((e) => ({ result: { got: e.args.speed } })); const r = await (await fetch(base + '/api/tools/lab_duck', { method: 'POST', headers: H, body: '{"speed":0.3}' })).json(); assert.deepEqual(r, { ok: true, result: { got: 0.3 } }); t.close();
});
test('actions go to the tab the learner is using, not the newest one', async () => {
  const a = await tab(() => ({ result: 'first' })), b = await tab(() => ({ result: 'second' })), use = (t) => fetch(base + '/api/focus', { method: 'POST', headers: H, body: JSON.stringify({ client: t.events[0].id }) }), call = async () => (await (await fetch(base + '/api/tools/reset_table', { method: 'POST', headers: H, body: '{}' })).json()).result;
  await until(() => a.events[0] && b.events[0]); await use(a); assert.equal(await call(), 'first'); await use(b); assert.equal(await call(), 'second'); a.close(); b.close();
});
test('other agents can use the robots through MCP', async () => {
  const t = await tab(() => ({ result: 'pushed' })), m = spawn(process.execPath, ['mcp.mjs'], { cwd: root, env }), out = []; let b = ''; m.stdout.on('data', (d) => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { out.push(JSON.parse(b.slice(0, i))); b = b.slice(i + 1); } });
  const ask = async (id, method, params) => { m.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); return until(() => out.find((x) => x.id === id)); };
  try { await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }); assert.ok((await ask(2, 'tools/list', {})).result.tools.some((x) => x.name === 'move_cube')); assert.match(JSON.stringify((await ask(3, 'tools/call', { name: 'lab_duck', arguments: { speed: 0.2 } })).result), /pushed/); const open = JSON.parse((await ask(4, 'tools/call', { name: 'open_page', arguments: { where: 'link' } })).result.content[0].text); assert.equal(open.open, true); assert.equal(open.url, base + '/play'); } finally { m.kill(); t.close(); }
});
test('the server has no way to start an AI or take a key', async () => {
  for (const p of ['chat', 'login', 'key', 'models']) assert.equal((await fetch(base + '/api/' + p, { method: 'POST', headers: H, body: '{"id":"claude","message":"hi"}' })).status, 404, p);
});
test('open_page gives the address when no page is open yet', async () => {
  const m = spawn(process.execPath, ['mcp.mjs'], { cwd: root, env }); let b = ''; m.stdout.on('data', (d) => (b += d)); m.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"open_page","arguments":{"where":"link"}}}\n');
  try { await until(() => b.includes('\n')); const r = JSON.parse(JSON.parse(b).result.content[0].text); assert.equal(r.open, false); assert.equal(r.url, base + '/play'); const go = await fetch(r.url, { redirect: 'manual' }); assert.equal(go.headers.get('location'), '/#/lab'); } finally { m.kill(); }
});
