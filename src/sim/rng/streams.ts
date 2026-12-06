import { mulberry32 } from './mulberry32';
import { splitmix32 } from './splitmix32';
import type { RngStreams } from './types';

export function createRngStreams(seed: number): RngStreams {
  const sm = splitmix32(seed);
  return {
    dungeon: mulberry32(sm.next()),
    loot: mulberry32(sm.next()),
    ai: mulberry32(sm.next()),
    combat: mulberry32(sm.next()),
    fx: mulberry32(sm.next()),
    draft: mulberry32(sm.next()),
    casino: mulberry32(sm.next()),
  };
}
