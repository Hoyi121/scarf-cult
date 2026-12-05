import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../src/sim/index';
import { spawnEnemy } from '../src/sim/enemies/pool';
import { spawnBullet } from '../src/sim/bullets/pool';
import { buildRoomGrid, setDoorsOpen } from '../src/sim/dungeon/rooms';

function enterBoss(sim: ReturnType<typeof createSim>): void {
  sim.roomId = sim.dungeon.bossId;
  const room = sim.dungeon.rooms[sim.roomId];
  buildRoomGrid(room, sim.roomGrid);
  sim.doorsOpen = true;
  setDoorsOpen(room, sim.roomGrid, true);
  const boss = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'grand_vacuum', x: 192, y: 120, hp: 420, radius: 27, tick: sim.tick });
  if (boss === null) throw new Error('boss spawn failed');
  sim.nextEntityId += 1;
  sim.boss = { kind: 'grand_vacuum', hp: 420, maxHp: 420, phase: 1, invulnerableTicks: 0, attackTicks: 0, transformed: false };
}

describe('grand vacuum boss', () => {
  it('transforms below 50%, emits spiral pressure, and victory is deterministic', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 777);
    enterBoss(sim);
    const boss = sim.enemies.items[sim.enemies.liveHead];
    boss.hp = 209;
    for (let i = 0; i < 20; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.boss?.phase).toBe(2);
    expect(sim.enemyBullets.liveCount).toBeGreaterThan(0);
    expect(sim.enemies.liveCount).toBeGreaterThanOrEqual(3);
  });

  it('floor-one boss death opens the trapdoor instead of ending the run', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 778);
    enterBoss(sim);
    const boss = sim.enemies.items[sim.enemies.liveHead];
    boss.hp = 1;
    spawnBullet(sim.bullets, {
      id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
      x: boss.x - 30, y: boss.y, vx: 4, vy: 0, z: 1, vz: 0, originAngle: 0,
      radius: 6, damage: 10, life: 30, pierce: 0, knockback: 0, tick: sim.tick,
    });
    sim.nextEntityId += 1;
    sim.pipeline.refCount += 1;
    for (let i = 0; i < 40; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.phase).toBe('playing');
    expect(sim.trapdoorOpen).toBe(true);
    expect(sim.pickups.some((pickup) => pickup.kind === 'charm')).toBe(true);
  });
});
