import { createNoiseBuffer } from './synth';
import type { VoiceBank } from './voices';

export type BgmMode = 'explore' | 'combat' | 'boss';

export interface BgmStep {
  lead: number | null;
  bass: number | null;
  noise: boolean;
  bpm: number;
}

function midi(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

const EXPLORE_LEAD = [76, 0, 79, 0, 74, 0, 72, 0, 76, 0, 81, 79, 0, 74, 0, 71];
const EXPLORE_BASS = [48, 0, 0, 48, 45, 0, 0, 45, 43, 0, 0, 43, 45, 0, 48, 0];
const COMBAT_LEAD = [72, 0, 76, 72, 0, 79, 76, 0, 72, 0, 76, 72, 81, 0, 79, 76];
const COMBAT_BASS = [48, 48, 0, 48, 45, 45, 0, 45, 43, 43, 0, 43, 45, 0, 48, 0];
const BOSS_LEAD = [72, 76, 79, 76, 72, 76, 79, 84, 83, 79, 76, 79, 72, 74, 76, 79, 72, 76, 79, 76, 72, 76, 79, 84, 86, 84, 83, 79, 76, 74, 72, 0];
const BOSS_BASS = [36, 0, 36, 36, 39, 0, 39, 39, 41, 0, 41, 41, 39, 0, 36, 0, 36, 0, 36, 36, 39, 0, 39, 39, 41, 0, 41, 41, 43, 0, 41, 39];

export function bgmStep(mode: BgmMode, step: number, phase2 = false): BgmStep {
  if (mode === 'explore') {
    const i = step % 16;
    return { lead: EXPLORE_LEAD[i] || null, bass: EXPLORE_BASS[i] || null, noise: false, bpm: 108 };
  }
  if (mode === 'combat') {
    const i = step % 16;
    return { lead: COMBAT_LEAD[i] || null, bass: COMBAT_BASS[i] || null, noise: i % 4 === 0 || i === 14, bpm: 132 };
  }
  const i = step % 32;
  const lift = phase2 ? 1 : 0;
  return {
    lead: BOSS_LEAD[i] === 0 ? null : BOSS_LEAD[i] + lift,
    bass: BOSS_BASS[i] === 0 ? null : BOSS_BASS[i] + lift,
    noise: i % 2 === 0,
    bpm: 152,
  };
}

export class BgmPlayer {
  private gain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private timer = 0;
  private step = 0;
  private nextTime = 0;
  private mode: BgmMode = 'explore';
  private pendingMode: BgmMode = 'explore';
  private phase2 = false;

  constructor(private readonly voices: VoiceBank) {}

  unlock(): void {
    this.voices.unlock();
    const ctx = this.voices.audioContext;
    const output = this.voices.output;
    if (!ctx || !output) return;
    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.gain.value = 0.12;
      this.gain.connect(output);
      this.noiseBuffer = createNoiseBuffer(ctx);
    }
    if (this.timer === 0) {
      this.nextTime = ctx.currentTime + 0.04;
      this.timer = window.setInterval(() => this.schedule(), 40);
    }
  }

  sync(mode: BgmMode, phase2: boolean): void {
    this.pendingMode = mode;
    this.phase2 = phase2;
    if (this.voices.audioContext !== null) this.unlock();
  }

  private tone(freq: number, at: number, duration: number, type: OscillatorType, volume: number): void {
    const ctx = this.voices.audioContext;
    if (!ctx || !this.gain) return;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    amp.gain.setValueAtTime(volume, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp);
    amp.connect(this.gain);
    osc.start(at);
    osc.stop(at + duration);
  }

  private noise(at: number, duration: number): void {
    const ctx = this.voices.audioContext;
    if (!ctx || !this.gain || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    const amp = ctx.createGain();
    src.buffer = this.noiseBuffer;
    amp.gain.setValueAtTime(0.045, at);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    src.connect(amp);
    amp.connect(this.gain);
    src.start(at);
    src.stop(at + duration);
  }

  private schedule(): void {
    const ctx = this.voices.audioContext;
    if (!ctx) return;
    if (this.voices.isMuted()) {
      this.nextTime = ctx.currentTime + 0.04;
      return;
    }
    while (this.nextTime < ctx.currentTime + 0.14) {
      if (this.step % 16 === 0) this.mode = this.pendingMode;
      const spec = bgmStep(this.mode, this.step, this.phase2);
      const dur = 60 / spec.bpm / 2;
      if (spec.lead !== null) this.tone(midi(spec.lead), this.nextTime, dur * 0.92, 'square', this.mode === 'boss' ? 0.07 : 0.055);
      if (spec.bass !== null) this.tone(midi(spec.bass), this.nextTime, dur * 1.35, 'triangle', 0.075);
      if (spec.noise) this.noise(this.nextTime, 0.055);
      this.nextTime += dur;
      this.step = (this.step + 1) % 32;
    }
  }
}
