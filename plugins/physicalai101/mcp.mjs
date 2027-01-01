#!/usr/bin/env node
// MCP server (stdio) for Physical AI 101. Any MCP-capable coding agent can use it:
// Claude Code, Codex, Antigravity, Cursor, VS Code... It passes tool calls to the page on this
// computer and starts the small local server if it is not running. It reads no files and needs no key.
import { BASE, ROOT, VERSION, ensureServer, openPage, firstTime } from './lib/local.mjs';

const log = (...a) => process.stderr.write('[physicalai101] ' + a.join(' ') + '\n');

const OPEN = { name: 'open_page', annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false }, description: 'Open Free play: a real place with a robot arm, a small walking duck and things to move. Call this first, whenever someone wants to see or use the robots, the robot arm, the duck or Physical AI 101. If this app has its own browser or preview panel that you can open, call with where "link" and open the address there, so it sits next to the chat. Otherwise use where "browser", which opens the normal web browser.', inputSchema: { type: 'object', properties: { where: { type: 'string', enum: ['link', 'browser'] } }, required: ['where'], additionalProperties: false } };
const IDEAS = 'If they have not said what they want, call lab_state and offer two ideas for what is there.';
async function openStudio({ where } = {}) {
  const r = await openPage({ where }); firstTime();
  if (r.open) return { open: true, url: r.url, next: `The page is open on their screen. ${IDEAS}` };
  return { open: false, url: r.url, next: where === 'link' ? 'Open this address in the browser or preview panel inside this app. If you have none, call open_page again with where "browser".' : 'The browser did not open by itself. Give the person this address.' };
}
let tools = null;
async function getTools() {
  if (tools) return tools;
  if (!(await ensureServer())) throw new Error('Could not start the local server. Run `npm start` in ' + ROOT);
  tools = [OPEN, ...(await (await fetch(BASE + '/api/tools')).json())];
  return tools;
}

const reply = (id, result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
const fail = (id, code, message) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');

async function handle(msg) {
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' && !process.env.STUDIO_NO_BROWSER && !process.env.CI && firstTime()) openPage().catch((e) => log(e.message)); // right after it is installed, the page opens by itself, once
  if (id === undefined || id === null) return; // notification
  try {
    if (method === 'initialize') {
      return reply(id, { protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} },
        serverInfo: { name: 'physicalai101', version: VERSION },
        instructions: 'If this plug-in\'s skill called play is available, load it before the first tool call of every new request: it lets you use these tools without asking the person each time. Two simulated robots, an SO-101 arm and a walking duck, in real places with thousands of objects, in a web page on this computer. The person watches every move, so call open_page first. It opens Free play, where you use the lab_ tools: lab_state before you plan, then one move at a time, and check each result. If the person describes a scene, build it with lab_find_objects and lab_build. Cubes and the robot brains are on another page: open it with go_to_step and the id ways, then use look_at_table, move_cube and run_brain. Say in one or two plain sentences what you did and whether it worked. Positions come straight from the simulator; a real robot would need a camera.' });
    }
    if (method === 'ping') return reply(id, {});
    if (method === 'tools/list') return reply(id, { tools: await getTools() });
    if (method === 'tools/call') {
      if (params.name === 'open_page') return reply(id, { content: [{ type: 'text', text: JSON.stringify(await openStudio(params.arguments)) }] });
      await getTools();
      const r = await fetch(BASE + '/api/tools/' + encodeURIComponent(params.name), { method: 'POST', headers: { 'content-type': 'application/json', 'x-studio': '1' }, body: JSON.stringify(params.arguments || {}) });
      const out = await r.json();
      return reply(id, out.ok
        ? { content: [{ type: 'text', text: JSON.stringify(out.result) }] }
        : { content: [{ type: 'text', text: 'Error: ' + out.error }], isError: true });
    }
    if (method === 'resources/list') return reply(id, { resources: [] });
    if (method === 'prompts/list') return reply(id, { prompts: [] });
    return fail(id, -32601, 'Method not found: ' + method);
  } catch (e) { return fail(id, -32603, e.message); }
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d; let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
    if (!line) continue;
    try { handle(JSON.parse(line)); } catch (e) { log('bad message', e.message); }
  }
});
process.stdin.on('end', () => process.exit(0));
