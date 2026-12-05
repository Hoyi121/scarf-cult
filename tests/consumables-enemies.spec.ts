import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../src/sim/index';
import { spawnEnemy } from '../src/sim/enemies/pool';
import type { InputFrame } from '../src/sim/core/types';

function mutable(patch: Partial<InputFrame>): InputFrame {
  return { ...inputFrame(), ...patch };
}

describe('consumables and release enemies', () => {
  it('mystery can heals one heart or preserves charm references through nausea shuffle', () => {
    const sim = createSim({ mode: 'run', startCharms: ['cracked_bell', 'heavy_yarn'] }, 123);
    sim.player.hp = 2;
    const before = Array.from(sim.player.charms).sort();
    step(sim, mutable({ item: 1 }), SIM_DT);
    expect(sim.items.can).toBe(0);
    expect(sim.player.hp).toBeGreaterThanOrEqual(4);
    expect(Array.from(sim.player.charms).sort()).toEqual(before);
  });

  it('thrown can creates a lure that redirects lureable enemies', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 124);
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: 100, y: 100, hp: 26, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
    step(sim, mutable({ item: 3 }), SIM_DT);
    expect(sim.lures.length).toBe(1);
    const beforeX = sim.enemies.items[sim.enemies.liveHead].x;
    for (let i = 0; i < 20; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.enemies.items[sim.enemies.liveHead].x).toBeGreaterThan(beforeX);
  });

  it('catnip frenzy exactly expires after 8 seconds', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 125);
    step(sim, mutable({ item: 2 }), SIM_DT);
    expect(sim.items.catnip).toBe(0);
    expect(sim.player.statuses[0].ticksLeft).toBe(479);
    for (let i = 0; i < 479; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.player.statuses[0].ticksLeft).toBe(0);
  });

  it('cone knight blocks frontal direct bullets but takes back damage', async () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 126);
    const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cone_knight', x: 240, y: 144, hp: 55, radius: 9, tick: sim.tick });
    if (enemy === null) throw new Error('spawn failed');
    sim.nextEntityId += 1;
    const fire = mutable({ fire: true, autoAim: false, aim: 0 });
    step(sim, fire, SIM_DT);
    for (let i = 0; i < 80; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(enemy.hp).toBe(55);
    enemy.aimX = 1;
    enemy.aimY = 0;
    const { spawnBullet } = await import('../src/sim/bullets/pool');
    sim.player.x = 300;
    sim.player.y = 144;
    enemy.aimX = 1;
    enemy.aimY = 0;
    spawnBullet(sim.bullets, {
      id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
      x: enemy.x - 20, y: enemy.y, vx: 3, vy: 0, z: 1, vz: 0, originAngle: 0,
      radius: 5, damage: 10, life: 30, pierce: 0, knockback: 0, tick: sim.tick,
    });
    sim.nextEntityId += 1;
    sim.pipeline.refCount += 1;
    for (let i = 0; i < 20; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(enemy.hp).toBeLessThan(55);
  });

  it('elite splitting and barrage affixes execute deterministic death effects and guaranteed drops', async () => {
    const { spawnBullet } = await import('../src/sim/bullets/pool');
    function killElite(affix: number) {
      const sim = createSim({ mode: 'run', startCharms: [] }, 3000 + affix);
      const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_acolyte', x: 220, y: 144, hp: 5, radius: 8, tick: sim.tick, eliteAffix: affix });
      if (enemy === null) throw new Error('spawn failed');
      sim.nextEntityId += 1;
      spawnBullet(sim.bullets, {
        id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
        x: enemy.x - 18, y: enemy.y, vx: 4, vy: 0, z: 1, vz: 0, originAngle: 0,
        radius: 6, damage: 20, life: 20, pierce: 0, knockback: 0, tick: sim.tick,
      });
      sim.nextEntityId += 1;
      sim.pipeline.refCount += 1;
      for (let i = 0; i < 20; i += 1) step(sim, inputFrame(), SIM_DT);
      return sim;
    }
    const split = killElite(2);
    expect(split.enemies.liveCount).toBe(2);
    let splitIndex = split.enemies.liveHead;
    while (splitIndex >= 0) {
      expect(split.enemies.items[splitIndex].kind).toBe('cult_rat');
      expect(split.enemies.items[splitIndex].maxHp).toBe(13);
      splitIndex = split.enemies.items[splitIndex].nextLive;
    }
    expect(split.pickups.length).toBeGreaterThan(0);
    const barrage = killElite(3);
    expect(barrage.enemyBullets.liveCount).toBe(4);
    expect(barrage.pickups.length).toBeGreaterThan(0);
  });

  it('replaces the rightmost scarf charm when a full scarf picks up a charm reward', () => {
    const sim = createSim({ mode: 'run', startCharms: ['cracked_bell', 'orbit_whisker'] }, 42);
    sim.player.openSlots = 2;
    sim.pickups.push({ x: sim.player.x, y: sim.player.y, kind: 'charm', charmIndex: 2 });
    step(sim, inputFrame(), SIM_DT);
    expect(sim.player.charms[0]).toBe('cracked_bell');
    expect(sim.player.charms[1]).not.toBe('orbit_whisker');
    expect(sim.player.charms[1]).not.toBeNull();
  });

});
