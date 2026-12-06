import type { SfxSpec } from '../data/sfx.data';

export function playTone(
  ctx: AudioContext,
  destination: AudioNode,
  spec: SfxSpec,
  noiseBuffer: AudioBuffer,
  onEnded: () => void,
  pitch = 1,
): { stop(): void; endsAt: number } {
  const duration = spec.durationMs / 1000;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(spec.gain, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
  gain.connect(destination);

  let source: AudioBufferSourceNode | OscillatorNode;
  if (spec.wave === 'noise') {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.playbackRate.setValueAtTime(pitch, ctx.currentTime);
    source = noise;
  } else {
    const osc = ctx.createOscillator();
    osc.type = spec.wave;
    osc.frequency.setValueAtTime(spec.frequency * pitch, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, spec.frequency * 0.45 * pitch), ctx.currentTime + duration);
    source = osc;
  }

  source.connect(gain);
  source.onended = onEnded;
  source.start();
  source.stop(ctx.currentTime + duration);
  return {
    stop(): void {
      try {
        source.stop();
      } catch {
        // already stopped
      }
    },
    endsAt: ctx.currentTime + duration,
  };
}

export function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.12);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x5eeded;
  for (let i = 0; i < length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = ((seed / 4294967296) * 2 - 1) * (1 - i / length);
  }
  return buffer;
}
