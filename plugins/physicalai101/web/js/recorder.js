// The two cameras of a recording, and the export. Pictures are drawn afterwards from the saved poses, so recording never slows the robots down.
import { castLight } from './lean.js';
import * as THREE from '../vendor/three/three.module.js'; import { RoomEnvironment } from '/vendor/three/RoomEnvironment.js'; import { RobotView } from './stage.js'; 
import { Backdrop, loadPlace } from './places.js'; import { FPS, CAMS, WIDTH, HEIGHT, datasetFiles } from './dataset.js'; import { Muxer, ArrayBufferTarget } from '../vendor/record/mp4-muxer.mjs';
const FLOOR = 0xe9ecf1, breathe = () => new Promise((r) => setTimeout(r));

/** The camera on the gripper, looking at the fingertips. */
export function wristCam(w, view) { const c = new THREE.PerspectiveCamera(72, WIDTH / HEIGHT, 0.01, 40); c.layers.enable(2); c.position.set(0.012, -0.062, -0.012); view.bodies[w.model.site_bodyid[w.arm.tcp]].add(c); c.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(c.position, new THREE.Vector3(0.012, 0, -0.105), new THREE.Vector3(0, 0, -1))); return c; }
/** A second copy of the table for the cameras. The Microduck is left out: these recordings are for the arm. */
export function makeScene(w) {
  const at = w.snap(), stub = { kind: 'lab', sim: { model: w.model, mj: w.mj }, prev: at, now: at, alpha: 1 }, view = new RobotView(stub), t = w.duck.trunk, own = new Set(w.items.map((i) => i.body));
  for (const it of w.items) for (const [g, m] of it.parts || []) { const o = castLight(new THREE.Mesh(g, m)); view.bodies[it.body].add(o); }
  view.bodies.forEach((b, i) => { if (i >= t && i < t + 16 && !own.has(i)) b.visible = false; });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.041, 0.045, 64), new THREE.MeshBasicMaterial({ color: 0x5b626d })); ring.position.set(...w.spot, 0.0008); view.place.add(ring);
  return { view, stub, wrist: wristCam(w, view), items: w.items.map((i) => ({ ...i })), env: { ...w.env }, foot: { ...w.foot } };
}

export class Cameras {
  constructor() {
    this.canvas = new OffscreenCanvas(WIDTH, HEIGHT); const r = (this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true })); r.setSize(WIDTH, HEIGHT, false); r.shadowMap.enabled = true; r.shadowMap.autoUpdate = false; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping;
    const s = (this.scene = new THREE.Scene()); s.background = new THREE.Color(FLOOR); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.55;
    const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(0.9, 1.5, 0.9); k.target.position.set(0.2, 0, 0); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.radius = 4; k.shadow.bias = -0.0002; k.shadow.normalBias = 0.002; Object.assign(k.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.1, far: 4 }); s.add(k, k.target);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ color: FLOOR, toneMapped: false })), sh = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.2 })); f.rotation.x = sh.rotation.x = -Math.PI / 2; f.position.y = -0.0006; sh.receiveShadow = true; s.add(f, sh); this.key = k; this.back = new Backdrop(r, s, k, [f, sh]); this.at = 'plain';
    this.front = new THREE.PerspectiveCamera(42, WIDTH / HEIGHT, 0.05, 40); this.foot = { x: 0, y: 0, yaw: 0 }; this.aim();
  }
  /** The front camera and the light stay in front of the arm, wherever the arm stands. */
  aim() { const f = this.foot, up = new THREE.Vector3(0, 1, 0), at = (x, y, z) => new THREE.Vector3(x, y, z).applyAxisAngle(up, f.yaw).add(new THREE.Vector3(f.x, 0, -f.y)); this.front.position.copy(at(0.68, 0.42, 0.04)); this.front.lookAt(at(0.17, 0.065, 0)); this.key.target.position.copy(at(0.2, 0, 0)); this.key.position.copy(this.back.sunAt).add(this.key.target.position); }
  /** Put the cameras in the same place as the table was. */
  async place(spec) {
    const id = spec?.id || 'plain', key = JSON.stringify(spec || 'plain'); if (this.at === key) return; const n = (this.n = (this.n || 0) + 1); this.at = key; try { if (id === 'plain') this.back.set(null, { time: 0 }); else if (this.back.now?.id === id) { this.back.setTable(spec.table); this.back.turn(spec.turn || 0); } else { const p = await loadPlace(id, 4096); if (n !== this.n) { p.map.dispose(); p.hdr.dispose(); return; } this.back.set(p, { turn: spec.turn || 0, table: spec.table, time: 0 }); } } catch (e) { this.at = null; throw e; }
    this.aim(); this.r.shadowMap.needsUpdate = true;
  }
  pose(scene, p) { if (this.on !== scene) { if (this.on) this.scene.remove(this.on.view.root); this.scene.add(scene.view.root); this.on = scene; this.foot = scene.foot || { x: 0, y: 0, yaw: 0 }; this.aim(); } scene.stub.prev = scene.stub.now = p; scene.view.update(); }
  /** The picture as plain pixels. Handing the canvas itself to the video encoder is much slower and can use up the graphics memory. */
  frame(name, timestamp) {
    this.draw(name); const gl = this.r.getContext(), W = WIDTH * 4; this.raw ??= new Uint8Array(W * HEIGHT); this.up ??= new Uint8Array(W * HEIGHT); gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, this.raw);
    for (let y = 0; y < HEIGHT; y++) this.up.set(this.raw.subarray((HEIGHT - 1 - y) * W, (HEIGHT - y) * W), y * W); return new VideoFrame(this.up, { format: 'RGBX', codedWidth: WIDTH, codedHeight: HEIGHT, timestamp, duration: Math.round(1e6 / FPS) });
  }
  draw(name) { this.r.render(this.scene, name === 'front' ? this.front : this.on.wrist); return this.canvas; }
  /** A few hundred pixels are enough for the average colour and spread. */
  colours() { const o = [], d = this.up; for (let y = 16; y < HEIGHT; y += 32) for (let x = 16; x < WIDTH; x += 32) { const i = (y * WIDTH + x) * 4; o.push([d[i] / 255, d[i + 1] / 255, d[i + 2] / 255]); } return o; }
}

