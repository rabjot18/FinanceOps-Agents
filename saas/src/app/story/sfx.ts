// Every sound in the story, synthesized with the Web Audio API (no audio files, nothing to license).
// Created on the presenter's first key press or click, because browsers only allow sound after a gesture.

type ToneOpts = { type?: OscillatorType; vol?: number; attack?: number; at?: number; slideTo?: number; vibrato?: number };
type NoiseOpts = { vol?: number; at?: number; freq?: number; q?: number; type?: BiquadFilterType; slideTo?: number };

export class Sfx {
  ctx: AudioContext;
  master: GainNode;
  private noiseBuf: AudioBuffer;
  private loops = new Map<string, { stop: () => void }>();
  private musicTimer: number | null = null;

  constructor() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  get now() { return this.ctx.currentTime; }
  resume() { void this.ctx.resume(); }
  setMuted(m: boolean) { this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.now, 0.02); }

  tone(freq: number, dur: number, o: ToneOpts = {}) {
    const t0 = this.now + (o.at ?? 0);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = o.type ?? "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
    if (o.vibrato) {
      const lfo = this.ctx.createOscillator(); const lg = this.ctx.createGain();
      lfo.frequency.value = 6; lg.gain.value = o.vibrato; lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t0); lfo.stop(t0 + dur);
    }
    const v = o.vol ?? 0.2, a = o.attack ?? 0.008;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise(dur: number, o: NoiseOpts = {}) {
    const t0 = this.now + (o.at ?? 0);
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = o.type ?? "bandpass"; f.frequency.setValueAtTime(o.freq ?? 1200, t0); f.Q.value = o.q ?? 1;
    if (o.slideTo) f.frequency.exponentialRampToValueAtTime(o.slideTo, t0 + dur);
    const g = this.ctx.createGain(); const v = o.vol ?? 0.2;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t0); src.stop(t0 + dur + 0.05);
  }

  // ───────── the effects ─────────
  pop() { this.tone(520, 0.16, { type: "sine", slideTo: 1100, vol: 0.28 }); this.tone(1300, 0.08, { type: "triangle", vol: 0.08, at: 0.04 }); }
  whoosh() { this.noise(0.5, { freq: 300, slideTo: 2600, q: 0.8, vol: 0.22 }); }
  ding() { this.tone(1320, 0.5, { type: "sine", vol: 0.16 }); this.tone(1760, 0.6, { type: "sine", vol: 0.1, at: 0.08 }); }
  coin() { this.tone(988, 0.08, { type: "square", vol: 0.07 }); this.tone(1319, 0.25, { type: "square", vol: 0.07, at: 0.08 }); }
  thud() { this.tone(110, 0.35, { type: "sine", slideTo: 45, vol: 0.5 }); this.noise(0.12, { freq: 400, vol: 0.18 }); }
  stamp() { this.tone(90, 0.3, { type: "square", slideTo: 40, vol: 0.25 }); this.noise(0.18, { freq: 900, q: 0.6, vol: 0.3 }); }
  tick() { this.noise(0.03, { freq: 3800, q: 6, vol: 0.18 }); }
  flip() { this.noise(0.16, { freq: 2400, slideTo: 900, q: 1.2, vol: 0.2 }); }
  rustle() { for (let i = 0; i < 6; i++) this.noise(0.09, { freq: 2600 + i * 200, q: 0.9, vol: 0.12, at: i * 0.07 }); }
  buzz() { this.tone(150, 0.32, { type: "square", vol: 0.08, vibrato: 30 }); this.noise(0.3, { freq: 180, q: 4, vol: 0.1 }); }
  slideWhistle() { this.tone(1500, 0.9, { type: "sine", slideTo: 220, vol: 0.18, vibrato: 10 }); }
  sadTrombone() {
    ([[392, 0], [370, 0.45], [349, 0.9]] as const).forEach(([f, at]) => this.tone(f, 0.42, { type: "sawtooth", vol: 0.09, at, vibrato: 4 }));
    this.tone(330, 1.3, { type: "sawtooth", vol: 0.09, at: 1.35, vibrato: 9, slideTo: 300 });
  }
  scratch() { this.noise(0.45, { freq: 3000, slideTo: 300, q: 2, vol: 0.35 }); this.tone(600, 0.4, { type: "sawtooth", slideTo: 90, vol: 0.12 }); }
  // North American ring tone: 440 Hz and 480 Hz together.
  ringOnce() { for (const f of [440, 480]) this.tone(f, 0.9, { type: "sine", vol: 0.12, attack: 0.03 }); }
  vanZoom() { this.tone(180, 1.4, { type: "sawtooth", slideTo: 90, vol: 0.06, vibrato: 3 }); this.noise(1.3, { freq: 500, slideTo: 200, vol: 0.12 }); }

  // ───────── loops ─────────
  startSpray() {
    if (this.loops.has("spray")) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1800;
    const g = this.ctx.createGain(); g.gain.value = 0; g.gain.linearRampToValueAtTime(0.09, this.now + 0.3);
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
    this.loops.set("spray", { stop: () => { g.gain.setTargetAtTime(0, this.now, 0.1); src.stop(this.now + 0.5); } });
  }
  startDrone() {
    if (this.loops.has("drone")) return;
    const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator(), g = this.ctx.createGain();
    o1.frequency.value = 55; o2.frequency.value = 55.6; o1.type = o2.type = "sawtooth";
    const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 220;
    g.gain.value = 0; g.gain.linearRampToValueAtTime(0.12, this.now + 1);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o1.start(); o2.start();
    this.loops.set("drone", { stop: () => { g.gain.setTargetAtTime(0, this.now, 0.15); o1.stop(this.now + 0.8); o2.stop(this.now + 0.8); } });
  }
  // A wall clock ticking, and a phone that keeps ringing, until stopped.
  startTicking() { this.interval("clock", 500, () => this.tick()); }
  startRinging() { this.interval("ring", 1500, () => this.ringOnce()); }
  private interval(name: string, ms: number, fn: () => void) {
    if (this.loops.has(name)) return;
    fn();
    const id = window.setInterval(fn, ms);
    this.loops.set(name, { stop: () => window.clearInterval(id) });
  }
  // Cheerful chiptune bed (a bouncy major arpeggio and bass), or a slow "on hold" tune.
  startMusic(kind: "happy" | "hold" = "happy") {
    this.stopMusic();
    const happy = [[523, 659, 784, 659], [587, 698, 880, 698], [523, 659, 784, 1047], [494, 587, 784, 587]];
    const bass = [131, 147, 131, 98];
    const hold = [659, 587, 523, 587, 659, 659, 659, 0, 587, 587, 587, 0, 659, 784, 784, 0];
    let step = 0;
    const tick = () => {
      if (kind === "happy") {
        const bar = Math.floor(step / 4) % 4;
        this.tone(happy[bar][step % 4], 0.14, { type: "square", vol: 0.045 });
        if (step % 4 === 0) this.tone(bass[bar], 0.4, { type: "triangle", vol: 0.12 });
        if (step % 2 === 1) this.noise(0.03, { freq: 7000, q: 1, vol: 0.03 });
      } else {
        const f = hold[step % hold.length];
        if (f) this.tone(f, 0.32, { type: "triangle", vol: 0.07 });
      }
      step++;
    };
    tick();
    this.musicTimer = window.setInterval(tick, kind === "happy" ? 150 : 300);
  }
  stopMusic() { if (this.musicTimer !== null) { window.clearInterval(this.musicTimer); this.musicTimer = null; } }
  stop(name: string) { this.loops.get(name)?.stop(); this.loops.delete(name); }
  stopAll() { this.stopMusic(); for (const k of [...this.loops.keys()]) this.stop(k); }
}
