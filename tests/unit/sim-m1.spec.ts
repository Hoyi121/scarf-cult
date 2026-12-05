import { describe, expect, it } from 'vitest';
import { PLAYER_BULLET_CAP } from '../../src/data/tuning';
import { spawnBullet } from '../../src/sim/bullets/pool';
import { EV_EXPIRE, EV_WALL } from '../../src/sim/core/events';
import type { Tick } from '../../src/sim/core/types';
import { angleFromQuantum } from '../../src/sim/math/trig';
import { createSim, inputFrame, SIM_DT, step, type InputFrame } from '../../src/sim/index';
import { releaseEnemy } from '../../src/sim/enemies/pool';

function mutable(input: InputFrame): { -readonly [K in keyof InputFrame]: InputFrame[K] } {
  return input as { -readonly [K in keyof InputFrame]: InputFrame[K] };
}

function firingInput(): { -readonly [K in keyof InputFrame]: InputFrame[K] } {
  const input = mutable(inputFrame());
  input.fire = true;
  input.autoAim = false;
  input.aim = 0;
  return input;
}

describe('M1 simulation behavior', () => {
  it('fires at most once per 0.32 second cooldown', () => {
    const sim = createSim({ mode: 'run', startCharms: [], starterClass: 'bell_priest' }, 1);
    const input = firingInput();
    step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBe(1);
    for (let i = 0; i < 19; i += 1) step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBe(1);
    for (let i = 0; i < 2; i += 1) step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBe(2);
  });

  it('keeps the demon face continuously visible while fire is held', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const input = firingInput();
    for (let i = 0; i < 60; i += 1) {
      step(sim, input, SIM_DT);
      expect(sim.player.demonFaceTicks, `tick ${sim.tick}`).toBeGreaterThan(0);
    }
  });

  it('terminates a wall-hit bullet exactly through the wall path', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const enemyIndexes: number[] = [];
    let enemyIndex = sim.enemies.liveHead;
    while (enemyIndex >= 0) {
      enemyIndexes.push(enemyIndex);
      enemyIndex = sim.enemies.items[enemyIndex].nextLive;
    }
    for (const index of enemyIndexes) releaseEnemy(sim.enemies, sim.enemies.items[index]);
    const input = firingInput();
    let sawWall = false;
    let sawExpire = false;
    for (let i = 0; i < 70; i += 1) {
      step(sim, input, SIM_DT);
      for (let j = 0; j < sim.events.count; j += 1) {
        if (sim.events.items[j].type === EV_WALL) sawWall = true;
        if (sim.events.items[j].type === EV_EXPIRE) sawExpire = true;
      }
    }
    expect(sawWall).toBe(true);
    expect(sawExpire).toBe(false);
    expect(sim.bullets.liveCount).toBeGreaterThan(0);
  });

  it('terminates an expired bullet through the expire path and releases it', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const input = firingInput();
    input.autoAim = false;
    input.aim = 256;
    step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBe(1);
    const bullet = sim.bullets.items[sim.bullets.liveHead];
    bullet.life = 1;
    bullet.vx = 0;
    bullet.vy = 0;
    const beforeTick = sim.tick;
    input.fire = false;
    step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBe(0);
    expect(sim.events.count).toBe(1);
    expect(sim.events.items[0].type).toBe(EV_EXPIRE);
    expect(sim.tick).toBe(beforeTick + 1);
  });

  it('keeps liveCount at the cap and increments droppedSpawns when firing into a full pool', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    for (let i = 0; i < PLAYER_BULLET_CAP; i += 1) {
      const spawned = spawnBullet(sim.bullets, {
        id: 10_000 + i,
        owner: 'player',
        generation: 0,
        pipelineId: 0,
        segment: 0,
        x: 240,
        y: 136,
        vx: 0,
        vy: 0,
        z: 0,
        vz: 0,
        originAngle: 0,
        radius: 3,
        damage: 1,
        life: 999,
        pierce: 0,
        knockback: 0,
        tick: 0 as Tick,
      });
      expect(spawned).not.toBeNull();
    }
    const input = firingInput();
    const dropsBefore = sim.bullets.droppedSpawns;
    step(sim, input, SIM_DT);
    expect(sim.bullets.liveCount).toBeLessThanOrEqual(PLAYER_BULLET_CAP);
    expect(sim.bullets.droppedSpawns).toBe(dropsBefore + 1);
    expect(sim.counters.droppedSpawns).toBe(sim.bullets.droppedSpawns);
  });

  it('keeps the last aim when auto aim has no enemy target', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 1);
    const input = firingInput();
    input.aim = 512;
    input.fire = false;
    step(sim, input, SIM_DT);
    expect(sim.player.aim).toBeCloseTo(angleFromQuantum(512), 12);
    input.autoAim = true;
    step(sim, input, SIM_DT);
    expect(sim.player.aim).toBeCloseTo(angleFromQuantum(512), 12);
  });
});
