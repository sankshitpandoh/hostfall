// All sound is synthesised; nothing is sampled or quoted.
export class Audio {
  ctx: AudioContext | null = null; muted = false; private out!: GainNode; private noise!: AudioBuffer; private crowd!: GainNode; private wind!: GainNode; private next = 0; private beat = 0; private prev = [0, 0, 0]; private owed = [0, 0, 0]; private last = 0;
  start() {
    if (this.ctx) { this.ctx.resume().catch(() => {}); return; }
    try { this.ctx = new AudioContext(); } catch { return; } const c = this.ctx; this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : .55; const lim = c.createDynamicsCompressor(); this.out.connect(lim).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (freq: number, q: number, lfo: number) => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; const o = c.createOscillator(), og = c.createGain(); o.frequency.value = lfo; og.gain.value = freq * .3; o.connect(og).connect(f.frequency); o.start(); s.connect(f).connect(g).connect(this.out); s.start(); return g; };
    this.crowd = loop(430, .8, .31); this.wind = loop(240, .5, .09);
  }
  mute(m: boolean) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : .55, this.ctx.currentTime, .05); }
  private burst(t: number, freq: number, q: number, dur: number, vol: number, type: BiquadFilterType = 'bandpass') { const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q; const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur); }
  private tone(t: number, a: number, b: number, dur: number, vol: number, type: OscillatorType = 'sine') { const c = this.ctx!, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + dur); const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur); }
  horn() { if (!this.ctx) return; const t = this.ctx.currentTime; [[0, 98], [.55, 131], [1.1, 117]].forEach(([d, f]) => { this.tone(t + d, f, f * .995, 1.1, .1, 'sawtooth'); this.tone(t + d, f * 1.5, f * 1.49, 1, .05, 'triangle'); }); }
  update(ev: number[] | null, alive: number, height: number, running: boolean) {
    const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime, dt = Math.min(.1, t - this.last); this.last = t; const near = 1 / (1 + height / 70);
    this.crowd.gain.setTargetAtTime(running ? Math.min(.3, Math.log10(1 + alive) * .06) * near : 0, t, .4); this.wind.gain.setTargetAtTime(.05 + .05 * (1 - near), t, .5);
    if (ev) for (let i = 0; i < 3; i++) { const n = ev[i] - this.prev[i]; if (n > 0) this.owed[i] = Math.min(60, this.owed[i] + n); this.prev[i] = ev[i]; }
    const take = (i: number, max: number) => { const n = Math.min(max, this.owed[i] * Math.min(1, dt * 9)), k = Math.floor(n) + +(Math.random() < n % 1); this.owed[i] = Math.max(0, this.owed[i] - Math.max(k, n)); return k; };
    for (let k = take(0, 3); k > 0; k--) { const f = 1700 + Math.random() * 3400, w = t + Math.random() * .05; this.burst(w, f, 14, .1 + Math.random() * .12, .3 * near); this.burst(w, 260 + Math.random() * 240, 1.5, .07, .2 * near); }
    for (let k = take(1, 2); k > 0; k--) this.burst(t + Math.random() * .05, 900 + Math.random() * 900, 1.2, .1, .12 * near);
    for (let k = take(2, 1); k > 0; k--) { this.tone(t, 95, 28, .7, .5 * near); this.burst(t, 420, .6, .8, .5 * near, 'lowpass'); }
    if (running) { if (this.next < t) this.next = t + .05; while (this.next < t + .15) { const p = [1, 0, 0, .5, 0, .6, 0, 0, .9, 0, .4, 0, .7, 0, .35, .35][this.beat++ % 16]; if (p) { this.tone(this.next, 82, 44, .3, .16 * p); this.burst(this.next, 180, 1, .07, .08 * p, 'lowpass'); } this.next += .21; } }
  }
  reset() { this.prev = [0, 0, 0]; this.owed = [0, 0, 0]; }
}
