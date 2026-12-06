import { AUDIO_MAX_VOICES } from '../data/tuning';
import type { SfxSpec } from '../data/sfx.data';
import { createNoiseBuffer, playTone } from './synth';

interface Voice {
  stop(): void;
  endsAt: number;
}

export class VoiceBank {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private voices: Voice[] = [];
  private muted = false;
  private lastResumeAttemptMs = -1000;

  unlock(): void {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      const now = performance.now();
      if (now - this.lastResumeAttemptMs >= 250) {
        this.lastResumeAttemptMs = now;
        void this.ctx.resume();
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.master) return;
    this.master.disconnect();
    if (!muted) this.master.connect(this.ctx.destination);
  }

  isMuted(): boolean {
    return this.muted;
  }

  get audioContext(): AudioContext | null {
    return this.ctx;
  }

  get output(): AudioNode | null {
    return this.master;
  }

  voiceCount(): number {
    return this.voices.length;
  }

  play(spec: SfxSpec, pitch = 1): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    if (this.ctx.state === 'suspended') return;
    this.voices = this.voices.filter((voice) => voice.endsAt > this.ctx!.currentTime);
    if (this.voices.length >= AUDIO_MAX_VOICES) {
      const oldest = this.voices.shift();
      oldest?.stop();
    }
    const voice = playTone(this.ctx, this.master, spec, this.noiseBuffer, () => {
      const index = this.voices.indexOf(voice);
      if (index >= 0) this.voices.splice(index, 1);
    }, pitch);
    this.voices.push(voice);
  }

  stopAll(): void {
    for (const voice of this.voices) voice.stop();
    this.voices = [];
  }
}
