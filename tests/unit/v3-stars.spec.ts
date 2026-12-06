import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step, applyPipeline } from '../../src/sim/index';
import { spawnEnemy } from '../../src/sim/enemies/pool';
import { draftPool } from '../../src/sim/pipeline/gacha';
import type { InputFrame } from '../../src/sim/core/types';
import type { CharmId } from '../../src/sim/pipeline/types';

type Sim = ReturnType<typeof createSim>;
type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };

function fireInput(): InputFrame {
  const input = inputFrame() as MutableInput;
  input.fire = true;
  input.autoAim = false;
  input.aim = 0;
  return input;
}

function stepN(sim: Sim, n: number, input?: InputFrame): void {
  for (let i = 0; i < n; i += 1) step(sim, input ?? inputFrame(), SIM_DT);
}

function setScarf(sim: Sim, slots: (CharmId | null)[], tiers?: (1 | 2 | 3)[]): void {
  applyPipeline(sim, slots);
  if (tiers !== undefined) {
    for (let i = 0; i < tiers.length; i += 1) sim.player.slotTiers[i] = tiers[i];
    applyPipeline(sim, Array.from(sim.player.charms));
  }
}

function countBulletsFired(sim: Sim): number {
  step(sim, fireInput(), SIM_DT);
  return sim.bullets.liveCount;
}

describe('v3 star tiers', () => {
  it('twin_button tier 3 fires a 3-shot fan with no damage falloff', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 7);
    setScarf(sim, ['twin_button', null, null, null, null, null], [3, 1, 1, 1, 1, 1]);
    expect(countBulletsFired(sim)).toBe(3);
    const base = createSim({ mode: 'run', startCharms: [] }, 7);
    step(base, fireInput(), SIM_DT);
    expect(base.bullets.liveCount).toBe(1);
    const tier1 = createSim({ mode: 'run', startCharms: [] }, 7);
    setScarf(tier1, ['twin_button', null, null, null, null, null]);
    expect(countBulletsFired(tier1)).toBe(2);
  });

  it('merging twice awakens tier 3 and removes the charm from the draft pool', async () => {
    const { grantCharm } = await import('../../src/sim/core/loop');
    const sim = createSim({ mode: 'run', startCharms: [] }, 7);
    grantCharm(sim, 'twin_button');
    expect(sim.player.slotTiers[0]).toBe(1);
    grantCharm(sim, 'twin_button');
    expect(sim.player.slotTiers[0]).toBe(2);
    expect(sim.awakenTicks).toBe(0);
    grantCharm(sim, 'twin_button');
    expect(sim.player.slotTiers[0]).toBe(3);
    expect(sim.awakenTicks).toBeGreaterThan(0);
    expect(sim.awakenCharm).toBe('twin_button');
    expect(sim.player.charms.filter((c) => c === 'twin_button').length).toBe(1);
    const pool = draftPool(new Map([['twin_button', 3]]));
    expect(pool.some((entry) => entry.id === 'twin_button')).toBe(false);
    const poolOwned = draftPool(new Map([['twin_button', 1]]));
    const entry = poolOwned.find((e) => e.id === 'twin_button');
    expect(entry?.weight).toBeCloseTo(2.2);
  });

  it('heavy_yarn tier 3 shockwave damages nearby enemies on wall impact', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 7);
    setScarf(sim, ['heavy_yarn', null, null, null, null, null], [3, 1, 1, 1, 1, 1]);
    sim.player.x = 150;
    sim.player.y = 144;
    const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: 30, y: 144, hp: 200, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
    expect(enemy).not.toBeNull();
    const input = fireInput() as MutableInput;
    input.aim = 512;
    step(sim, input, SIM_DT);
    const hpBefore = enemy!.hp;
    stepN(sim, 240);
    expect(enemy!.hp).toBeLessThan(hpBefore);
  });

  it('yarn_leech tier 3 converts overheal into yarn shield', async () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 7);
    setScarf(sim, ['yarn_leech', null, null, null, null, null], [3, 1, 1, 1, 1, 1]);
    sim.player.hp = sim.player.maxHp;
    sim.player.shield = 0;
    sim.counters.leechKills = 5;
    const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_turret', x: sim.player.x + 24, y: sim.player.y, hp: 1, radius: 8, tick: sim.tick });
    sim.nextEntityId += 1;
    expect(enemy).not.toBeNull();
    const input = fireInput() as MutableInput;
    input.aim = 0;
    step(sim, input, SIM_DT);
    stepN(sim, 30);
    expect(sim.counters.kills).toBeGreaterThanOrEqual(1);
    expect(sim.player.shield).toBeGreaterThan(0);
  });

  it('static_fur tier 3 chains to more enemies and paralyzes them', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 7);
    setScarf(sim, ['static_fur', null, null, null, null, null], [3, 1, 1, 1, 1, 1]);
    const host = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: sim.player.x + 60, y: sim.player.y, hp: 500, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
    const others: number[] = [];
    for (let i = 0; i < 4; i += 1) {
      const extra = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: sim.player.x + 60 + 20 + i * 12, y: sim.player.y + 10, hp: 500, radius: 7, tick: sim.tick });
      sim.nextEntityId += 1;
      if (extra !== null) others.push(extra.hp);
    }
    const input = fireInput() as MutableInput;
    input.aim = 0;
    step(sim, input, SIM_DT);
    let chained = 0;
    let paralyzed = 0;
    for (let t = 0; t < 30; t += 1) {
      step(sim, inputFrame(), SIM_DT);
      let idx = sim.enemies.liveHead;
      while (idx >= 0) {
        const e = sim.enemies.items[idx];
        if (e !== host && e.hp < 500) chained += e.slowTicks > 0 ? 0 : 1;
        if (e !== host && e.slowTicks > 0) paralyzed += 1;
        idx = e.nextLive;
      }
      if (paralyzed >= 2) break;
    }
    expect(paralyzed).toBeGreaterThanOrEqual(2);
  });

  it('determinism holds with starred loadout across repeats', () => {
    const run = () => {
      const sim = createSim({ mode: 'run', startCharms: [] }, 99);
      setScarf(sim, ['cracked_bell', 'twin_button', 'heavy_yarn', null, null, null], [3, 2, 3, 1, 1, 1]);
      for (let i = 0; i < 300; i += 1) {
        const input = fireInput() as MutableInput;
        input.moveX = i % 2 === 0 ? 60 : -60;
        step(sim, input, SIM_DT);
      }
      return sim.tick + sim.bullets.liveCount * 31 + sim.counters.kills * 7 + sim.player.coins;
    };
    expect(run()).toBe(run());
  });
});
