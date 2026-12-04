import { describe, expect, it } from 'vitest';
import type { Tick } from '../../src/sim/core/types';
import { createBulletPool, releaseBullet, spawnBullet, type SpawnSpec } from '../../src/sim/bullets/pool';

function spec(id: number): SpawnSpec {
  return {
    id,
    owner: 'player',
    generation: 0,
    pipelineId: 0,
    segment: 0,
    x: 10,
    y: 10,
    vx: 1,
    vy: 0,
    z: 0,
    vz: 0,
    originAngle: 0,
    radius: 3,
    damage: 1,
    life: 60,
    pierce: 0,
    knockback: 0,
    tick: 0 as Tick,
  };
}

describe('bullet pool', () => {
  it('spawns up to capacity and counts drops without exceeding the cap', () => {
    const pool = createBulletPool(3);
    expect(spawnBullet(pool, spec(1))).not.toBeNull();
    expect(spawnBullet(pool, spec(2))).not.toBeNull();
    expect(spawnBullet(pool, spec(3))).not.toBeNull();
    expect(spawnBullet(pool, spec(4))).toBeNull();
    expect(spawnBullet(pool, spec(5))).toBeNull();
    expect(pool.liveCount).toBe(3);
    expect(pool.droppedSpawns).toBe(2);
  });

  it('reuses released slots, increments serial and preserves ascending live id order', () => {
    const pool = createBulletPool(3);
    const first = spawnBullet(pool, spec(1));
    const second = spawnBullet(pool, spec(2));
    const third = spawnBullet(pool, spec(3));
    expect(first && second && third).toBeTruthy();
    if (!first || !second || !third) return;
    const firstSerial = first.serial;
    releaseBullet(pool, first);
    const fourth = spawnBullet(pool, spec(4));
    expect(fourth).toBe(first);
    expect(first.serial).toBe(firstSerial + 1);

    const ids: number[] = [];
    let index = pool.liveHead;
    while (index >= 0) {
      ids.push(pool.items[index].id);
      index = pool.items[index].nextLive;
    }
    expect(ids).toEqual([2, 3, 4]);
  });
});
