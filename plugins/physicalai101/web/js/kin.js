// Robot descriptions -> a common kinematic tree, plus forward kinematics.
// Reads URDF (SO-101) and MJCF (Microduck) with a small tag scanner, so it runs in Node and the browser.
// Tree node: { name, parent, pos, quat (w,x,y,z), joint: {name, axis, lower, upper} | null, visuals: [...], sites: [...] }
// Child frame = parent frame * T(pos, quat) * R(axis, q)   (URDF joint origin / MJCF body pos+quat).

const nums = (s, d) => (s == null ? d : s.trim().split(/\s+/).map(Number));
function tags(xml) {
  xml = xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  const out = []; const re = /<(\/?)([A-Za-z_][\w:-]*)([^>]*?)(\/?)>/g; let m;
  while ((m = re.exec(xml))) {
    const attrs = {}; m[3].replace(/([\w:-]+)\s*=\s*"([^"]*)"/g, (_, k, v) => (attrs[k] = v));
    out.push({ close: !!m[1], name: m[2], attrs, self: !!m[4] });
  }
  return out;
}

// ---------- math ----------
export const qmul = (a, b) => [a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3], a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2], a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1], a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0]];
export const qaxis = (ax, ang) => { const n = Math.hypot(...ax) || 1, s = Math.sin(ang / 2); return [Math.cos(ang / 2), (ax[0] / n) * s, (ax[1] / n) * s, (ax[2] / n) * s]; };
export const qrot = (q, v) => { const [w, x, y, z] = q, t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])]; return [v[0] + w * t[0] + (y * t[2] - z * t[1]), v[1] + w * t[1] + (z * t[0] - x * t[2]), v[2] + w * t[2] + (x * t[1] - y * t[0])]; };
export const rpyQuat = ([r, p, y]) => qmul(qaxis([0, 0, 1], y), qmul(qaxis([0, 1, 0], p), qaxis([1, 0, 0], r)));
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const compose = (A, B) => ({ p: add(A.p, qrot(A.q, B.p)), q: qmul(A.q, B.q) });

