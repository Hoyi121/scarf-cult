import type { Rng } from './types';

export function mulberry32(seed: number): Rng {
  const rng: Rng = {
    state: seed | 0,
    next(): number {
      rng.state = (rng.state + 0x6d2b79f5) | 0;
      let t = rng.state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(lo: number, hi: number): number {
      return lo + Math.floor(rng.next() * (hi - lo + 1));
    },
    chance(p: number): boolean {
      return rng.next() < p;
    },
  };
  return rng;
}
