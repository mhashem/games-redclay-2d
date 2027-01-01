// All sound is made in code. It starts with the first tap or key, never before.
import type { Truck } from '../sim/truck';

export class Sound {
  on = true; private asleep = false; private ac: AudioContext | null = null; private out!: GainNode; private noise!: AudioBuffer;
  private engine!: GainNode; private rasp!: GainNode; private filter!: BiquadFilterNode; private voices: [OscillatorNode, number][] = []; private whistle!: OscillatorNode; private whistleG!: GainNode; private ground!: GainNode; private groundF!: BiquadFilterNode;
  private bugs: GainNode | null = null; private wind: GainNode | null = null; private wild = true;
  private gas = 0; private revs = 0; private creak = 0; private bird = 0;

  /** Birds and insects belong to the jungle; the open lands have wind. */
  place(course: string): void { this.wild = course === 'trail' || course === 'race'; if (this.bugs) this.bugs.gain.value = this.wild ? 1 : 0; if (this.wind) this.wind.gain.value = this.wild ? 0 : 1; }

  start(): void {
    // An iPhone calls it interrupted, not suspended, after a phone call or a locked screen
    if (this.ac) { if (this.ac.state !== 'running' && !this.asleep) void this.ac.resume(); return; }
    this.channel();
    try {
      const ac = this.ac = new AudioContext(); this.out = ac.createGain(); this.out.gain.value = this.on ? 0.5 : 0; const calm = ac.createDynamicsCompressor(); this.out.connect(calm).connect(ac.destination);
      this.engine = ac.createGain(); this.engine.gain.value = 0; this.filter = ac.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 400; this.filter.connect(this.engine).connect(this.out);
      // The loudspeaker of a phone gives next to nothing below 400 Hz, where an engine lives. So its overtones, made rough by an exhaust, are heard as well
      const mix = ac.createGain(), rough = ac.createWaveShaper(), tail = ac.createBiquadFilter(); rough.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i - 128) / 128 * 5)); tail.type = 'bandpass'; tail.frequency.value = 850; tail.Q.value = 0.6;
      this.rasp = ac.createGain(); this.rasp.gain.value = 0; mix.connect(this.filter); mix.connect(rough).connect(tail).connect(this.rasp).connect(this.out);
      for (const [type, times, loud] of [['sawtooth', 1, 0.5], ['square', 0.5, 0.4], ['sawtooth', 1.51, 0.16]] as [OscillatorType, number, number][]) { const o = ac.createOscillator(), g = ac.createGain(); o.type = type; g.gain.value = loud; o.connect(g).connect(mix); o.start(); this.voices.push([o, times]); }
      const n = this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const loop = () => { const s = ac.createBufferSource(); s.buffer = n; s.loop = true; s.start(0, Math.random()); return s; };
      this.ground = ac.createGain(); this.ground.gain.value = 0; this.groundF = ac.createBiquadFilter(); this.groundF.type = 'bandpass'; this.groundF.Q.value = 0.6; loop().connect(this.groundF).connect(this.ground).connect(this.out);
      const bugs = ac.createBiquadFilter(), bugG = ac.createGain(), beat = ac.createOscillator(), beatG = ac.createGain(); bugs.type = 'bandpass'; bugs.frequency.value = 5200; bugs.Q.value = 9; bugG.gain.value = 0.035; beat.frequency.value = 13; beatG.gain.value = 0.025; beat.connect(beatG).connect(bugG.gain); beat.start(); this.bugs = ac.createGain(); loop().connect(bugs).connect(bugG).connect(this.bugs).connect(this.out);
      const air = ac.createBiquadFilter(), airG = ac.createGain(), gust = ac.createOscillator(), gustG = ac.createGain(); air.type = 'bandpass'; air.frequency.value = 420; air.Q.value = 1.4; airG.gain.value = 0.05; gust.frequency.value = 0.13; gustG.gain.value = 0.03; gust.connect(gustG).connect(airG.gain); gust.start(); this.wind = ac.createGain(); loop().connect(air).connect(airG).connect(this.wind).connect(this.out);
      this.bugs.gain.value = this.wild ? 1 : 0; this.wind.gain.value = this.wild ? 0 : 1;
      this.whistle = ac.createOscillator(); this.whistleG = ac.createGain(); this.whistleG.gain.value = 0; this.whistle.connect(this.whistleG).connect(this.out); this.whistle.start();
    } catch { this.ac = null; }
  }
  /** On an iPhone the silent switch mutes sound made in code, unless the page says it plays like music does. With the sound off, the player's own music may go on. */
  private channel(): void { const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession; if (s) s.type = this.on ? 'playback' : 'ambient'; }
  /** Nothing sounds while the page is out of sight. */
  sleep(on: boolean): void { this.asleep = on; if (this.ac) void (on ? this.ac.suspend() : this.ac.resume()); }
  toggle(): boolean { this.on = !this.on; this.channel(); if (this.ac) this.out.gain.setTargetAtTime(this.on ? 0.5 : 0, this.ac.currentTime, 0.03); return this.on; }

  private tone(from: number, to: number, time: number, loud: number, type: OscillatorType = 'sine', wait = 0): void { const ac = this.ac; if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + wait; o.type = type; o.frequency.setValueAtTime(from, n); o.frequency.exponentialRampToValueAtTime(to, n + time); g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(loud, n + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, n + time); o.connect(g).connect(this.out); o.start(n); o.stop(n + time + 0.02); }
  private burst(cut: number, time: number, loud: number, type: BiquadFilterType = 'lowpass', to = cut): void { const ac = this.ac; if (!ac) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), n = ac.currentTime; s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(cut, n); f.frequency.exponentialRampToValueAtTime(to, n + time); g.gain.setValueAtTime(loud, n); g.gain.exponentialRampToValueAtTime(0.0001, n + time); s.connect(f).connect(g).connect(this.out); s.start(n, Math.random()); s.stop(n + time); }

  update(t: Truck, live: boolean, dt: number): void {
    const ac = this.ac; if (!ac) return; const n = ac.currentTime, P = t.sp, v = Math.abs(t.v), near = (p: AudioParam, x: number, k = 0.06) => p.setTargetAtTime(x, n, k);
    this.revs += (Math.min(1.1, (t.rpm - 600) / 4400) - this.revs) * (1 - Math.exp(-26 * dt)); const base = 22 + t.rpm / 60 * P.firing * 0.5; for (const [o, k] of this.voices) near(o.frequency, base * k, 0.03);
    near(this.filter.frequency, 210 + this.revs * 620 + t.load * 620); near(this.engine.gain, live ? 0.15 + t.load * 0.15 : 0); near(this.rasp.gain, live ? 0.22 + t.load * 0.18 : 0);
    if (P.turbo) { near(this.whistle.frequency, 1500 + 4200 * t.boost + 0.3 * t.rpm); near(this.whistleG.gain, live ? t.boost * 0.014 : 0); if (t.gas > 0.5) this.gas = 1; else if (this.gas && t.gas < 0.2) { this.gas = 0; if (live && t.boost > 0.15) this.burst(4200, 0.3, 0.16, 'bandpass', 1300); } }
    const mud = Math.max(...t.wheels.map(w => w.wet)) > 0.4, wet = t.wheels.some(w => w.water);
    near(this.ground.gain, live && t.down ? Math.min(0.55, v * 0.011 + t.slip * 0.06 + t.scrape * 0.5) : 0); near(this.groundF.frequency, wet ? 1500 : mud ? 320 : 520 + v * 14, 0.1);
    const strain = Math.max(...t.strain); if (live && t.wear && strain > 0.82 && n > this.creak) { this.creak = n + 0.22 + Math.random() * 0.3; this.tone(170 + Math.random() * 60, 95, 0.16, 0.10 * Math.min(1.6, strain), 'sawtooth'); this.burst(420, 0.12, 0.25 * strain); }
    if (this.wild && n > this.bird) { this.bird = n + 2 + Math.random() * 5; const b = 1500 + Math.random() * 1700, k = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < k; i++) this.tone(b, b * (1.15 + Math.random() * 0.4), 0.11, 0.035, 'sine', i * 0.15); }
  }
  silence(): void { if (!this.ac) return; for (const g of [this.engine, this.rasp, this.whistleG, this.ground]) g.gain.setTargetAtTime(0, this.ac.currentTime, 0.05); }

  count(last: boolean): void { this.tone(last ? 880 : 440, last ? 880 : 440, last ? 0.6 : 0.18, 0.22, 'triangle'); }
  passed(): void { [660, 880, 1100].forEach((f, i) => this.tone(f, f, 0.16, 0.16, 'triangle', i * 0.08)); }
  finish(): void { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.35, 0.18, 'triangle', i * 0.13)); }
  air(out: boolean): void { this.burst(out ? 3800 : 1700, 0.9, 0.22); }
  hit(v: number): void { this.burst(300, 0.3, Math.min(1.2, v * 0.09)); this.tone(110, 40, 0.22, 0.4); }
  snap(): void { this.burst(1500, 0.5, 1.4); this.tone(240, 45, 0.5, 0.7, 'square'); }
  gear(): void { this.burst(900, 0.05, 0.18); } refuse(): void { this.tone(180, 170, 0.12, 0.16, 'square'); }
  clunk(): void { this.burst(500, 0.12, 0.5); this.tone(150, 80, 0.09, 0.3, 'square'); } land(): void { this.burst(180, 0.25, 0.7); } splash(): void { this.burst(2600, 0.7, 0.6); }
}
