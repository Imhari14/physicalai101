// Reads joint positions from a real SO-101 over USB so the simulated arm can copy it.
// Read only: the single instruction this file ever sends is "read present position" (0x02). It cannot move the arm.
const READ = 0x02, POS = 56, TICKS = 4096;
export const readPacket = (id) => { const b = [id, 4, READ, POS, 2]; return new Uint8Array([0xff, 0xff, ...b, ~b.reduce((a, x) => a + x, 0) & 0xff]); };
/** Finds one valid position reply for this motor in the received bytes. */
export function parseReply(buf, id) { for (let i = 0; i + 8 <= buf.length; i++) if (buf[i] === 0xff && buf[i + 1] === 0xff && buf[i + 2] === id && buf[i + 3] === 4) { let s = 0; for (let k = 2; k < 7; k++) s += buf[i + k]; if ((~s & 0xff) === buf[i + 7]) return buf[i + 5] | (buf[i + 6] << 8); } return null; }
/** LeRobot calibration puts tick 2048 at the middle of each joint's travel. The gripper's middle is about 45 degrees open. */
export const toRadians = (ticks, joint) => ((ticks & 0x7fff) - TICKS / 2) * 2 * Math.PI / TICKS + (joint === 5 ? 0.785 : 0);
export const supported = () => 'serial' in navigator;
export class RealArm {
  async open(port) { this.port = port || await navigator.serial.requestPort(); await this.port.open({ baudRate: 1000000 }); this.reader = this.port.readable.getReader(); this.writer = this.port.writable.getWriter(); this.buf = []; this.alive = true; this.pump(); }
  async pump() { try { while (this.alive) { const { value, done } = await this.reader.read(); if (done) break; this.buf.push(...value); if (this.buf.length > 256) this.buf.splice(0, this.buf.length - 256); } } catch { this.alive = false; } }
  async read(id, ms = 40) { this.buf.length = 0; await this.writer.write(readPacket(id)); const t = performance.now(); while (performance.now() - t < ms) { const v = parseReply(this.buf, id); if (v !== null) return v; await new Promise((r) => setTimeout(r, 1)); } return null; }
  /** Calls back with six joint angles until closed. Missing motors come back as null. */
  async stream(onPose) { while (this.alive) { const q = []; for (let i = 0; i < 6 && this.alive; i++) { const t = await this.read(i + 1); q.push(t === null ? null : toRadians(t, i)); } if (this.alive) onPose(q); await new Promise((r) => setTimeout(r, 10)); } }
  async close() { this.alive = false; try { await this.reader?.cancel(); this.reader?.releaseLock(); this.writer?.releaseLock(); await this.port?.close(); } catch { /* already unplugged */ } }
}
