import { describe, expect, it } from 'vitest';
import { fnv1a32String } from '../../src/sim/rng/fnv1a';
import { mulberry32 } from '../../src/sim/rng/mulberry32';
import { createRngStreams } from '../../src/sim/rng/streams';

describe('rng', () => {
  it('mulberry32 is deterministic for the same seed', () => {
    const a = mulberry32(123);
    const b = mulberry32(123);
    for (let i = 0; i < 100; i += 1) expect(a.next()).toBe(b.next());
    expect(a.state).toBe(b.state);
  });

  it('uses inclusive integer bounds and chance bounds', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 1000; i += 1) {
      const v = rng.int(0, 2);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(2);
      expect(Number.isInteger(v)).toBe(true);
    }
    expect(mulberry32(1).chance(0)).toBe(false);
    expect(mulberry32(1).chance(1)).toBe(true);
  });

  it('derives five independent streams from one seed', () => {
    const streams = createRngStreams(20261203);
    const states = [streams.dungeon.state, streams.loot.state, streams.ai.state, streams.combat.state, streams.fx.state];
    expect(new Set(states).size).toBe(5);
    expect(createRngStreams(20261203).combat.next()).toBe(createRngStreams(20261203).combat.next());
  });

  it('matches canonical FNV-1a for the UTC daily seed string', () => {
    expect(fnv1a32String('20261203')).toBe(2170299413);
  });
});
