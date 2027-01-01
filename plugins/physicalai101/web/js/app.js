import { $, h, icon, slider, toast, post, getJSON, madeBy } from './ui.js';
import { RESOURCES, TOPICS, search } from './library.js';
import { controls } from './controls.js';
import { loadArm, loadDuck, policyFrom } from './runtime.js';
import { Stage, RobotView } from './stage.js';
import { Sound } from './sound.js';
import { Room } from './room.js';
import { STEPS, MOMENTS } from './journey.js';
import { Lab } from './labview.js'; import { ArmPage } from './arm.js'; import { REPO } from './install.js'; import { stepText } from './replay.js'; import { Cue } from './cue.js';

// ---------- shared state ----------
const S = { lessons: {}, mcp: null, visited: new Set(), sys: null };
let stage = null, page = null, custom = null; const views = {};
const main = $('#main'), bar = $('#bar');
const save = () => (S.local ? post('/api/state', { lessons: S.lessons, step: S.step }).catch(() => {}) : localStorage.setItem('progress', JSON.stringify({ lessons: S.lessons, step: S.step })));
const sound = new Sound(); let room = null, lab = null, front = null;
function theStage() { return (stage ??= new Stage()); }
async function robot(kind) { if (views[kind]) return views[kind]; const w = await (kind === 'so101' ? loadArm() : loadDuck()); return (views[kind] ??= new RobotView(w)); }
function placeRobot(v, pos = [0, 0, 0], yaw = 0) { v.place.position.set(...pos); v.place.rotation.z = yaw; v.marker.visible = false; }
const SHOT = { so101: { from: [0.62, 0.42, 0.72], at: [0.15, 0.1, 0] }, microduck: { from: [0.52, 0.27, 0.6], at: [0, 0.1, 0] } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const tutor = { pick: null, name: null, providers: null, open: false, load: async () => {}, toggle() {}, setBusy() {}, choose() {} }; // no AI runs inside the page: the visitor's own coding tool does the thinking

// ---------- top bar ----------
// One story, one row of chapters. The first five are steps in the room, then all three brains side by side, then Wander.
const NAV = [...MOMENTS.map(([id, t]) => { const all = STEPS.filter((s) => s.of === id); return { id, t, first: all[0].id, all }; }), { id: 'lab', t: 'Wander' }];
const NAMES = { home: 'Give AI a body', arm: 'Robot arm', ai: 'Use your own AI', lab: 'Wander', playground: 'Playground', library: 'Library' };
function drawBar() {
  const n = page?.name === 'home' ? (room && !room.introOn && (room.step?.of || STEPS.find((s) => s.id === room.at)?.of)) : page?.name, snd = h('button.round', { 'aria-label': sound.on ? 'Turn sound off' : 'Turn sound on', 'aria-pressed': String(sound.on), onclick: () => { sound.toggle(); drawBar(); } }, icon(sound.on ? 'sound' : 'mute'));
  bar.replaceChildren(h('a.brand', { href: '#/home', 'aria-label': 'Physical AI 101' }, h('span.mark'), h('span', 'Physical AI 101')),
    h('nav', { 'aria-label': 'Chapters' }, NAV.map(({ id, t, first, all }) => h('a' + (all?.every((s) => S.lessons[s.id]) ? '.done' : '') + (id === 'lab' ? '.play' : ''), { href: first ? '#/home/' + first : '#/' + id, ...((n === id || (id === 'lab' && (n === 'arm' || n === 'ai'))) && { 'aria-current': 'page' }), ...(first && { onclick: (e) => { if (room?.arm && room.step) { e.preventDefault(); room.go(first); } } }) }, t))),
    h('div.bar-end', snd, h('a.gh', { href: `https://github.com/${REPO}`, target: '_blank', rel: 'noopener' }, 'GitHub'))); const cur = bar.querySelector('[aria-current]'); if (cur) cur.parentElement.scrollLeft = cur.offsetLeft - cur.parentElement.offsetLeft - 40;
}
const loading = (t) => h('div.loading', { role: 'status' }, h('i'), t);
const failed = (e) => h('div.failed', h('h2', 'The robots could not load'), h('p', e.message), h('button.btn.primary', { onclick: () => location.reload() }, 'Try again'));

// ---------- all three brains ----------
async function armPage() { const mine = page, B = (front = new ArmPage(main, { stage: theStage(), sound })); mine.off = () => { B.close(); front = null; }; try { await B.open(); } catch (e) { if (!B.dead) main.append(failed(e)); } }

// ---------- the room ----------
async function home(arg) {
  const mine = page, R = (room = new Room(main, { S, save, stage: theStage(), sound, at: arg, onStep: drawBar, ai: tutor })); R.tutor = () => { if (!tutor.pick) return null; const [provider, model] = tutor.pick.split('|'); return { name: tutor.name, body: { provider, model } }; };
  mine.off = () => { R.close(); room = null; }; try { await R.open(); } catch (e) { if (!R.dead) main.append(failed(e)); }
}
async function labPage(arg) { const mine = page, L = (lab = new Lab(main, { S, stage: theStage(), sound, ai: tutor, client: () => S.client, local: S.local })); mine.off = () => { L.close(); lab = null; }; try { await L.open(arg); } catch (e) { if (!L.dead) main.append(failed(e)); } }

// ---------- playground ----------
function live(kind) {
  const c = { log: [], visited: S.visited, dist: undefined, state: {} }, ctx = { state: c.state, emit(type, data) { c.log.push({ type, ...data }); if (c.log.length > 4000) c.log.splice(0, 1000); } };
  return { c, ctx, async load(host) { const st = theStage(); st.show([]); st.mount(host); const v = await robot(kind); placeRobot(v); if (kind === 'so101') c.arm = ctx.arm = v.world; else { c.duck = ctx.duck = v.world; v.world.setWorld({ friction: 1, motor_strength: 1, extra_load_g: 0 }); v.world.sim.policyOn = true; if (v.world.policy !== v.world.stock) { v.world.policy = v.world.stock; v.world.policyName = 'velstand (Pollen Robotics)'; } } v.world.reset(); ctx.view = v; return v; } };
}
async function playground(kind) {
  kind = kind === 'so101' ? 'so101' : kind === 'custom' && custom ? 'custom' : 'microduck'; page.kind = kind; const mine = page;
  const host = h('div.stage.full'), dock = h('div.dock.tabs'), file = h('input', { type: 'file', multiple: true, hidden: true, onchange: () => { openFiles([...file.files]); file.value = ''; } });
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Robot' }, [['microduck', 'Microduck'], ['so101', 'SO-101 arm'], ...(custom ? [['custom', custom.name.replace(/\.\w+$/, '')]] : [])].map(([k, t]) => h('a', { href: '#/playground/' + k, ...(k === kind && { 'aria-current': 'true' }) }, t)));
  main.replaceChildren(h('div.workspace.play', host, h('div.play-top', h('h1.vh', 'Playground'), seg, h('button.btn.quiet', { onclick: () => file.click() }, 'Open a file'), file), dock));
  let ctl = null, dead = false; const st = theStage(); mine.off = () => { dead = true; ctl?.off(); st.onFrame = null; };
  if (kind === 'custom') {
    st.show([custom]); st.mount(host); const z = custom.size; st.look({ from: [z * 1.3, z * 0.9, z * 1.5], at: [0, custom.height * 0.42, 0], time: 0 });
    dock.replaceChildren(h('section.group', h('h3', custom.name), custom.missing.length ? h('p.hint', `${custom.missing.length} mesh ${custom.missing.length === 1 ? 'file is' : 'files are'} missing, so some parts are not drawn. Drop the whole robot folder to include them.`) : null, custom.joints.length ? h('div.grid6', custom.joints.slice(0, 40).map((j) => slider({ label: j.name.replace(/_/g, ' '), min: Math.round(j.lower * 57.2958), max: Math.round(j.upper * 57.2958), value: Math.round(custom.q[j.name] * 57.2958), unit: '°', oninput: (v) => { custom.q[j.name] = v / 57.2958; custom.pose(); } }))) : h('p.hint', 'This robot has no moving joints.'))); return;
  }
  const L = live(kind), ld = loading('Loading the robot'); host.append(ld); mine.live = L;
  try {
    const v = await L.load(host); if (dead) return; ld.remove(); st.show([v]); if (kind === 'microduck') st.follow = v; const frame = (t) => st.look({ ...SHOT[kind], time: t, shift: tutor.open && innerWidth > 900 ? -0.12 : 0 }); frame(0.9); mine.onTutor = () => frame(0.6);
    const tabs = kind === 'so101' ? [['Hand', ['hand']], ['Joints', ['joints']], ['Expert', ['pick']], ['Test', ['armtest']], ['Real arm', ['real']]] : [['Drive', ['drive']], ['Push', ['push']], ['World', ['world']], ['Policy', ['policy']], ['Test', ['ducktest']]];
    const body = h('div'), tb = h('div.tabbar', { role: 'tablist' }); const pick = (i) => { ctl?.off(); ctl = controls(tabs[i][1], L.ctx); if (ctl.groups.length === 1 && ctl.groups[0].firstChild.textContent === tabs[i][0]) ctl.groups[0].firstChild.remove(); body.replaceChildren(...ctl.groups); [...tb.children].forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; }); };
    tb.append(...tabs.map(([t], i) => h('button', { role: 'tab', onclick: () => pick(i), onkeydown: (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); const j = (i + d + tabs.length) % tabs.length; pick(j); tb.children[j].focus(); } } }, t))); dock.replaceChildren(tb, body); pick(0); st.onFrame = () => ctl?.frame();
  } catch (e) { if (!dead) { ld.remove(); host.append(failed(e)); } }
}
async function openFiles(files) {
  try {
    const onnx = files.find((f) => /\.onnx$/i.test(f.name));
    if (onnx) { const p = await policyFrom(await onnx.arrayBuffer()); if (location.hash !== '#/playground/microduck') { location.hash = '#/playground/microduck'; await wait(50); } const d = await robot('microduck'); await wait(300); d.world.policy = p; d.world.policyName = onnx.name; d.world.reset(); toast(`${onnx.name} is now driving the duck.`); return; }
    const { openRobot } = await import('./drop.js'); custom = await openRobot(files); if (location.hash === '#/playground/custom') route(); else location.hash = '#/playground/custom';
  } catch (e) { toast(e.message); }
}

