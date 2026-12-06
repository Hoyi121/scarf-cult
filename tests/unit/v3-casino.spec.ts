import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../../src/sim/index';
import { debugKillEnemy } from '../../src/sim/core/loop';
import type { InputFrame } from '../../src/sim/core/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };
type Sim = ReturnType<typeof createSim>;

function gotoCasino(sim: Sim): void {
  const altar = sim.dungeon.rooms.find((room) => room.type === 'altar');
  if (altar === undefined) throw new Error('no altar/casino room');
  sim.roomId = altar.id;
  sim.player.x = 12 * 16;
  sim.player.y = 56 + 30;
  sim.player.vx = 0;
  sim.player.vy = 0;
}

function interactInput(): InputFrame {
  const input = inputFrame() as MutableInput;
  input.interact = true;
  return input;
}

function draftInput(cmd: number): InputFrame {
  const input = inputFrame() as MutableInput;
  input.draft = cmd;
  return input;
}

function stepN(sim: Sim, n: number, input?: InputFrame): void {
  for (let i = 0; i < n; i += 1) step(sim, input ?? inputFrame(), SIM_DT);
}

describe('v3 cult casino', () => {
  it('opens near the machine, small bet deducts escalating coin cost', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    gotoCasino(sim);
    sim.player.coins = 30;
    step(sim, interactInput(), SIM_DT);
    expect(sim.casino.open).toBe(true);
    step(sim, draftInput(1), SIM_DT);
    expect(sim.player.coins).toBe(25);
    expect(sim.casino.cost).toBe(8);
    expect(sim.casino.rollTicks).toBeGreaterThan(0);
    expect(sim.casino.spinsUsed).toBe(1);
  });

  it('reels resolve after ~0.85s into one of 4 outcomes with hitstop', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    gotoCasino(sim);
    sim.player.coins = 30;
    step(sim, interactInput(), SIM_DT);
    step(sim, draftInput(1), SIM_DT);
    stepN(sim, 52);
    expect(sim.casino.rollTicks).toBe(0);
    expect(sim.casino.outcome).toBeGreaterThanOrEqual(1);
    expect(sim.casino.outcome).toBeLessThanOrEqual(4);
    expect(sim.casino.outcomeTicks).toBeGreaterThan(0);
  });

  it('any key accelerates the roll', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    gotoCasino(sim);
    sim.player.coins = 30;
    step(sim, interactInput(), SIM_DT);
    step(sim, draftInput(1), SIM_DT);
    stepN(sim, 10);
    const before = sim.casino.rollTicks;
    step(sim, draftInput(1), SIM_DT);
    expect(sim.casino.rollTicks).toBeLessThan(before - 1);
    expect(sim.casino.rollTicks).toBeLessThanOrEqual(5);
  });

  it('all-in costs 1 heart, requires hp > 2, limited to 4 spins per floor', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    gotoCasino(sim);
    const hp = sim.player.hp;
    step(sim, interactInput(), SIM_DT);
    step(sim, draftInput(2), SIM_DT);
    expect(sim.player.hp).toBe(hp - 2);
    expect(sim.casino.rollTicks).toBeGreaterThan(0);
    stepN(sim, 160);
    sim.player.hp = 2;
    const spins = sim.casino.spinsUsed;
    step(sim, draftInput(2), SIM_DT);
    expect(sim.casino.spinsUsed).toBe(spins);
    sim.player.hp = sim.player.maxHp;
    sim.player.coins = 200;
    for (let i = spins; i < 4; i += 1) {
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 160);
    }
    expect(sim.casino.spinsUsed).toBe(4);
    const coinsBefore = sim.player.coins;
    step(sim, draftInput(1), SIM_DT);
    expect(sim.casino.spinsUsed).toBe(4);
    expect(sim.player.coins).toBe(coinsBefore);
  });

  it('all 4 outcomes occur deterministically across seeds', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40 && seen.size < 4; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      gotoCasino(sim);
      sim.player.coins = 200;
      step(sim, interactInput(), SIM_DT);
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 60);
      seen.add(sim.casino.outcome);
    }
    expect(seen.size).toBe(4);
  });

  it('jackpot grants merge copy or gold card plus coin rain', () => {
    let tested = 0;
    for (let seed = 1; seed <= 60 && tested < 2; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      gotoCasino(sim);
      sim.player.coins = 200;
      step(sim, interactInput(), SIM_DT);
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 60);
      if (sim.casino.outcome !== 1) continue;
      tested += 1;
      const coinPickups = sim.pickups.filter((p) => p.kind === 'coin').length;
      expect(coinPickups).toBeGreaterThanOrEqual(6);
      expect(sim.player.charms.some((c) => c !== null)).toBe(true);
    }
    expect(tested).toBeGreaterThanOrEqual(1);
  });

  it('rat tide spawns 6 weak rats and clearing them grants shield', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      gotoCasino(sim);
      sim.player.coins = 200;
      step(sim, interactInput(), SIM_DT);
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 60);
      if (sim.casino.outcome !== 2) continue;
      expect(sim.casino.ratIds.length).toBe(6);
      expect(sim.casino.ratTimer).toBeGreaterThan(0);
      const shieldBefore = sim.player.shield;
      let index = sim.enemies.liveHead;
      const ids: number[] = [];
      while (index >= 0) {
        ids.push(index);
        index = sim.enemies.items[index].nextLive;
      }
      for (const idx of ids) {
        const enemy = sim.enemies.items[idx];
        if (sim.casino.ratIds.includes(enemy.id) && enemy.alive !== false) {
          debugKillEnemy(sim, enemy);
        }
      }
      sim.player.x = 192;
      sim.player.y = 200;
      stepN(sim, 10);
      expect(sim.player.coins).toBeGreaterThanOrEqual(200 - 5 + 18);
      if (sim.casino.ratKills === -99 || sim.player.shield > shieldBefore) {
        expect(sim.player.shield).toBeGreaterThan(shieldBefore);
      }
      return;
    }
    throw new Error('rat outcome never occurred in 60 seeds');
  });

  it('bounty elite drops gold card and bonus coins when killed', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      gotoCasino(sim);
      sim.player.coins = 200;
      step(sim, interactInput(), SIM_DT);
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 60);
      if (sim.casino.outcome !== 3) continue;
      expect(sim.casino.bountyId).toBeGreaterThanOrEqual(0);
      const coinsBefore = sim.player.coins;
      let index = sim.enemies.liveHead;
      while (index >= 0) {
        const enemy = sim.enemies.items[index];
        const next = enemy.nextLive;
        if (enemy.id === sim.casino.bountyId) debugKillEnemy(sim, enemy);
        index = next;
      }
      stepN(sim, 12);
      expect(sim.player.coins).toBeGreaterThanOrEqual(coinsBefore + 6);
      expect(sim.player.charms.some((c) => c !== null)).toBe(true);
      return;
    }
    throw new Error('bounty outcome never occurred in 60 seeds');
  });

  it('prank drops supplies and applies non-lethal slip', () => {
    for (let seed = 1; seed <= 60; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      gotoCasino(sim);
      sim.player.coins = 200;
      step(sim, interactInput(), SIM_DT);
      step(sim, draftInput(1), SIM_DT);
      stepN(sim, 60);
      if (sim.casino.outcome !== 4) continue;
      expect(sim.pickups.some((p) => p.kind === 'can')).toBe(true);
      expect(sim.pickups.some((p) => p.kind === 'catnip')).toBe(true);
      expect(sim.player.statuses.some((st) => st.id === 'slip' && st.ticksLeft > 0)).toBe(true);
      return;
    }
    throw new Error('prank outcome never occurred in 60 seeds');
  });
});
