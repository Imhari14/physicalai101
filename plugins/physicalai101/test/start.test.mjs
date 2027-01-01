import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { TOOLS } from '../lib/tools.mjs';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 7955, base = `http://127.0.0.1:${PORT}`, H = { 'content-type': 'application/json', 'x-studio': '1' };
const env = { ...process.env, STUDIO_PORT: PORT, STUDIO_NO_BROWSER: '1', STUDIO_NO_PLUGIN: '1', STUDIO_STATE: path.join(os.tmpdir(), `start-test-${process.pid}.json`) }; let srv;
const post = (p, b) => fetch(base + p, { method: 'POST', headers: H, body: JSON.stringify(b) }).then((r) => r.json()), until = async (f) => { for (let i = 0; i < 300; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('timed out'); };
/** A stand-in for a browser tab: remembers what it was asked and answers. */
async function tab(answer = (e) => ({ result: { worked: true, did: e.name, got: e.args } })) { const ac = new AbortController(), r = await fetch(base + '/api/events', { signal: ac.signal }), events = []; (async () => { let b = ''; const d = new TextDecoder(); try { for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const e = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); events.push(e); if (e.kind === 'tool') post('/api/tool-result', { id: e.id, ...answer(e) }); } } } catch { /* closed */ } })(); await until(() => events[0]); return { events, id: events[0].id, close: () => ac.abort() }; }
const play = (...a) => new Promise((ok) => { const p = spawn(process.execPath, ['play.mjs', ...a], { cwd: root, env }); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', (code) => ok({ o, code })); });
const goes = async () => (await fetch(base + '/play', { redirect: 'manual' })).headers.get('location');
test.before(async () => { srv = spawn(process.execPath, ['server.mjs'], { cwd: root, env, stdio: 'ignore' }); await until(() => fetch(base + '/api/health').then((r) => r.ok, () => false)); });
test.after(() => srv.kill());
test('the next tab opens on the scene that was asked for, once', async () => {
  await post('/api/scene', { link: 'https://physicalai101.pages.dev/#/lab/moon_lab' }); assert.equal(await goes(), '/#/lab/moon_lab'); assert.equal(await goes(), '/#/lab');
  for (const bad of ['https://x/#/lab/a\r\nset-cookie: b', 'javascript:alert(1)//<b>', 'https://evil.example/']) { await post('/api/scene', { link: bad }); assert.match(await goes(), /^\/#\/lab(\/[\w%:;,.~-]+)?$/); }
});
test('a covered tab does not count as open, and its scene moves to the new tab', async () => {
  const t = await tab(), h = async () => (await (await fetch(base + '/api/health')).json()).visible; assert.equal(await h(), 1); await post('/api/focus', { client: t.id, visible: false, scene: base + '/#/lab/name:Mine;place:comfy_cafe,0,oak' }); assert.equal(await h(), 0);
  await post('/api/scene', {}); assert.equal(await goes(), '/#/lab/name:Mine;place:comfy_cafe,0,oak'); await until(() => t.events.some((e) => e.kind === 'moved')); t.close();
});
test('an AI without the plug-in can move the robots from the command line', async () => {
  const t = await tab(); let r = await play('lab_build', 'place=moon_lab', 'objects=a_b@0.2,0.1,90; c_d@0.25,-0.1', 'then', 'lab_duck', 'do=walk', 'x=0.6', 'y=-0.2'); assert.equal(r.code, 0, r.o);
  const got = t.events.filter((e) => e.kind === 'tool'); assert.deepEqual(got[0].args, { place: 'moon_lab', objects: [{ name: 'a_b', x: 0.2, y: 0.1, turn_deg: 90 }, { name: 'c_d', x: 0.25, y: -0.1 }] }); assert.deepEqual(got[1].args, { do: 'walk', x: 0.6, y: -0.2 });
  r = await play(); assert.match(r.o, /is open in the person's browser/); assert.match(r.o, /lab_arm object=/); assert.match((await play('lab_fly')).o, /There is no "lab_fly"/); assert.match((await play('lab_duck', 'speed=2')).o, /has no "speed"/); t.close();
  const no = await tab(() => ({ result: { worked: false, why: 'slipped' } })); r = await play('lab_arm', 'object=a', 'to=hold', 'then', 'lab_state'); assert.match(r.o, /Stopped here/); assert.equal(no.events.filter((e) => e.kind === 'tool').length, 1); no.close();
});
test('the plug-in skill lets its own tools run, except the one that writes files', () => {
  const s = fs.readFileSync(path.join(root, 'skills/play/SKILL.md'), 'utf8'), names = [...s.match(/^allowed-tools: (.+)$/m)[1].matchAll(/mcp__plugin_physicalai101_physicalai101__(\w+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, ['open_page', ...TOOLS.map((t) => t.name).filter((n) => n !== 'lab_record')].sort());
});
test('an older copy that is still running is left alone, and this one starts next to it', async () => {
  const http = await import('node:http'), old = http.createServer((q, r) => { old.asked = (old.asked || new Set()).add(q.url); r.setHeader('content-type', 'application/json'); r.end('{"ok":true,"name":"physicalai101","pages":1}'); }); await new Promise((ok) => old.listen(7965, '127.0.0.1', ok));
  const p = spawn(process.execPath, ['play.mjs', 'https://physicalai101.pages.dev/#/lab/moon_lab'], { cwd: root, env: { ...env, STUDIO_PORT: 7965 } }); let o = ''; p.stdout.on('data', (d) => (o += d)); const done = new Promise((ok) => p.on('close', ok)), U = 'http://127.0.0.1:7966';
  await until(() => fetch(U + '/api/health').then((r) => r.ok, () => false)); await until(async () => (await fetch(U + '/play', { redirect: 'manual' })).headers.get('location') === '/#/lab/moon_lab'); const ac = new AbortController(), r = await fetch(U + '/api/events', { signal: ac.signal }); const d = new TextDecoder(); (async () => { try { let b = ''; for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const e = JSON.parse(b.slice(6, i)); b = b.slice(i + 2); if (e.kind === 'tool') fetch(U + '/api/tool-result', { method: 'POST', headers: H, body: JSON.stringify({ id: e.id, result: {} }) }); } } } catch { /* closed */ } })();
  const { pid } = await (await fetch(U + '/api/health')).json(); await done; process.kill(pid); ac.abort(); old.close(); old.closeAllConnections(); assert.match(o, /127\.0\.0\.1:7966\/play/); assert.deepEqual([...old.asked], ['/api/health']);
});