// ---------- library ----------
function library() {
  let topic = 'All'; const q = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search resources', oninput: () => draw() }), list = h('ul.res'), chips = h('div.chips', { role: 'group', 'aria-label': 'Topic' });
  const draw = () => { const r = search(q.value).filter((x) => topic === 'All' || x.topics.includes(topic)); chips.replaceChildren(...TOPICS.map((t) => h('button', { 'aria-pressed': String(t === topic), onclick: () => { topic = t; draw(); } }, t)));
    list.replaceChildren(...(r.length ? r.map((x) => h('li', h('a', { href: x.url, target: '_blank', rel: 'noopener', onclick: () => {} }, h('div', h('h2', x.title), h('p', x.about)), h('dl', h('div', h('dt', 'From'), h('dd', x.by)), h('div', h('dt', 'Type'), h('dd', x.kind)), h('div', h('dt', 'Needs'), h('dd', x.need))), icon('out')))) : [h('li.none', 'Nothing matches. Try a shorter word.')])); };
  main.replaceChildren(h('div.page', h('header.page-head', h('h1', 'Library'), h('p', `${RESOURCES.length} open guides, courses, code and models. Every link goes to the people who made it.`)), h('div.find', q, chips), list, h('p.credits', 'Robots in this app: SO-101 by The Robot Studio (Apache 2.0). Microduck by Pollen Robotics (software and policies Apache 2.0, 3D model CC BY-NC-SA 4.0, for non-commercial use only). Physics by MuJoCo. ', madeBy()))); draw();
}

