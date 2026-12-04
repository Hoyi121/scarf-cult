import { describe, expect, it } from 'vitest';
import { spawnBullet } from '../../src/sim/bullets/pool';
import { releaseEnemy, spawnEnemy } from '../../src/sim/enemies/pool';
import { applyPipeline, createSim, inputFrame, SIM_DT, step, type InputFrame, type SimulationState } from '../../src/sim/index';
import type { CharmId } from '../../src/sim/pipeline/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };

function mutableInput(): MutableInput {
  const input = inputFrame() as MutableInput;
  input.autoAim = false;
  input.aim = 0;
  return input;
}

function clearEnemies(sim: SimulationState): void {
  const indexes: number[] = [];
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    indexes.push(index);
    index = sim.enemies.items[index].nextLive;
  }
  for (const poolIndex of indexes) releaseEnemy(sim.enemies, sim.enemies.items[poolIndex]);
}

function makeSim(slots: readonly CharmId[] = []): { sim: SimulationState; input: MutableInput } {
  const sim = createSim({ mode: 'run', startCharms: slots }, 991);
  clearEnemies(sim);
  return { sim, input: mutableInput() };
}

function spawnTarget(sim: SimulationState, x: number, y: number, hp = 200, radius = 6): number {
  const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'gray_rat', x, y, hp, radius, tick: sim.tick });
  if (enemy === null) throw new Error('enemy pool full');
  sim.nextEntityId += 1;
  return enemy.poolIndex;
}

function liveGeneration(sim: SimulationState, generation: number): number {
  let count = 0;
  let index = sim.bullets.liveHead;
  while (index >= 0) {
    if (sim.bullets.items[index].generation === generation) count += 1;
    index = sim.bullets.items[index].nextLive;
  }
  return count;
}

describe('combat regression fixes', () => {
  it('keeps burn cadence under repeated hits and clears expired stacks', () => {
    const { sim, input } = makeSim(['catnip_ember']);
    const target = spawnTarget(sim, 252, sim.player.y, 500);
    input.fire = true;
    for (let i = 0; i < 45; i += 1) step(sim, input, SIM_DT);
    const enemy = sim.enemies.items[target];
    expect(enemy.burnStacks).toBeGreaterThan(0);
    expect(enemy.hp).toBeLessThan(480);

    input.fire = false;
    for (let i = 0; i < 220 && enemy.alive; i += 1) step(sim, input, SIM_DT);
    if (enemy.alive) expect(enemy.burnStacks).toBe(0);
  });

  it('stops movement and firing after player death', () => {
    const { sim, input } = makeSim();
    sim.player.hp = 1;
    const bullet = spawnBullet(sim.enemyBullets, {
      id: sim.nextEntityId, owner: 'enemy', generation: 0, pipelineId: -1, segment: 0,
      x: sim.player.x, y: sim.player.y, vx: 0, vy: 0, z: 0, vz: 0, originAngle: 0,
      radius: 6, damage: 1, life: 20, pierce: 0, knockback: 0, tick: sim.tick,
    });
    sim.nextEntityId += 1;
    expect(bullet).not.toBeNull();
    step(sim, input, SIM_DT);
    expect(sim.phase).toBe('dead');
    const x = sim.player.x;
    input.fire = true;
    input.moveX = 127;
    step(sim, input, SIM_DT);
    expect(sim.player.x).toBe(x);
    expect(sim.bullets.liveCount).toBe(0);
  });

  it('sweeps fast bullets through enemies instead of tunneling', () => {
    const { sim, input } = makeSim();
    const target = spawnTarget(sim, 220, sim.player.y, 100, 6);
    const bullet = spawnBullet(sim.bullets, {
      id: sim.nextEntityId, owner: 'player', generation: 0, pipelineId: sim.pipeline.id, segment: 0,
      x: 180, y: sim.player.y, vx: 25, vy: 0, z: 12, vz: 1, originAngle: 0,
      radius: 1, damage: 10, life: 30, pierce: 0, knockback: 0, tick: sim.tick,
    });
    sim.nextEntityId += 1;
    expect(bullet).not.toBeNull();
    sim.pipeline.refCount += 1;
    step(sim, input, SIM_DT);
    step(sim, input, SIM_DT);
    expect(sim.enemies.items[target].hp).toBeLessThan(100);
  });

  it('prevents split children from immediately rehitting their source enemy', () => {
    const { sim, input } = makeSim(['cracked_bell']);
    spawnTarget(sim, 232, sim.player.y, 500, 7);
    input.fire = true;
    step(sim, input, SIM_DT);
    input.fire = false;
    for (let i = 0; i < 40 && liveGeneration(sim, 1) === 0; i += 1) step(sim, input, SIM_DT);
    expect(liveGeneration(sim, 1)).toBe(3);
    step(sim, input, SIM_DT);
    step(sim, input, SIM_DT);
    expect(liveGeneration(sim, 1)).toBe(3);
  });

  it('does not sweep orbiting shots through enemies inside the ring on entry', () => {
    const { sim, input } = makeSim(['orbit_whisker']);
    const targetPoolIndex = spawnTarget(sim, sim.player.x + 28, sim.player.y, 100, 6);
    input.fire = true;
    step(sim, input, SIM_DT);
    input.fire = false;
    step(sim, input, SIM_DT);
    expect(sim.enemies.items[targetPoolIndex].hp).toBe(100);
  });

  it('applies downstream stream count modifiers to trigger children', () => {
    const { sim, input } = makeSim(['hairball_sac', 'pentagram_stamp', 'twin_button']);
    input.fire = true;
    step(sim, input, SIM_DT);
    input.fire = false;
    for (let i = 0; i < 60 && liveGeneration(sim, 1) === 0; i += 1) step(sim, input, SIM_DT);
    expect(liveGeneration(sim, 1)).toBe(8);
  });

  it('rejects scarf edits when every retained pipeline still has live bullets', () => {
    const { sim } = makeSim();
    for (let i = 0; i < 7; i += 1) {
      sim.pipeline.refCount = 1;
      applyPipeline(sim, [null, null, null, null, null, null]);
    }
    for (const pipeline of sim.pipelines) if (pipeline !== null) pipeline.refCount = 1;
    const beforePipeline = sim.pipeline;
    const beforeCharms = Array.from(sim.player.charms);
    applyPipeline(sim, ['twin_button', null, null, null, null, null]);
    expect(sim.pipeline).toBe(beforePipeline);
    expect(Array.from(sim.player.charms)).toEqual(beforeCharms);
  });
});
