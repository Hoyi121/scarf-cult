export interface Rng {
  state: number;
  next(): number;
  int(lo: number, hi: number): number;
  chance(p: number): boolean;
}

export interface RngStreams {
  dungeon: Rng;
  loot: Rng;
  ai: Rng;
  combat: Rng;
  fx: Rng;
  draft: Rng;
  casino: Rng;
}

export type RngView = Pick<Rng, 'next' | 'int' | 'chance'>;
