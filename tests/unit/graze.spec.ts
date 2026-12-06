import { describe, expect, it } from 'vitest';
import { spawnBullet } from '../../src/sim/bullets/pool';
import { EV_GRAZE } from '../../src/sim/core/events';
import { createSim, inputFrame, SIM_DT, step } from '../../src/sim/index';
import { spawnEnemy } from '../../src/sim/enemies/pool';

describe('scarf graze', () => {
  it('grazes an enemy bullet on the scarf without player damage and empowers the next shot', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5150);
    step(sim, inputFrame(), SIM_DT);
    const node = 6;
    const bullet = spawnBullet(sim.enemyBullets, {
      id: sim.nextEntityId,
      owner: 'enemy',
      generation: 0,
      pipelineId: -1,
      segment: 0,
      x: sim.scarf.x[node],
      y: sim.scarf.y[node],
      vx: 0.5,
      vy: 0,
      z: 0,
      vz: 0,
      originAngle: 0,
      radius: 5,
      damage: 1,
      life: 120,
      pierce: 0,
      knockback: 0,
      tick: sim.tick,
    });
    sim.nextEntityId += 1;
    expect(bullet).not.toBeNull();
    const hp = sim.player.hp;
    step(sim, inputFrame(), SIM_DT);

    expect(sim.player.hp).toBe(hp);
    expect(sim.player.grazeChargeTicks).toBeGreaterThan(0);
    expect(sim.player.grazeCooldownDiscount).toBe(true);
    expect(sim.events.items[0].type).toBe(EV_GRAZE);

    const fireInput = inputFrame() as { -readonly [K in keyof ReturnType<typeof inputFrame>]: ReturnType<typeof inputFrame>[K] };
    fireInput.fire = true;
    fireInput.autoAim = false;
    fireInput.aim = 0;
    step(sim, fireInput, SIM_DT); // consumed by one-tick graze hitstop
    step(sim, fireInput, SIM_DT);
    const shotIndex = sim.bullets.liveHead;
    expect(shotIndex).toBeGreaterThanOrEqual(0);
    expect(sim.bullets.items[shotIndex].damage).toBeCloseTo(12.5, 8);
    expect(sim.player.fireCooldown).toBeLessThan(11);
    expect(sim.player.grazeChargeTicks).toBe(0);
  });

  it('eye turret emits slow enemy bullets for the live target range', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 99);
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_turret', x: 320, y: 72, hp: 60, radius: 9, tick: sim.tick });
    sim.nextEntityId += 1;
    for (let i = 0; i < 110; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.enemyBullets.liveCount).toBeGreaterThan(0);
    let index = sim.enemyBullets.liveHead;
    const bullet = sim.enemyBullets.items[index];
    expect(Math.hypot(bullet.vx, bullet.vy)).toBeLessThan(2);
    expect(bullet.radius).toBeGreaterThanOrEqual(6);
  });
});
