// A Free play scene written as plain text, so it fits in a link and an AI can copy it without mistakes.
// name:Breakfast;place:comfy_cafe,0,oak;arm:0,0,0;duck:0.05,0.42,0;put:kitchenware_bowl_q01,0.25,-0.05,0
const enc = (t) => encodeURIComponent(t).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()), nums = (a) => a.map((v) => +(+v).toFixed(3)).join(',');
export function toText(d) {
  const e = d.env || {}, o = ['name:' + enc(d.title)]; if (d.place?.id) o.push('place:' + [d.place.id, d.place.turn || 0, ...(d.place.table ? [d.place.table] : [])].join(','));
  for (const k of ['arm', 'duck']) if (d.robots?.[k]) o.push(`${k}:${nums(d.robots[k])}`); if (e.gravity !== undefined && e.gravity !== 9.81) o.push('gravity:' + e.gravity); if (e.grip !== undefined && e.grip !== 1) o.push('grip:' + e.grip); if (d.brain && d.brain !== 'walk') o.push('brain:' + d.brain);
  return [...o, ...d.things.map(([n, ...at]) => `put:${n},${nums(at)}`)].join(';');
}
/** Reads it back. Returns null when the text is not a scene. The caller still checks every value. */
export function fromText(s) {
  const d = { things: [], env: {}, robots: {} }; let found = false;
  for (const part of String(s).split(';')) {
    const i = part.indexOf(':'); if (i < 0) continue; const k = part.slice(0, i), v = part.slice(i + 1), a = v.split(',');
    if (k === 'name') { try { d.title = decodeURIComponent(v); } catch { d.title = v; } } else if (k === 'place') { d.place = { id: a[0], turn: +a[1] || 0, table: a[2] }; found = true; } else if (k === 'arm' || k === 'duck') d.robots[k] = a.map(Number); else if (k === 'gravity' || k === 'grip') d.env[k] = +v; else if (k === 'brain') d.brain = v; else if (k === 'put') { d.things.push([a[0], ...a.slice(1).map(Number)]); found = true; }
  }
  return found ? d : null;
}
