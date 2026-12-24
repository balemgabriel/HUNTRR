/**
 * Procedural sound effects using the Web Audio API.
 * No external audio files: every sound is synthesized from noise bursts,
 * filtered impulses and short oscillator envelopes so the game works offline.
 */

export type SoundId =
  | 'ui_click'
  | 'ui_hover'
  | 'revolver'
  | 'revolver_dueller'
  | 'rifle'
  | 'rifle_buffalo'
  | 'bow_release'
  | 'arrow_hit'
  | 'dagger'
  | 'lasso'
  | 'reload'
  | 'hit'
  | 'kill'
  | 'money'
  | 'alarm'
  | 'bandana'
  | 'mount'
  | 'footstep'
  | 'hoof'
  | 'minigame_cut'
  | 'error';

type Ctx = AudioContext & { webkitAudioContext?: typeof AudioContext };

export class AudioSystem {
  muted = false;
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastPlayed: Partial<Record<SoundId, number>> = {};

  /** Call from a user gesture (click/keydown) to satisfy autoplay policies. */
  unlock(): void {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor() as Ctx;
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.34;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.34, this.ctx.currentTime, 0.01);
    }
    return this.muted;
  }

  play(id: SoundId, opts?: { volume?: number; rate?: number; throttle?: number }): void {
    if (this.muted) return;
    this.unlock();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noise || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const throttle = opts?.throttle ?? 0.035;
    if (now - (this.lastPlayed[id] ?? -10) < throttle) return;
    this.lastPlayed[id] = now;

    const vol = opts?.volume ?? 1;
    const rate = opts?.rate ?? 1;
    const out = ctx.createGain();
    out.gain.value = vol;
    out.connect(master);

    switch (id) {
      case 'revolver':
        this.shot(ctx, out, now, rate, 0.17, 1100, 130, 48);
        break;
      case 'revolver_dueller':
        this.shot(ctx, out, now, rate * 1.12, 0.12, 1550, 150, 58);
        break;
      case 'rifle':
        this.shot(ctx, out, now, rate, 0.34, 820, 100, 30);
        break;
      case 'rifle_buffalo':
        this.shot(ctx, out, now, rate * 0.9, 0.48, 650, 78, 24);
        break;
      case 'bow_release':
        this.tone(ctx, out, now, 'triangle', 230 * rate, 125 * rate, 0.16, 0.32);
        this.burst(ctx, out, now, 0.13, 'bandpass', 700 * rate, 0.22, 1);
        break;
      case 'arrow_hit':
        this.tone(ctx, out, now, 'sine', 180 * rate, 65 * rate, 0.12, 0.42);
        this.burst(ctx, out, now, 0.07, 'lowpass', 500, 0.25, 2);
        break;
      case 'dagger':
        this.burst(ctx, out, now, 0.16, 'highpass', 2200 * rate, 0.24, 1.5);
        this.tone(ctx, out, now, 'triangle', 620 * rate, 340 * rate, 0.1, 0.08);
        break;
      case 'lasso':
        this.burst(ctx, out, now, 0.26, 'bandpass', 520 * rate, 0.28, 0.6, 1100);
        break;
      case 'reload':
        this.click(ctx, out, now, 680);
        this.click(ctx, out, now + 0.09, 460);
        break;
      case 'hit':
        this.tone(ctx, out, now, 'sine', 150 * rate, 55, 0.14, 0.5);
        this.burst(ctx, out, now, 0.1, 'lowpass', 420, 0.3, 1.2);
        break;
      case 'kill':
        this.tone(ctx, out, now, 'sawtooth', 180 * rate, 70, 0.34, 0.14);
        this.tone(ctx, out, now + 0.12, 'triangle', 120, 45, 0.36, 0.22);
        break;
      case 'money':
        this.tone(ctx, out, now, 'sine', 1320 * rate, 1320 * rate, 0.12, 0.22);
        this.tone(ctx, out, now + 0.055, 'sine', 1760 * rate, 1760 * rate, 0.15, 0.18);
        break;
      case 'alarm':
        for (let i = 0; i < 3; i++) {
          const t = now + i * 0.24;
          this.tone(ctx, out, t, 'square', 520, 390, 0.18, 0.12);
          this.tone(ctx, out, t, 'triangle', 780, 610, 0.18, 0.08);
        }
        break;
      case 'bandana':
        this.burst(ctx, out, now, 0.2, 'bandpass', 950, 0.22, 0.7, 1800);
        break;
      case 'mount':
        this.tone(ctx, out, now, 'sine', 120, 55, 0.13, 0.35);
        this.tone(ctx, out, now + 0.13, 'sine', 105, 48, 0.13, 0.28);
        break;
      case 'footstep':
        this.burst(ctx, out, now, 0.07, 'lowpass', 650 * rate, 0.16, 1.1);
        break;
      case 'hoof':
        this.tone(ctx, out, now, 'sine', 145 * rate, 60, 0.09, 0.32);
        this.burst(ctx, out, now, 0.06, 'lowpass', 520, 0.16, 1.1);
        break;
      case 'minigame_cut':
        this.burst(ctx, out, now, 0.06, 'bandpass', 1800 * rate, 0.14, 2);
        break;
      case 'ui_click':
        this.tone(ctx, out, now, 'triangle', 390 * rate, 210 * rate, 0.07, 0.24);
        this.burst(ctx, out, now, 0.04, 'lowpass', 900, 0.1, 2);
        break;
      case 'ui_hover':
        this.tone(ctx, out, now, 'triangle', 520, 460, 0.035, 0.1);
        break;
      case 'error':
        this.tone(ctx, out, now, 'square', 160, 120, 0.16, 0.12);
        break;
    }
  }

  /** Gunshot = sharp filtered noise crack + low body thump. */
  private shot(
    ctx: AudioContext, out: GainNode, now: number, rate: number,
    duration: number, crackFreq: number, thumpStart: number, thumpEnd: number,
  ): void {
    this.burst(ctx, out, now, duration * rate, 'bandpass', crackFreq * rate, 0.9, 0.7, crackFreq * 0.4);
    this.burst(ctx, out, now, duration * 1.6 * rate, 'lowpass', 420, 0.42, 1);
    this.tone(ctx, out, now, 'sine', thumpStart * rate, thumpEnd, duration * 0.8, 0.7);
  }

  private burst(
    ctx: AudioContext,
    out: GainNode,
    at: number,
    duration: number,
    filterType: BiquadFilterType,
    freq: number,
    gain: number,
    q = 1,
    endFreq?: number,
  ): void {
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freq), at);
    if (endFreq !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), at + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(filter).connect(env).connect(out);
    src.start(at);
    src.stop(at + duration + 0.01);
  }

  private tone(
    ctx: AudioContext,
    out: GainNode,
    at: number,
    type: OscillatorType,
    from: number,
    to: number,
    duration: number,
    gain: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, from), at);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + duration);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.linearRampToValueAtTime(gain, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + duration + 0.01);
  }

  private click(ctx: AudioContext, out: GainNode, at: number, freq: number): void {
    this.tone(ctx, out, at, 'square', freq, freq * 0.6, 0.025, 0.14);
    this.burst(ctx, out, at, 0.025, 'highpass', 1400, 0.16, 1);
  }

  private makeNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.8);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x51a7c3;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }
}