async function pickCodec() {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make video files. Use a current Chrome or Edge.');
  for (const [codec, mux, name, extra] of [['avc1.42E01F', 'avc', 'h264', { avc: { format: 'avc' } }], ['av01.0.04M.08', 'av1', 'av1', {}]]) { const c = { codec, width: WIDTH, height: HEIGHT, bitrate: 2.5e6, framerate: FPS, latencyMode: 'quality', ...extra }; if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) return { c, mux, name }; }
  throw new Error('This browser cannot make video files. Use a current Chrome or Edge.');
}
/** Draws every episode through both cameras and returns all files of the dataset. */
export async function buildDataset(cams, name, episodes, onProgress, stopped = () => false, peek = () => {}) {
  const { c, mux, name: codec } = await pickCodec(), total = episodes.reduce((s, e) => s + e.n, 0); let bad = null, done = 0;
  const out = CAMS.map(() => { const m = new Muxer({ target: new ArrayBufferTarget(), video: { codec: mux, width: WIDTH, height: HEIGHT, frameRate: FPS }, fastStart: 'in-memory' }), e = new VideoEncoder({ output: (x, y) => m.addVideoChunk(x, y), error: (x) => (bad = x) }); e.configure(c); return { m, e }; }), rows = [];
  try {
    for (const ep of episodes) {
      await cams.place(ep.place);
      const img = Object.fromEntries(CAMS.map((n) => [n, []])), every = Math.max(1, Math.floor(ep.n / 12));
      for (let i = 0; i < ep.n; i++, done++) {
        if (stopped()) return null; if (bad) throw new Error('The video could not be made: ' + bad.message); cams.pose(ep.scene, ep.pose[i]); cams.r.shadowMap.needsUpdate = true;
        CAMS.forEach((n, k) => { const f = cams.frame(n, Math.round((done * 1e6) / FPS)); if (i % 8 === 0) peek(n); if (i % every === 0) img[n].push(...cams.colours()); out[k].e.encode(f, { keyFrame: done % 10 === 0 || i === 0 }); f.close(); });
        while (out.some((o) => o.e.encodeQueueSize > 6)) await breathe(); if (i % 8 === 0) { onProgress?.(done / total); await breathe(); }
      }
      rows.push({ ...ep, img });
    }
    for (const o of out) { await o.e.flush(); o.m.finalize(); } if (bad) throw new Error('The video could not be made: ' + bad.message);
    const files = {}; CAMS.forEach((n, k) => (files[`videos/observation.images.${n}/chunk-000/file-000.mp4`] = new Uint8Array(out[k].m.target.buffer))); return { ...files, ...datasetFiles({ name, episodes: rows, codec }) };
  } finally { for (const o of out) if (o.e.state !== 'closed') o.e.close(); }
}
const X = { 'x-studio': '1' };
/** Writes the files into the datasets folder on this computer. info.json goes last, so a folder that has it is complete. */
export async function saveDataset(name, files) {
  const ask = async (url, opt) => { const r = await fetch(url, { method: 'POST', ...opt, headers: { ...X, ...opt.headers } }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'The files could not be saved.'); return j; };
  if (!document.body.classList.contains('local')) throw new Error('Saving needs the free version on your own computer. Your recordings stay here until you close the page.');
  const d = await ask('/api/datasets/new', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) }); let bytes = 0;
  for (const [path, data] of Object.entries(files)) { const b = typeof data === 'string' ? new TextEncoder().encode(data.replace(`# ${name}`, `# ${d.name}`)) : data; bytes += b.length; await ask(`/api/datasets/file?name=${encodeURIComponent(d.name)}&path=${encodeURIComponent(path)}`, { headers: { 'content-type': 'application/octet-stream' }, body: b }); } return { ...d, bytes };
}