// ---------- URDF ----------
export function parseURDF(xml) {
  const T = tags(xml), links = {}, joints = [], colors = {};
  let link = null, joint = null, vis = null, mat = null;
  for (const t of T) {
    if (t.close) { if (t.name === 'link') link = null; if (t.name === 'joint') joint = null; if (t.name === 'visual') { if (vis?.file) link.visuals.push(vis); vis = null; } if (t.name === 'material') mat = null; continue; }
    if (t.name === 'link' && !joint) { link = links[t.attrs.name] = { name: t.attrs.name, visuals: [] }; if (t.self) link = null; }
    else if (t.name === 'joint' && !t.self && t.attrs.type) joint = { name: t.attrs.name, type: t.attrs.type, pos: [0, 0, 0], quat: [1, 0, 0, 0], axis: [1, 0, 0] }, joints.push(joint);
    else if (t.name === 'visual' && link) vis = { pos: [0, 0, 0], quat: [1, 0, 0, 0] };
    else if (t.name === 'material') { if (vis) vis.material = t.attrs.name; mat = t.self ? null : t.attrs.name; }
    else if (t.name === 'color' && mat) { colors[mat] = nums(t.attrs.rgba); if (vis) vis.rgba = colors[mat]; }
    else if (t.name === 'origin') { const o = vis || joint; if (o) { o.pos = nums(t.attrs.xyz, [0, 0, 0]); o.quat = rpyQuat(nums(t.attrs.rpy, [0, 0, 0])); } }
    else if (t.name === 'mesh' && vis) vis.file = t.attrs.filename.replace(/^package:\/\/[^/]+\//, '');
    else if (joint && t.name === 'parent') joint.parent = t.attrs.link;
    else if (joint && t.name === 'child') joint.child = t.attrs.link;
    else if (joint && t.name === 'axis') joint.axis = nums(t.attrs.xyz);
    else if (joint && t.name === 'limit') { joint.lower = +t.attrs.lower; joint.upper = +t.attrs.upper; }
  }
  for (const l of Object.values(links)) for (const v of l.visuals) if (!v.rgba && v.material) v.rgba = colors[v.material];
  const childOf = Object.fromEntries(joints.map((j) => [j.child, j]));
  const root = Object.keys(links).find((n) => !childOf[n]);
  const nodes = [];
  const walk = (name, parent) => {
    const j = childOf[name], idx = nodes.length;
    nodes.push({ name, parent, pos: j ? j.pos : [0, 0, 0], quat: j ? j.quat : [1, 0, 0, 0],
      joint: j && j.type !== 'fixed' ? { name: j.name, axis: j.axis, lower: j.lower, upper: j.upper } : null, visuals: links[name].visuals, sites: [] });
    for (const c of joints.filter((x) => x.parent === name)) walk(c.child, idx);
  };
  walk(root, -1);
  return { kind: 'urdf', nodes };
}

// ---------- MJCF ----------
export function parseMJCF(xml) {
  const T = tags(xml), meshes = {}, materials = {}, nodes = [], stack = [];
  let inWorld = false;
  for (const t of T) {
    const a = t.attrs;
    if (t.name === 'worldbody') { inWorld = !t.close; continue; }
    if (!inWorld) {
      if (!t.close && t.name === 'mesh' && a.file) meshes[a.name || a.file.replace(/\.[^.]+$/, '')] = a.file;
      if (!t.close && t.name === 'material' && a.name) materials[a.name] = nums(a.rgba, [0.7, 0.7, 0.7, 1]);
      continue;
    }
    if (t.name === 'body') {
      if (t.close) { stack.pop(); continue; }
      const idx = nodes.length;
      nodes.push({ name: a.name, parent: stack.length ? stack[stack.length - 1] : -1, pos: nums(a.pos, [0, 0, 0]), quat: nums(a.quat, [1, 0, 0, 0]), joint: null, visuals: [], sites: [] });
      if (!t.self) stack.push(idx);
      continue;
    }
    const cur = nodes[stack[stack.length - 1]];
    if (!cur || t.close) continue;
    if (t.name === 'joint' && (a.type || 'hinge') === 'hinge') { const r = nums(a.range, [-Math.PI, Math.PI]); cur.joint = { name: a.name, axis: nums(a.axis, [0, 0, 1]), lower: r[0], upper: r[1] }; }
    else if (t.name === 'geom' && a.mesh && (a.class === 'visual' || a.group === '2')) cur.visuals.push({ file: 'assets/' + meshes[a.mesh], pos: nums(a.pos, [0, 0, 0]), quat: nums(a.quat, [1, 0, 0, 0]), rgba: materials[a.material] || [0.7, 0.7, 0.7, 1] });
    else if (t.name === 'site') cur.sites.push({ name: a.name, pos: nums(a.pos, [0, 0, 0]), quat: nums(a.quat, [1, 0, 0, 0]) });
  }
  return { kind: 'mjcf', nodes };
}

// ---------- forward kinematics ----------
// q: { jointName: radians }. base: optional {p, q} for the root. Returns world frames for every node.
export function fkTree(model, q = {}, base = { p: [0, 0, 0], q: [1, 0, 0, 0] }) {
  const W = new Array(model.nodes.length);
  model.nodes.forEach((n, i) => {
    let F = compose(n.parent < 0 ? base : W[n.parent], { p: n.pos, q: n.quat });
    if (n.joint) F = { p: F.p, q: qmul(F.q, qaxis(n.joint.axis, q[n.joint.name] || 0)) };
    W[i] = F;
  });
  return W;
}
export function frameOf(model, W, name) { const i = model.nodes.findIndex((n) => n.name === name); return i < 0 ? null : W[i]; }
export function siteFrame(model, W, siteName) {
  for (let i = 0; i < model.nodes.length; i++) for (const s of model.nodes[i].sites) if (s.name === siteName) return compose(W[i], { p: s.pos, q: s.quat });
  return null;
}
export const jointsOf = (model) => model.nodes.filter((n) => n.joint).map((n) => n.joint);