// ---------- what the tutor can do here ----------
const FRONT = ['page_state', 'look_at_table', 'move_cube', 'run_brain', 'reset_table', 'move_duck'];
async function runTool(name, a) {
  const go = async (hash) => { if (location.hash !== hash) location.hash = hash; for (let i = 0; i < 200; i++) { await wait(60); if (page?.ready) return; } };
  const need = async (kind) => { if (kind === 'so101' && room) { room.skipIntro(); return room.view; } const k = page?.name === 'playground' ? page.kind : null; if (k !== kind) await go(kind === 'so101' ? '#/home' : '#/playground/' + kind); if (kind === 'so101' && room) { room.skipIntro(); return room.view; } const v = await robot(kind); if (kind === 'microduck' && v.world.sim.fallen) v.world.reset(); return v; };
  if (lab?.w && ['look_at_table', 'page_state'].includes(name)) return { page: 'wander', note: 'Wander is open. Use the lab_ tools here.', ...(await lab.tool('lab_state', {})) }; // looking never leaves the page
  if (name.startsWith('lab_')) { if (!lab) await go('#/lab'); for (let i = 0; i < 400 && !page?.ready; i++) await wait(60); if (!lab?.w) throw new Error('Wander did not open.'); return lab.fromAI(name, a); }
  if (name === 'go_to_step' && a.id === 'ways') { await go('#/arm'); return front.state(); }
  if (front && FRONT.includes(name)) return name === 'page_state' ? front.state() : front.tool(name, a);
  if ((!room || room.introOn) && ['look_at_table', 'move_cube', 'run_brain', 'reset_table'].includes(name) || ['run_brain', 'reset_table', 'move_duck'].includes(name)) { await go('#/arm'); if (!front) throw new Error('The page did not open.'); return front.tool(name, a); }
  const emit = (t, d) => page?.live?.ctx.emit(t, d), r = Math.PI / 180;
  switch (name) {
    case 'page_state': return room ? { page: 'room', ...room.state(), pieces_on_screen: room.pieces.live.map((p) => p.spec) } : { page: page?.name, robot: page?.kind && views[page.kind] ? views[page.kind].world.state() : null };
    case 'look_at_table': room.agentLog?.('Looked at the table'); return room.table();
    case 'move_cube': { room.agentLog?.(stepText(name, a)); const r = await room.moveCube(a); if (r.worked) room.flag('agentDone'); return r; }
    case 'compose': await need('so101'); return room.compose(a);
    case 'go_to_step': { await need('so101'); if (!STEPS.some((s) => s.id === a.id)) throw new Error('Steps: ' + STEPS.map((s) => s.id).join(', ')); room.go(a.id); return room.state(); }
    case 'run_model': await need('so101'); if ('cover' in a) room.covered = { none: null, table: 0, wrist: 1 }[a.cover] ?? null; return room.tell(a.sentence);
    case 'test_model': await need('so101'); return room.testModel({ tries: a.tries || 10, sentence: a.sentence, cover: { none: null, table: 0, wrist: 1 }[a.cover] ?? null });
    case 'show_teacher': await need('so101'); return room.teach(a);
    case 'show_robot': if (a.robot === 'so101') return (await need('so101')).world.state(); await go('#/playground/microduck'); return views.microduck.world.state();
    case 'arm_move_joints': { const v = await need('so101'), w = v.world; room?.takeOver(); const q = [...w.sim.target]; ['shoulder_pan', 'shoulder_lift', 'elbow_flex', 'wrist_flex', 'wrist_roll', 'gripper'].forEach((j, i) => { if (Number.isFinite(a[j])) q[i] = a[j] * r; }); await w.moveTo(q, q[5]); return w.state(); }
    case 'arm_reach': { const w = (await need('so101')).world, p = w.reach([a.x, a.y, a.z]); if (!p) throw new Error('The arm cannot reach that point with its fingers pointing down.'); await p; return w.state(); }
    case 'arm_pick_place': { const w = (await need('so101')).world; if (w.sim.success) w.newCube(); const x = await w.pick(a.camera_error_mm || 0); emit('pick', x); return x; }
    case 'arm_evaluate': { const w = (await need('so101')).world, x = await w.evaluate(a); emit('arm_eval', { err: a.camera_error_mm || 0, rate: x.rate_pct }); return x; }
    case 'arm_reset': { const w = (await need('so101')).world; w.reset(); return w.state(); }
    case 'duck_command': { const w = (await need('microduck')).world, s = a.seconds || 3; w.drive(a.forward || 0, a.sideways || 0, a.turn || 0, s); await wait(s * 1000 + 300); return w.state(); }
    case 'duck_push': { const w = (await need('microduck')).world, d = (a.direction_deg || 0) * r + w.sim.pose.yaw; w.sim.push(a.speed * Math.cos(d), a.speed * Math.sin(d)); emit('push', {}); await wait(2000); return w.state(); }
    case 'duck_world': return (await need('microduck')).world.setWorld(a);
    case 'duck_evaluate': { const w = (await need('microduck')).world, x = await w.evaluate(a); emit('duck_eval', { rate: x.rate_pct, changed: Object.values(x.world).join() !== '1,1,0' }); return x; }
    case 'duck_reset': { const w = (await need('microduck')).world; w.setWorld({ friction: 1, motor_strength: 1, extra_load_g: 0 }); w.reset(); return w.state(); }
    case 'find_resources': return search(a.query).slice(0, 8).map(({ title, by, url, about }) => ({ title, by, url, about }));
  }
  throw new Error('Unknown tool');
}
const focusTab = () => S.client && post('/api/focus', { client: S.client }).catch(() => {});
/** The local server asks for a new tab when nobody can see this one, so it needs to know, and which scene is here. */
const tellSeen = () => S.client && post('/api/focus', { client: S.client, visible: document.visibilityState === 'visible', scene: lab?.w ? lab.link() : '' }).catch(() => {});
function connect() {
  if (!S.local) return;
  addEventListener('focus', focusTab); document.addEventListener('visibilitychange', tellSeen);
  const es = new EventSource('/api/events');
  es.onmessage = async (m) => { const e = JSON.parse(m.data); if (e.kind === 'hello') { S.client = e.id; tutor.setBusy(false); tellSeen(); if (document.hasFocus()) focusTab(); } else if (e.kind === 'moved') { if (document.hidden && !lab?.asking && !lab?.busy && !lab?.keeps) location.replace('/moved.html'); } else if (e.kind === 'tool') { let out; const st = theStage(); st.job(1); try { out = { id: e.id, result: await runTool(e.name, e.args || {}) }; } catch (x) { out = { id: e.id, error: x.message }; } finally { st.job(-1); } post('/api/tool-result', out).catch(() => {}); } };
}

