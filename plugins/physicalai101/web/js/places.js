// Real places around the robots. A photographed room is the background and also the light, so the robots look like they are standing in it.
import * as THREE from '../vendor/three/three.module.js'; import { HDRLoader } from '/vendor/three/HDRLoader.js';
const DL = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/', ROOM_FLOOR = -0.74, CAM_H = 1.6, PLAIN = 0xe9edf1, cl = (x, a, b) => Math.min(b, Math.max(a, x));
/** The table: x0, x1, y0, y1 in metres, in robot coordinates. */
export const TABLE = [-0.42, 0.92, -0.68, 0.84], TABLE_H = -ROOM_FLOOR;
/** What the robots stand on: the real ground of the place, or a worktop. */
export const TABLES = [['none', 'The ground'], ['oak', 'Oak'], ['walnut', 'Dark wood'], ['white', 'White'], ['steel', 'Steel']];
export const okPlace = (id) => /^[a-z0-9_-]{2,60}$/i.test(id);

let listP; export const places = () => (listP ??= Promise.all(['starters', 'catalog'].map((f) => fetch(`/places/${f}.json`).then((r) => r.json()))).then(([starters, all]) => ({ starters, all, by: new Map([...starters.map((s) => [s.id, s]), ...all.map(([id, name, inside]) => [id, { id, name, view: 0.5, table: 'none', far: inside ? 6 : 40, remote: true }])]) })).catch((e) => { listP = null; throw e; }));
export const thumbOf = (id, local) => (local ? `/places/${id}.thumb.webp` : `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=320&height=160&format=webp`);
/** Places the learner brought: a 360° photo or a 3D scan. They stay in this browser tab. */
export const own = new Map(); let ownN = 0;

const half = THREE.DataUtils.fromHalfFloat, lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** Where the light comes from: how bright the room is overall, and the direction and colour of its strongest light. */
export function readLight(d, w, h) {
  const W = 32, H = 16, cell = Array.from({ length: W * H }, () => [0, 0, 0, 0]); let up = 0, all = 0;
  for (let y = 0; y < h; y++) { const t = ((y + 0.5) / h) * Math.PI, s = Math.sin(t), c = Math.cos(t); for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, r = d(i), g = d(i + 1), b = d(i + 2), k = cell[Math.floor((y / h) * H) * W + Math.floor((x / w) * W)], L = lum(r, g, b) * s; k[0] += r * s; k[1] += g * s; k[2] += b * s; k[3] += s; if (c > 0) { up += L * c; all += s * c; } } }
  let best = 0, at = 0; for (let i = 0; i < W * H * 0.55; i++) { const k = cell[i], L = lum(k[0], k[1], k[2]) / k[3]; if (L > best) { best = L; at = i; } }
  const mean = Math.max(1e-4, up / all), t = ((Math.floor(at / W) + 0.5) / H) * Math.PI, a = (((at % W) + 0.5) / W - 0.5) * 2 * Math.PI, k = cell[at], m = Math.max(k[0], k[1], k[2]) || 1, power = cl((best * cell[at][3]) / (up + 1e-6) * Math.cos(Math.min(t, 1.2)) * 1.6, 0, 1);
  return { mean, angle: a, height: cl(Math.PI / 2 - t, 0.75, 1.35), color: [k[0] / m, k[1] / m, k[2] / m].map((v) => 0.55 + 0.45 * v), power };
}
/** Light for a normal photo, which has no true brightness: the bright parts are made brighter again. */
async function lightFromPicture(bmp) {
  const w = 256, h = 128, c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h); const p = x.getImageData(0, 0, w, h).data, o = new Uint16Array(w * h * 4);
  for (let i = 0; i < w * h * 4; i += 4) { const v = [p[i], p[i + 1], p[i + 2]].map((q) => ((q / 255) ** 2.2)), L = Math.max(...v), k = 1 + 9 * cl((L - 0.75) / 0.25, 0, 1) ** 2; for (let j = 0; j < 3; j++) o[i + j] = THREE.DataUtils.toHalfFloat(v[j] * k); o[i + 3] = 15360; }
  const t = new THREE.DataTexture(o, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.flipY = true; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
async function grab(url) { const c = url.startsWith('/') ? null : await caches.open('places-v1').catch(() => null); let r = await c?.match(url); if (!r) { r = await fetch(url).catch(() => null); if (!r?.ok) throw new Error('That place did not load. Check your connection.'); await c?.put(url, r.clone()).catch(() => {}); } return r; }

/** Loads one place: the picture, its light and how far away its walls are. */
export async function loadPlace(id, width = 8192) {
  const mine = own.get(id), info = mine || (await places()).by.get(id); if (!info) throw new Error('There is no place with that name.'); const root = info.remote ? null : `/places/${id}`;
  const [blob, raw] = mine ? [mine.blob, null] : await Promise.all([grab(root ? root + '.webp' : `${DL}extra/Tonemapped%20JPG/${id}.jpg`).then((r) => r.blob()), grab(root ? root + '.hdr' : `${DL}hdr/1k/${id}_1k.hdr`).then((r) => r.arrayBuffer())]);
  const img = await createImageBitmap(blob, { resizeWidth: width, resizeHeight: width / 2, resizeQuality: 'medium', imageOrientation: 'none' }); let hdr;
  if (raw) { const o = new HDRLoader().parse(raw); hdr = new THREE.DataTexture(o.data, o.width, o.height, THREE.RGBAFormat, o.type); hdr.flipY = true; hdr.magFilter = hdr.minFilter = THREE.LinearFilter; hdr.needsUpdate = true; } else hdr = await lightFromPicture(img);
  hdr.mapping = THREE.EquirectangularReflectionMapping; hdr.colorSpace = THREE.LinearSRGBColorSpace; const { data, width: w, height: h } = hdr.image, light = readLight((i) => half(data[i]), w, h);
  const map = new THREE.Texture(img); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = map.magFilter = THREE.LinearFilter; map.wrapS = THREE.RepeatWrapping; map.needsUpdate = true; map.onUpdate = () => { map.onUpdate = null; setTimeout(() => img.close()); };
  const c = new OffscreenCanvas(32, 16), x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 16); const p = x.getImageData(0, 0, 32, 16).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += lum(p[i], p[i + 1], p[i + 2]); return { id, name: info.name, map, hdr, light, bright: s / 512 / 255, view: info.view ?? 0.5, far: info.far || 6 };
}
/** A 360° photo from a phone or camera. It never leaves this computer. */
export async function addPhoto(file) {
  if (file.size > 60e6) throw new Error('That picture is too big. Keep it under 60 MB.'); const b = await createImageBitmap(file).catch(() => null); if (!b) throw new Error('The browser could not open that picture.'); const r = b.width / b.height; b.close();
  if (Math.abs(r - 2) > 0.06) throw new Error('That is a normal photo. A place needs a 360° photo, which is exactly twice as wide as it is high.'); const id = `mine-${++ownN}`; own.set(id, { id, name: file.name.replace(/\.\w+$/, '').slice(0, 40) || 'My room', blob: file, view: 0.5, far: 5, table: 'none' }); return id;
}
export const addScan = (name, blob) => { const id = `mine-${++ownN}`; own.set(id, { id, name, blob, view: 0.5, far: 5, table: 'oak', scan: true }); return id; };

