/**
 * Layered Web Audio engine. Every sound id has a synthesized version; if
 * /public/sfx/<id>.wav (or .mp3) exists it is played instead, with pitch and volume variation.
 */
import type { HeroId, Settings } from '../game/core/types';

export type SfxId =
  | 'ui_hover' | 'ui_click' | 'ui_back' | 'ui_confirm'
  | `select_${HeroId}`
  | 'dice_clatter' | 'dice_hit' | 'step' | 'trap' | 'anticipation' | 'impact' | 'aftermath' | 'ascend' | 'victory'
  | 'venom' | 'crush' | 'heartbeat' | 'vortex' | 'spit' | 'firestorm' | 'shatter' | 'thunder' | 'slash';

interface PlayOptions { pan?: number; gain?: number }
interface Voice { out: AudioNode; t: number }

/** Maps a board column to stereo pan. */
export const panForX = (x: number, halfWidth = 5) => Math.max(-0.85, Math.min(0.85, x / halfWidth));

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private ambientBus!: GainNode;
  private noise!: AudioBuffer;
  private reverb!: ConvolverNode;
  private samples = new Map<SfxId, AudioBuffer | null>();
  private loading = new Set<SfxId>();
  private ambientStops: Array<() => void> = [];
  private volumes: Pick<Settings, 'master' | 'sfx' | 'ambient' | 'muted'> = { master: 0.8, sfx: 0.9, ambient: 0.55, muted: false };
  private lastHover = 0;
  private hushed = false;

  /** Drops new sounds while a scene is being skipped. */
  hush(on: boolean) { this.hushed = on; }

  /** Browsers only allow audio after a gesture, so call this from a pointer or key event. */
  unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      const ctx = (this.ctx = new Ctor());
      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(comp);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.ambientBus = ctx.createGain();
      this.ambientBus.connect(this.master);

      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const n = this.noise.getChannelData(0);
      for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

      const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
      }
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.25;
      this.reverb.connect(wet).connect(this.sfxBus);

      this.applyVolumes(this.volumes);
      this.startAmbient();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  applyVolumes(v: Pick<Settings, 'master' | 'sfx' | 'ambient' | 'muted'>) {
    this.volumes = v;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.muted ? 0 : v.master, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(v.sfx, t, 0.03);
    this.ambientBus.gain.setTargetAtTime(v.ambient, t, 0.03);
  }

  play(id: SfxId, opts: PlayOptions = {}) {
    const ctx = this.ctx;
    if (!ctx || this.volumes.muted || this.hushed) return;
    if (id === 'ui_hover') {
      if (ctx.currentTime - this.lastHover < 0.06) return;
      this.lastHover = ctx.currentTime;
    }
    const panner = ctx.createStereoPanner();
    panner.pan.value = opts.pan ?? 0;
    const level = ctx.createGain();
    level.gain.value = opts.gain ?? 1;
    level.connect(panner);
    panner.connect(this.sfxBus);
    if (!id.startsWith('ui_')) panner.connect(this.reverb);

    const sample = this.samples.get(id);
    if (sample) {
      const src = ctx.createBufferSource();
      src.buffer = sample;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      level.gain.value *= 0.88 + Math.random() * 0.2;
      src.connect(level);
      src.start();
      return;
    }
    if (sample === undefined) void this.load(id);
    this.synth(id, { out: level, t: ctx.currentTime });
  }

  /** Loads recorded versions ahead of time. Does nothing until audio is unlocked. */
  preload(ids: SfxId[]) {
    ids.forEach((id) => { if (!this.samples.has(id)) void this.load(id); });
  }

  private async load(id: SfxId) {
    if (this.loading.has(id) || !this.ctx) return;
    this.loading.add(id);
    this.samples.set(id, await this.fetchSample(id));
  }

  /** /public/sfx/<name>.wav or .mp3, or null when neither exists. */
  private async fetchSample(name: string): Promise<AudioBuffer | null> {
    for (const ext of ['wav', 'mp3']) {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}sfx/${name}.${ext}`);
        // Dev servers answer unknown paths with index.html, so check the type too.
        if (!res.ok || res.headers.get('content-type')?.includes('text/html')) continue;
        return await this.ctx!.decodeAudioData(await res.arrayBuffer());
      } catch { /* missing or unreadable: fall back to the synth */ }
    }
    return null;
  }

  /** Silences everything while the tab or app is in the background. */
  suspend(on: boolean) {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume());
  }

  // ---------- synthesis primitives ----------
  private envelope(v: Voice, peak: number, attack: number, decay: number, delay = 0): GainNode {
    const g = this.ctx!.createGain();
    const t = v.t + delay;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(v.out);
    return g;
  }

  private tone(v: Voice, type: OscillatorType, from: number, to: number, peak: number, attack: number, decay: number, delay = 0) {
    const o = this.ctx!.createOscillator();
    const t = v.t + delay;
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + attack + decay);
    o.connect(this.envelope(v, peak, attack, decay, delay));
    o.start(t);
    o.stop(t + attack + decay + 0.05);
  }

  private hiss(v: Voice, filter: BiquadFilterType, from: number, to: number, q: number, peak: number, attack: number, decay: number, delay = 0) {
    const src = this.ctx!.createBufferSource();
    const f = this.ctx!.createBiquadFilter();
    const t = v.t + delay;
    src.buffer = this.noise;
    src.loop = true;
    f.type = filter;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
    src.connect(f).connect(this.envelope(v, peak, attack, decay, delay));
    src.start(t, Math.random());
    src.stop(t + attack + decay + 0.05);
  }

  private synth(id: SfxId, v: Voice) {
    switch (id) {
      case 'ui_hover': this.tone(v, 'sine', 1900, 2400, 0.05, 0.004, 0.05); break;
      case 'ui_click':
        this.tone(v, 'triangle', 520, 180, 0.22, 0.003, 0.11);
        this.hiss(v, 'highpass', 3500, 6000, 0.7, 0.08, 0.002, 0.04);
        break;
      case 'ui_back': this.tone(v, 'triangle', 300, 120, 0.2, 0.003, 0.13); break;
      case 'ui_confirm':
        [196, 293.66, 392, 587.33].forEach((f, i) => this.tone(v, 'sawtooth', f, f, 0.07, 0.02, 0.7, i * 0.05));
        this.tone(v, 'sine', 90, 45, 0.5, 0.01, 0.5);
        break;
      case 'select_ignis':
        this.hiss(v, 'lowpass', 300, 2600, 1, 0.45, 0.12, 0.5);
        this.tone(v, 'sawtooth', 110, 60, 0.12, 0.03, 0.45);
        break;
      case 'select_glacia':
        [1318, 1760, 2349, 2960].forEach((f, i) => this.tone(v, 'sine', f, f * 0.99, 0.11, 0.005, 0.55, i * 0.055));
        break;
      case 'select_volt':
        for (let i = 0; i < 5; i++) this.tone(v, 'square', 900 + Math.random() * 2200, 200, 0.09, 0.002, 0.05, i * 0.035);
        this.hiss(v, 'highpass', 2000, 7000, 0.7, 0.2, 0.004, 0.25);
        break;
      case 'select_umbra':
        this.hiss(v, 'bandpass', 2400, 220, 4, 0.5, 0.15, 0.55);
        this.tone(v, 'sine', 160, 55, 0.25, 0.05, 0.7);
        break;
      case 'dice_clatter':
        for (let i = 0, d = 0; i < 7; i++, d += 0.05 + i * 0.012) {
          this.tone(v, 'triangle', 700 + Math.random() * 500, 250, 0.22 * (1 - i / 8), 0.002, 0.045, d);
          this.hiss(v, 'bandpass', 2500, 1800, 2, 0.2 * (1 - i / 8), 0.002, 0.04, d);
        }
        break;
      case 'dice_hit':
        this.tone(v, 'triangle', 650 + Math.random() * 350, 220, 0.35, 0.001, 0.06);
        this.hiss(v, 'bandpass', 2300, 1500, 2, 0.3, 0.001, 0.05);
        break;
      case 'step':
        this.tone(v, 'sine', 150 + Math.random() * 30, 60, 0.3, 0.002, 0.09);
        this.hiss(v, 'lowpass', 900, 300, 0.7, 0.14, 0.002, 0.07);
        break;
      case 'trap':
        this.tone(v, 'square', 220, 110, 0.14, 0.002, 0.18);
        this.hiss(v, 'highpass', 5000, 2000, 1, 0.35, 0.002, 0.2);
        this.tone(v, 'sine', 80, 40, 0.6, 0.004, 0.35);
        break;
      case 'anticipation':
        this.tone(v, 'sine', 30, 75, 0.7, 1.0, 0.15);
        this.hiss(v, 'bandpass', 3000, 7500, 3, 0.25, 0.9, 0.2);
        for (let i = 0; i < 16; i++) this.hiss(v, 'highpass', 5000, 5000, 1, 0.02 + i * 0.008, 0.002, 0.02, i * 0.06);
        break;
      case 'impact':
        this.tone(v, 'sine', 90, 40, 1.0, 0.004, 0.9);
        this.hiss(v, 'lowpass', 4000, 200, 0.8, 0.8, 0.002, 0.3);
        this.tone(v, 'square', 1400, 90, 0.18, 0.001, 0.07);
        this.hiss(v, 'highpass', 6000, 2500, 0.7, 0.2, 0.02, 0.7, 0.03);
        break;
      case 'aftermath':
        this.hiss(v, 'lowpass', 500, 60, 0.7, 0.5, 0.05, 2.2);
        this.tone(v, 'sawtooth', 55, 49, 0.08, 0.3, 2.0);
        break;
      case 'ascend':
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => this.tone(v, 'triangle', f, f, 0.14, 0.01, 0.55, i * 0.09));
        this.hiss(v, 'bandpass', 600, 5000, 1.5, 0.2, 0.4, 0.4);
        break;
      case 'venom':
        this.hiss(v, 'bandpass', 5200, 900, 2.5, 0.55, 0.01, 0.9);
        this.tone(v, 'sawtooth', 340, 70, 0.14, 0.01, 0.35);
        break;
      case 'crush':
        for (let i = 0; i < 9; i++) this.hiss(v, 'bandpass', 700 + Math.random() * 1800, 400, 5, 0.5, 0.001, 0.04, i * 0.022);
        this.tone(v, 'sine', 70, 40, 0.8, 0.005, 0.6);
        break;
      case 'heartbeat':
        this.tone(v, 'sine', 62, 42, 0.9, 0.008, 0.16);
        this.tone(v, 'sine', 56, 40, 0.65, 0.008, 0.16, 0.19);
        break;
      case 'vortex':
        this.hiss(v, 'bandpass', 180, 2600, 6, 0.55, 1.1, 0.25);
        this.tone(v, 'sawtooth', 40, 190, 0.12, 1.1, 0.2);
        break;
      case 'spit':
        this.hiss(v, 'lowpass', 2500, 150, 1, 0.7, 0.003, 0.45);
        this.tone(v, 'sine', 220, 50, 0.6, 0.003, 0.4);
        break;
      case 'firestorm':
        this.hiss(v, 'lowpass', 3200, 140, 0.8, 0.9, 0.01, 1.2);
        this.tone(v, 'sine', 80, 40, 0.9, 0.004, 0.8);
        for (let i = 0; i < 12; i++) this.hiss(v, 'highpass', 3000, 3000, 1, 0.14, 0.001, 0.02, 0.1 + Math.random() * 0.8);
        break;
      case 'shatter':
        for (let i = 0; i < 16; i++) {
          const f = 1600 + Math.random() * 3800;
          this.tone(v, 'sine', f, f * 0.97, 0.09, 0.001, 0.12 + Math.random() * 0.3, Math.random() * 0.2);
        }
        this.hiss(v, 'highpass', 4000, 7000, 0.8, 0.55, 0.002, 0.25);
        break;
      case 'thunder':
        this.hiss(v, 'highpass', 800, 5000, 0.6, 0.85, 0.001, 0.12);
        this.hiss(v, 'lowpass', 700, 60, 0.8, 0.9, 0.04, 1.6, 0.05);
        this.tone(v, 'square', 2400, 60, 0.16, 0.001, 0.18);
        break;
      case 'slash':
        this.hiss(v, 'bandpass', 900, 6500, 3, 0.7, 0.09, 0.12);
        this.tone(v, 'triangle', 1800, 300, 0.12, 0.002, 0.3, 0.08);
        break;
      case 'victory':
        [261.63, 329.63, 392, 523.25].forEach((f) => {
          this.tone(v, 'sawtooth', f, f, 0.08, 0.06, 1.8);
          this.tone(v, 'sawtooth', f * 1.005, f * 1.005, 0.06, 0.08, 1.8);
        });
        this.tone(v, 'sine', 65, 65, 0.5, 0.02, 1.6);
        break;
    }
  }

  /** Wind, a low drone and random fire crackle. */
  private startAmbient() {
    const ctx = this.ctx!;
    const wind = ctx.createBufferSource();
    wind.buffer = this.noise;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.8;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 180;
    lfo.connect(depth).connect(filter.frequency);
    wind.connect(filter).connect(windGain).connect(this.ambientBus);

    const drone = ctx.createOscillator();
    drone.frequency.value = 48;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.09;
    drone.connect(droneGain).connect(this.ambientBus);

    wind.start(); lfo.start(); drone.start();
    const crackle = window.setInterval(() => {
      if (ctx.state !== 'running' || Math.random() > 0.55) return;
      this.hiss({ out: this.ambientBus, t: ctx.currentTime }, 'bandpass', 1500 + Math.random() * 3000, 1200, 2,
        0.05 + Math.random() * 0.1, 0.001, 0.015 + Math.random() * 0.03);
    }, 110);

    this.ambientStops = [() => window.clearInterval(crackle), () => wind.stop(), () => lfo.stop(), () => drone.stop()];

    // A recorded loop, if supplied, replaces the synthesized wind, drone and crackle.
    void this.fetchSample('ambient_loop').then((buffer) => {
      if (!buffer || this.ctx !== ctx) return;
      this.ambientStops.forEach((stop) => stop());
      const loop = ctx.createBufferSource();
      loop.buffer = buffer;
      loop.loop = true;
      loop.connect(this.ambientBus);
      loop.start();
      this.ambientStops = [() => loop.stop()];
    });
  }

  dispose() {
    this.ambientStops.forEach((s) => s());
    this.ambientStops = [];
    void this.ctx?.close();
    this.ctx = null;
    this.samples.clear();
    this.loading.clear();
  }
}

export const sound = new SoundEngine();
