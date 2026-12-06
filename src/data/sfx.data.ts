export type SfxId = 'fire' | 'wall' | 'graze' | 'hit' | 'player_hit' | 'door' | 'awaken' | 'casino';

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
  graze: { id: 'graze', wave: 'triangle', frequency: 1560, durationMs: 90, gain: 0.09 },
  hit: { id: 'hit', wave: 'noise', frequency: 260, durationMs: 60, gain: 0.07 },
  player_hit: { id: 'player_hit', wave: 'noise', frequency: 150, durationMs: 95, gain: 0.11 },
  door: { id: 'door', wave: 'triangle', frequency: 980, durationMs: 130, gain: 0.09 },
  awaken: { id: 'awaken', wave: 'square', frequency: 220, durationMs: 420, gain: 0.14 },
  casino: { id: 'casino', wave: 'triangle', frequency: 660, durationMs: 260, gain: 0.12 },
};