// ---------- the table ----------
const mats = new Map(), texLoad = new THREE.TextureLoader();
function topMaterial(kind) {
  if (mats.has(kind)) return mats.get(kind); const flat = { steel: { color: 0x7d848d, metalness: 0.75, roughness: 0.36 }, white: { color: 0xe6e4df, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.25 } }[kind]; if (flat) { mats.set(kind, new THREE.MeshPhysicalMaterial(flat)); return mats.get(kind); }
  const t = (s, srgb) => { const x = texLoad.load(`/places/tables/${kind}_${s}.webp`); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.setScalar(1.1); x.anisotropy = 8; if (srgb) x.colorSpace = THREE.SRGBColorSpace; return x; };
  const m = new THREE.MeshPhysicalMaterial({ map: t('d', true), normalMap: t('n'), roughnessMap: t('r'), clearcoat: 0.12, clearcoatRoughness: 0.35 }); mats.set(kind, m); return m;
}
function makeTable() {
  const [x0, x1, y0, y1] = TABLE, W = x1 - x0, D = y1 - y0, r = 0.07, s = new THREE.Shape(), a = -W / 2, b = -D / 2, c = W / 2, d = D / 2; s.moveTo(a + r, b); s.lineTo(c - r, b); s.quadraticCurveTo(c, b, c, b + r); s.lineTo(c, d - r); s.quadraticCurveTo(c, d, c - r, d); s.lineTo(a + r, d); s.quadraticCurveTo(a, d, a, d - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b);
  const g = new THREE.Group(), geo = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 10 }); geo.rotateX(-Math.PI / 2); geo.translate(0, -0.0356, 0); const top = new THREE.Mesh(geo, topMaterial('oak')); top.receiveShadow = true; g.add(top); // Rooms with soft light throw almost no shadow, and then things seem to float. This keeps a soft one under everything.
  const under = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.03, D - 0.03), new THREE.ShadowMaterial({ opacity: 0.3 })); under.rotation.x = -Math.PI / 2; under.position.y = 0.0004; under.receiveShadow = true; under.raycast = () => {}; g.add(under);
  const leg = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.5, metalness: 0.4 }), H = TABLE_H - 0.036; for (const i of [-1, 1]) for (const j of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.055, H, 0.055), leg); l.position.set(i * (W / 2 - 0.09), -0.036 - H / 2, j * (D / 2 - 0.09)); g.add(l); }
  g.position.set((x0 + x1) / 2, 0, -(y0 + y1) / 2); g.userData.top = top; return g;
}

