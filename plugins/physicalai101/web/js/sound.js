// Every sound is made here, from scratch, so there are no audio files. Movement itself is silent; only events make a sound.
export class Sound {
  constructor() { this.on = localStorage.getItem('sound') !== 'off'; const go = () => this.start(); addEventListener('pointerdown', go, { once: true, capture: true }); addEventListener('keydown', go, { once: true, capture: true }); }
  start() { if (this.c) return; const c = (this.c = new AudioContext()); this.out = c.createGain(); this.out.gain.value = this.on ? 0.55 : 0; const cmp = c.createDynamicsCompressor(); this.out.connect(cmp).connect(c.destination); }
  toggle() { this.on = !this.on; localStorage.setItem('sound', this.on ? 'on' : 'off'); this.start(); this.out.gain.setTargetAtTime(this.on ? 0.55 : 0, this.c.currentTime, 0.03); return this.on; }
  tone(f0, f1, dur, vol = 0.12, type = 'sine', at = 0) { if (!this.c) return; const c = this.c, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + 0.05); }
  pop(i = 0) { this.tone(420 + i * 70, 760 + i * 90, 0.09, 0.06, 'sine', i * 0.07); }
  tick() { this.tone(1900, 1200, 0.02, 0.03, 'square'); }
  wake(i = 0) { const n = [262, 330, 392, 440, 523, 659][i % 6]; this.tone(n, n * 1.003, 0.7, 0.12, 'triangle'); this.tone(n * 2, n * 2.01, 0.5, 0.04, 'sine', 0.03); }
  chime() { [523, 659, 784, 1047].forEach((n, i) => { this.tone(n, n, 0.9, 0.1, 'triangle', i * 0.09); }); }
  oops() { this.tone(330, 220, 0.25, 0.08, 'triangle'); this.tone(247, 165, 0.35, 0.08, 'triangle', 0.16); }
  whoosh() { this.tone(140, 520, 0.9, 0.05, 'sine'); this.tone(210, 780, 0.9, 0.025, 'triangle', 0.08); }
  thud() { this.tone(170, 55, 0.13, 0.22, 'sine'); }
  /** A small robot duck: a buzzy voice through two vowel filters, with a bend that carries the mood. */
  quack(mood = 'hi') {
    if (!this.c) return; const c = this.c, seq = { hi: [[1, 1.25], [1.15, 0.9]], happy: [[1, 1.4], [1.2, 1.6], [1.4, 1.9]], hm: [[0.8, 0.95]], sad: [[0.95, 0.6]], look: [[1.1, 1.3]] }[mood] || [[1, 1]];
    seq.forEach(([a, b], i) => { const t = c.currentTime + i * 0.17, o = c.createOscillator(), w = c.createOscillator(), wg = c.createGain(), g = c.createGain(); o.type = 'sawtooth'; w.frequency.value = 38; wg.gain.value = 26; w.connect(wg).connect(o.frequency); o.frequency.setValueAtTime(235 * a, t); o.frequency.exponentialRampToValueAtTime(235 * b, t + 0.13); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
      for (const [f, q] of [[950, 5], [1900, 7]]) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; o.connect(bp).connect(g); } g.connect(this.out); o.start(t); w.start(t); o.stop(t + 0.18); w.stop(t + 0.18); });
  }
}
