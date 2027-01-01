// Plays back a real run of an AI: the same commands, in the same order, moving the simulated arm again.
import { getJSON } from './ui.js'; import { ARM_READY } from './sim.js';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const stepText = (name, a = {}) => name === 'move_cube' ? (a.to === 'hold' ? `Picks up ${a.cube}` : a.to === 'circle' ? `Puts ${a.cube} in the circle` : /^on_/.test(a.to || '') ? `Puts ${a.cube} on ${a.to.slice(3)}` : `Moves ${a.cube} to a free spot`) : name === 'move_duck' ? { walk: 'Walks the duck', push: 'Pushes the duck', quack: 'Makes the duck quack' }[a.do] || 'Moves the duck' : name === 'reset_table' ? 'Sets the table again' : 'Looks at the table';
export class Replay {
  constructor(R, { note, line }) { Object.assign(this, { R, note, line }); }
  stop() { this.off = true; this.R.takeOver?.(); }
  async play() {
    const d = await getJSON('/media/agent-run.json'); if (this.off) return null; if (this.note) this.note.replaceChildren(document.createElement('i'), `Recording of ${d.tool}, ${d.date}. Its waiting time is cut short.`);
    this.R.arm.reset({ cubes: d.cubes, pose: ARM_READY }); this.line('“' + d.goal + '”', 'you'); await wait(900); let ok = true;
    for (const e of d.events) { if (this.off) return null; if (e.text) { this.line(e.text, e.end ? 'end' : 'think'); await wait(e.end ? 200 : 1100); continue; } this.line(stepText(e.tool, e.args)); if (e.tool === 'move_cube') { const r = await this.R.moveCube(e.args).catch(() => ({ worked: false })); if (this.off) return null; ok = ok && r.worked; } else await wait(700); }
    return ok;
  }
}