// ---------- router ----------
async function route() {
  const [name = 'home', arg] = location.hash.replace(/^#\/?/, '').split('/'), known = ['home', 'arm', 'ai', 'lab', 'playground', 'library'];
  let to = name === 'wander' ? 'lab' : known.includes(name) ? name : 'home'; if (name === 'compare' || (S.local ? to === 'ai' : to === 'arm')) to = 'lab'; page?.off?.(); if (stage) { stage.onFrame = null; stage.setCover(0); if (to === 'library') stage.unmount(); } for (const v of Object.values(views)) { v.world.onTick = null; v.marker.visible = false; if (v.world.sim.busy) v.world.reset(); }
  document.title = NAMES[to] + ' · Physical AI 101';
  const p = (page = { name: to, kind: to === 'playground' ? arg || 'microduck' : null }); S.visited.add(to); document.body.dataset.page = to; if (['home', 'lab'].includes(to) && tutor.open) tutor.toggle(false); drawBar(); scrollTo(0, 0);
  await { arm: armPage, ai: async () => main.replaceChildren((await import('./install.js')).ownAi()), home: () => home(arg), lab: () => labPage(arg), playground: () => playground(arg), library }[to](); p.ready = true;
  dockSize.disconnect(); if (page === p && to !== 'arm') { const d = $('.workspace .dock'); if (d) dockSize.observe(d); stage?.setCover(coverOf()); }
}
const dockSize = new ResizeObserver(() => stage?.setCover(coverOf()));
const coverOf = () => { const d = $('.workspace .dock'); return d && innerWidth > 900 ? d.offsetHeight + (d.offsetHeight ? 24 : 0) : 0; };
let depth = 0; addEventListener('dragenter', (e) => { if (e.dataTransfer?.types.includes('Files')) { depth++; document.body.classList.add('dropping'); } });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dropping'); } }); addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => { e.preventDefault(); depth = 0; document.body.classList.remove('dropping'); const { filesFrom } = await import('./drop.js'); const f = await filesFrom(e.dataTransfer); if (!f.length) return; if (lab?.P && f.length === 1 && !/\.(urdf|xml|onnx|zip|stl)$/i.test(f[0].name)) lab.openFile(f[0]); else openFiles(f); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && tutor.open) tutor.toggle(false); });
S.local = await getJSON('/api/health').then((r) => r.name === 'physicalai101', () => false); document.body.classList.add('no-chat', S.local ? 'local' : 'web');
let kept = {}; try { kept = JSON.parse(localStorage.getItem('progress') || '{}'); } catch { /* start fresh */ } Object.assign(S, S.local ? await getJSON('/api/state').catch(() => ({})) : kept); S.lessons ??= {}; addEventListener('hashchange', route); route(); connect();
const cue = new Cue(() => ({ room, front, lab }), (p) => stage.screen(p));
if (location.search.includes('debug')) window.studio = { S, views, stage: () => stage, page: () => page, runTool, openFiles, tutor, sound, cue, get room() { return room; }, get lab() { return lab; }, get front() { return front; } };
