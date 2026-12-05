import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step, type SimulationState } from '../src/sim/index';
import { spawnEnemy } from '../src/sim/enemies/pool';
import { spawnBullet } from '../src/sim/bullets/pool';
import { buildRoomGrid, setDoorsOpen } from '../src/sim/dungeon/rooms';

function enterBoss(sim: SimulationState, floor: 1 | 2): void {
  if (floor === 2) sim.floor = 2;
  sim.roomId = sim.dungeon.bossId;
  const room = sim.dungeon.rooms[sim.roomId];
  room.cleared = false;
  buildRoomGrid(room, sim.roomGrid);
  sim.doorsOpen = true;
  setDoorsOpen(room, sim.roomGrid, true);
  const kind = floor === 2 ? 'grand_clipper' : 'grand_vacuum';
  const hp = floor === 2 ? 560 : 420;
  const boss = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind, x: 192, y: 120, hp, radius: floor === 2 ? 25 : 27, tick: sim.tick });
  if (boss === null) throw new Error('boss spawn failed');
  sim.nextEntityId += 1;
  sim.boss = { kind, hp, maxHp: hp, phase: 1, invulnerableTicks: 0, attackTicks: 0, transformed: false };
}

function shootAtLiveBoss(sim: SimulationState): void {
  const boss = sim.enemies.items[sim.enemies.liveHead];
  spawnBullet(sim.bullets, {
    id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
    x: boss.x - 30, y: boss.y, vx: 4, vy: 0, z: 1, vz: 0, originAngle: 0,
    radius: 6, damage: 1000, life: 30, pierce: 0, knockback: 0, tick: sim.tick,
  });
  sim.nextEntityId += 1;
  sim.pipeline.refCount += 1;
}

describe('floor-two grand clipper progression', () => {
  it('opens the floor-one trapdoor, falls to a 10-room floor two, and reaches victory after the final boss', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 9201);
    enterBoss(sim, 1);
    shootAtLiveBoss(sim);
    for (let i = 0; i < 40; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.phase).toBe('playing');
    expect(sim.trapdoorOpen).toBe(true);

    sim.player.x = 12 * 16 - 60;
    sim.player.y = 9 * 16;
    step(sim, inputFrame(), SIM_DT);
    sim.player.x = 12 * 16;
    sim.player.y = 9 * 16;
    step(sim, inputFrame(), SIM_DT);
    expect(sim.floor).toBe(2);
    expect(sim.dungeon.rooms.length).toBe(10);
    expect(sim.fallTransitionTicks).toBeGreaterThan(0);

    enterBoss(sim, 2);
    const boss = sim.enemies.items[sim.enemies.liveHead];
    expect(boss.kind).toBe('grand_clipper');
    boss.hp = 279;
    for (let i = 0; i < 26; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.boss?.phase).toBe(2);
    expect(sim.enemyBullets.liveCount).toBeGreaterThan(0);

    shootAtLiveBoss(sim);
    for (let i = 0; i < 50; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.phase).toBe('victory');
  });

  it('does not activate the floor trapdoor after backtracking into another room', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 20261206);
    enterBoss(sim, 1);
    shootAtLiveBoss(sim);
    for (let i = 0; i < 40; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.trapdoorOpen).toBe(true);
    sim.roomId = sim.dungeon.startId;
    sim.player.x = 192;
    sim.player.y = 144;
    sim.trapdoorArmed = true;
    step(sim, inputFrame(), SIM_DT);
    expect(sim.floor).toBe(1);
  });

  it('amplifies damage during grand clipper post-clamp vulnerability', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 9202);
    enterBoss(sim, 2);
    const boss = sim.enemies.items[sim.enemies.liveHead];
    boss.aiState = 3;
    const hpBefore = boss.hp;
    spawnBullet(sim.bullets, {
      id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
      x: boss.x - 8, y: boss.y, vx: 4, vy: 0, z: 1, vz: 0, originAngle: 0,
      radius: 6, damage: 10, life: 30, pierce: 10, knockback: 0, tick: sim.tick,
    });
    sim.nextEntityId += 1;
    sim.pipeline.refCount += 1;
    step(sim, inputFrame(), SIM_DT);
    expect(hpBefore - boss.hp).toBeCloseTo(15, 5);
  });

});
