import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step, type InputFrame } from '../../src/sim/index';
import { debugHitstop } from '../../src/sim/testing';
import { deriveStats } from '../../src/sim/player/stats';
import { FRENZY_ACCEL_MUL, FRENZY_DECEL_MUL, FRENZY_FIRE_INTERVAL_MUL, PLAYER_ACCEL, PLAYER_MAX_SPEED } from '../../src/data/tuning';

function mutable(input: InputFrame): { -readonly [K in keyof InputFrame]: InputFrame[K] } {
  return input as { -readonly [K in keyof InputFrame]: InputFrame[K] };
}

describe('player movement and stats', () => {
  it('accelerates up to max speed and decelerates to rest', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const input = mutable(inputFrame());
    input.moveX = 127;
    step(sim, input, SIM_DT);
    expect(sim.player.vx).toBeCloseTo(PLAYER_ACCEL, 10);
    for (let i = 0; i < 20; i += 1) step(sim, input, SIM_DT);
    expect(Math.hypot(sim.player.vx, sim.player.vy)).toBeCloseTo(PLAYER_MAX_SPEED, 10);
    input.moveX = 0;
    for (let i = 0; i < 10; i += 1) step(sim, input, SIM_DT);
    expect(sim.player.vx).toBe(0);
    expect(sim.player.vy).toBe(0);
  });

  it('derives frenzy stats without mutating base stats', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const derived = deriveStats(sim.player.base, [{ id: 'frenzy', ticksLeft: 10 }]);
    expect(derived.fireInterval).toBeCloseTo(sim.player.base.fireInterval * FRENZY_FIRE_INTERVAL_MUL, 10);
    expect(derived.accel).toBeCloseTo(sim.player.base.accel * FRENZY_ACCEL_MUL, 10);
    expect(derived.decel).toBeCloseTo(sim.player.base.decel * FRENZY_DECEL_MUL, 10);
    expect(sim.player.base.accel).toBe(PLAYER_ACCEL);
  });

  it('hitstop freezes world movement and firing while tick advances', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const input = mutable(inputFrame());
    input.moveX = 127;
    input.fire = true;
    step(sim, input, SIM_DT);
    const bulletsBefore = sim.bullets.liveCount;
    const x = sim.player.x;
    const vx = sim.player.vx;
    debugHitstop(sim);
    const tick = sim.tick;
    step(sim, input, SIM_DT);
    expect(sim.tick).toBe(tick + 1);
    expect(sim.player.x).toBe(x);
    expect(sim.player.vx).toBe(vx);
    expect(sim.bullets.liveCount).toBe(bulletsBefore);
  });

  it('rejects a non-fixed dt and malformed quantized input', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    expect(() => step(sim, inputFrame(), (1 / 30) as typeof SIM_DT)).toThrow(/SIM_DT/);
    const bad = mutable(inputFrame());
    bad.moveX = 128;
    expect(() => step(sim, bad, SIM_DT)).toThrow(/moveX/);
  });
});
