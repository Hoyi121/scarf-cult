export type SfxId = 'fire' | 'wall';

export interface SfxSpec {
  readonly id: SfxId;
  readonly wave: 'square' | 'triangle' | 'noise';
  readonly frequency: number;
  readonly durationMs: number;
  readonly gain: number;
}

export const SFX: Readonly<Record<SfxId, SfxSpec>> = {
  fire: { id: 'fire', wave: 'square', frequency: 720, durationMs: 55, gain: 0.08 },
  wall: { id: 'wall', wave: 'noise', frequency: 180, durationMs: 70, gain: 0.1 },
};