// ---------- the picture around everything ----------
// For every pixel: follow the line of sight to the floor or the wall of the room, then look up that point in the photo.
const FRAG = `
uniform sampler2D mapA, mapB; uniform vec4 A, B; uniform vec3 plain, spot; uniform float wave; uniform vec4 box; uniform float shade; varying vec3 vP;
vec3 meet(vec3 o, vec3 r, float far, float F, vec3 C, out float onFloor) { vec3 q = o - C; float b = dot(q, r), t = -b + sqrt(max(0.0, b * b - dot(q, q) + far * far)); onFloor = 0.0; if (r.y < -1e-4) { float f = (F - o.y) / r.y; if (f < t) { t = f; onFloor = 1.0; } } return o + r * t; }
vec3 see(sampler2D m, vec4 P, vec3 o, vec3 r, out vec3 hit) { float fl; vec3 C = vec3(0.3, P.w + ${CAM_H.toFixed(3)}, 0.0); hit = meet(o, r, P.y, P.w, C, fl); if (P.z > 0.5) return plain; vec3 d = normalize(hit - C); vec3 c = texture2D(m, vec2(atan(d.z, d.x) * 0.15915494 + 0.5 + P.x, 0.5 - asin(clamp(d.y, -1.0, 1.0)) * 0.31830989)).rgb;
  vec2 e = abs(hit.xz - box.xy) - box.zw; float s = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0); return c * mix(1.0, mix(0.45, 1.0, smoothstep(-0.35, 0.45, s)), fl * step(P.w, -0.3) * shade); }
void main() { vec3 o = cameraPosition, r = normalize(vP - o), hb, ha; vec3 b = see(mapB, B, o, r, hb), c = b;
  if (wave < 90.0) { vec3 a = see(mapA, A, o, r, ha); float n = sin(hb.x * 5.0) * sin(hb.y * 6.0 + 1.0) * sin(hb.z * 5.0 + 2.0) * 0.18, d = distance(hb, spot) + n, k = smoothstep(wave + 0.05, wave - 0.25, d), g = smoothstep(0.45, 0.0, abs(d - wave)); c = mix(a, b, k) + vec3(1.0, 0.78, 0.22) * g * g * 0.8; }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;
const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.needsUpdate = true;

export class Backdrop {
  /** `flat` are the plain floor meshes that a real place replaces. */
  constructor(renderer, scene, key, flat) {
    Object.assign(this, { r: renderer, scene, key, flat }); this.sunAt = new THREE.Vector3(0.7, 1.5, 0.9); this.home = { env: scene.environment, k: scene.environmentIntensity, fog: scene.fog, key: key.intensity, bg: scene.background, col: key.color.clone(), sun: this.sunAt.clone() };
    const [x0, x1, y0, y1] = TABLE; this.u = { mapA: { value: blank }, mapB: { value: blank }, A: { value: new THREE.Vector4(0, 6, 1, 0) }, B: { value: new THREE.Vector4(0, 6, 1, 0) }, plain: { value: new THREE.Color(PLAIN) }, spot: { value: new THREE.Vector3() }, wave: { value: 99 }, box: { value: new THREE.Vector4((x0 + x1) / 2, -(y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2) }, shade: { value: 1 } };
    const dome = (this.dome = new THREE.Mesh(new THREE.SphereGeometry(8, 24, 16), new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: FRAG }))); dome.frustumCulled = false; dome.renderOrder = -10; dome.raycast = () => {}; dome.visible = false; dome.onBeforeRender = (_, __, cam) => { dome.position.setFromMatrixPosition(cam.matrixWorld); dome.updateMatrixWorld(); dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, dome.matrixWorld); };
    this.table = makeTable(); this.table.visible = false; scene.add(dome, this.table); this.pm = new THREE.PMREMGenerator(renderer); this.now = null;
  }
  /** A worktop, or 'none' to stand on the ground of the place itself. */
  setTable(kind) {
    this.kind = kind = TABLES.some(([k]) => k === kind) ? kind : 'oak'; const ground = kind === 'none', [, soft] = this.flat; if (!ground) this.table.userData.top.material = topMaterial(kind); if (!this.now) return;
    this.table.visible = !ground; soft.visible = ground; soft.material.opacity = ground ? 0.34 : 0.2; this.u.B.value.w = ground ? 0 : ROOM_FLOOR; this.wide(ground ? 1.7 : 0.9);
  }
  /** How far around the robots there are shadows. */
  wide(r) { const c = this.key.shadow.camera; if (c.right === r) return; if (this.near0 === undefined) this.near0 = c.right; Object.assign(c, { left: -r, right: r, top: r, bottom: -r }); c.updateProjectionMatrix(); }
  /** Turn the room around the table, 0 to 1 is once around. */
  turn(t) { if (!this.now) return; this.t = t; const off = this.now.view - 0.1166 + t; this.u.B.value.x = off; this.scene.environmentRotation.set(0, off * 2 * Math.PI, 0); this.aim(); }
  aim() { const l = this.now.light, a = l.angle - (this.now.view - 0.1166 + this.t) * 2 * Math.PI, c = Math.cos(l.height); this.sunAt.set(Math.cos(a) * c, Math.sin(l.height), Math.sin(a) * c).multiplyScalar(1.9); }
  /** Change the place. The new one spreads out from `spot`. A place of null is the plain studio. */
  set(p, { turn = 0, table = 'oak', spot = [0.2, 0, 0], time = 1.7 } = {}) {
    this.finish?.(); const u = this.u, old = this.now, oldEnv = this.env, s = this.scene; if (p) { this.r.initTexture(p.map); this.env = this.pm.fromEquirectangular(p.hdr); p.hdr.dispose(); } else this.env = null;
    u.mapA.value = u.mapB.value; u.A.value.copy(u.B.value); u.mapB.value = p ? p.map : blank; u.B.value.set(0, p ? p.far : 6, p ? 0 : 1, p && table !== 'none' ? ROOM_FLOOR : 0); u.spot.value.set(...spot); this.now = p; this.t = turn; this.dome.visible = true; this.flat.forEach((f) => (f.visible = false)); s.fog = null; if (p) { if (!old && table !== 'none') { this.setTable(table); this.grow = 0; } else if (table !== 'none') this.table.visible = true; }
    const light = () => { if (p) { this.setTable(table); const night = cl((p.bright - 0.27) / 0.17, 0, 1), lit = (0.27 + 0.51 * night) * (1 - 0.4 * p.light.power); s.environment = this.env.texture; s.environmentIntensity = Math.min(2.2, lit / p.light.mean); this.key.color.setRGB(...p.light.color); this.key.intensity = (0.7 + 1.7 * p.light.power) * (0.5 + 0.5 * night); this.turn(turn); } else { const h = this.home; s.environment = h.env; s.environmentIntensity = h.k; s.environmentRotation.set(0, 0, 0); this.key.color.copy(h.col); this.key.intensity = h.key; this.sunAt.copy(h.sun); this.flat[1].material.opacity = 0.2; if (this.near0) this.wide(this.near0); } };
    return new Promise((ok) => { this.finish = () => { this.finish = null; light(); u.wave.value = 99; this.grow = null; this.table.scale.setScalar(1); this.table.visible = !!p && this.kind !== 'none'; if (old) { old.map.dispose(); oldEnv?.dispose(); } u.mapA.value = blank; if (!p) { this.dome.visible = false; this.flat.forEach((f) => (f.visible = true)); s.fog = this.home.fog; } ok(); }; if (p) this.turnOnly(turn); if (!time) this.finish(); else this.run = { t: 0, time, light, far: p ? Math.min(p.far * 2.2, 16) : 14 }; });
  }
  turnOnly(t) { this.u.B.value.x = this.now.view - 0.1166 + t; }
  step(dt) { if (!this.finish) return; const r = this.run; r.t += dt / r.time; const k = Math.min(1, r.t); this.u.wave.value = 0.6 + r.far * k ** 1.35; if (this.grow !== null && this.grow !== undefined) { this.grow = Math.min(1, this.grow + dt / 0.55); this.table.scale.setScalar(Math.max(0.01, 1 - (1 - this.grow) ** 3)); } if (r.light && k > 0.16) { r.light(); r.light = null; } if (k >= 1) this.finish(); }
  clear() { this.finish?.(); if (this.now) this.set(null, { time: 0 }); }
}
