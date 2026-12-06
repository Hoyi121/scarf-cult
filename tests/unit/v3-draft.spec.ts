import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../../src/sim/index';
import { releaseEnemy } from '../../src/sim/enemies/pool';
import type { Dir } from '../../src/sim/dungeon/types';
import type { InputFrame } from '../../src/sim/core/types';
import type { CharmId } from '../../src/sim/pipeline/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };
type Sim = ReturnType<typeof createSim>;

function enterFirstCombat(sim: Sim): void {
  const queue: { roomId: number; path: Dir[] }[] = [{ roomId: sim.dungeon.startId, path: [] }];
  const visited = new Set<number>();
  let route: Dir[] | null = null;
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current.roomId)) continue;
    visited.add(current.roomId);
    if (sim.dungeon.rooms[current.roomId].type === 'combat') {
      route = current.path;
      break;
    }
    const room = sim.dungeon.rooms[current.roomId];
    for (const dir of ['N', 'E', 'S', 'W'] as const) {
      const next = room.doors[dir];
      if (next !== null && !visited.has(next)) queue.push({ roomId: next, path: [...current.path, dir] });
    }
  }
  if (route === null) throw new Error('no combat room found');
  for (const dir of route) {
    sim.player.vx = 0;
    sim.player.vy = 0;
    if (dir === 'N') { sim.player.x = 192; sim.player.y = 24; }
    else if (dir === 'E') { sim.player.x = 360; sim.player.y = 144; }
    else if (dir === 'S') { sim.player.x = 192; sim.player.y = 264; }
    else { sim.player.x = 24; sim.player.y = 144; }
    step(sim, inputFrame(), SIM_DT);
  }
}

function clearRoom(sim: Sim): void {
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    const next = enemy.nextLive;
    if (enemy.kind !== 'candle' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket' && enemy.kind !== 'eye_turret' && enemy.kind !== 'gray_rat') {
      releaseEnemy(sim.enemies, enemy);
    }
    index = next;
  }
}

function stepN(sim: Sim, n: number, input?: InputFrame): void {
  for (let i = 0; i < n; i += 1) step(sim, input ?? inputFrame(), SIM_DT);
}

function settleClear(sim: Sim): void {
  for (let i = 0; i < 45 && !sim.dungeon.rooms[sim.roomId].cleared; i += 1) step(sim, inputFrame(), SIM_DT);
  if (!sim.dungeon.rooms[sim.roomId].cleared) throw new Error('room did not clear');
}

function openFirstDraft(sim: Sim): void {
  enterFirstCombat(sim);
  clearRoom(sim);
  settleClear(sim);
  stepN(sim, 22);
  if (!sim.draft.open) throw new Error('draft did not open');
}

function draftCmd(cmd: number): InputFrame {
  const input = inputFrame() as MutableInput;
  input.draft = cmd;
  return input;
}

describe('v3 draft board', () => {
  it('opens 21 ticks after a combat room clear and not before', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 81);
    enterFirstCombat(sim);
    clearRoom(sim);
    settleClear(sim);
    stepN(sim, 1);
    expect(sim.draft.open).toBe(false);
    expect(sim.draft.pendingTicks).toBeGreaterThan(0);
    stepN(sim, 20);
    expect(sim.draft.open).toBe(true);
    expect(sim.draft.cards.every((c) => c !== null)).toBe(true);
  });

  it('is deterministic for the same seed', () => {
    const a = createSim({ mode: 'run', startCharms: [] }, 42);
    const b = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(a);
    openFirstDraft(b);
    const ids = (sim: Sim) => sim.draft.cards.map((c) => (c?.kind === 'charm' ? c.charm : c?.kind));
    expect(ids(a)).toEqual(ids(b));
  });

  it('grants a free pick then closes in a normal room', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    sim.draft.elite = false;
    const before = sim.player.coins;
    step(sim, draftCmd(1), SIM_DT);
    expect(sim.draft.open).toBe(false);
    expect(sim.player.coins).toBe(before);
  });

  it('reroll costs 3 then 5 and rejects when broke', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    sim.player.coins = 8;
    step(sim, draftCmd(4), SIM_DT);
    expect(sim.player.coins).toBe(5);
    expect(sim.draft.rerollCost).toBe(5);
    step(sim, draftCmd(4), SIM_DT);
    expect(sim.player.coins).toBe(0);
    expect(sim.draft.rerollCost).toBe(7);
    step(sim, draftCmd(4), SIM_DT);
    expect(sim.player.coins).toBe(0);
    expect(sim.draft.rerollCost).toBe(7);
  });

  it('locked card survives rerolls and carries into the next room draft', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    const lockedCard = sim.draft.cards[0];
    expect(lockedCard).not.toBeNull();
    sim.player.coins = 30;
    step(sim, draftCmd(6), SIM_DT);
    expect(sim.draft.lockedIndex).toBe(0);
    step(sim, draftCmd(4), SIM_DT);
    expect(sim.draft.cards[0]?.kind).toBe(lockedCard?.kind);
    if (lockedCard?.kind === 'charm') expect(sim.draft.cards[0]?.charm).toBe(lockedCard.charm);
    step(sim, draftCmd(5), SIM_DT);
    expect(sim.draft.open).toBe(false);
    expect(sim.draft.lockedId).not.toBeNull();
    enterFirstCombat(sim);
    clearRoom(sim);
    settleClear(sim);
    stepN(sim, 22);
    expect(sim.draft.open).toBe(true);
    expect(sim.draft.cards[sim.draft.lockedIndex]?.kind).toBe(lockedCard?.kind);
  });

  it('skip grants +3 coins only when no pick was made', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    const before = sim.player.coins;
    step(sim, draftCmd(5), SIM_DT);
    expect(sim.player.coins).toBe(before + 3);
    expect(sim.draft.open).toBe(false);
  });

  it('elite rooms allow a paid second pick for 6 coins', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    sim.draft.elite = true;
    sim.player.coins = 10;
    step(sim, draftCmd(1), SIM_DT);
    expect(sim.draft.open).toBe(true);
    step(sim, draftCmd(2), SIM_DT);
    expect(sim.player.coins).toBe(4);
    expect(sim.draft.open).toBe(false);
  });

  it('merges a duplicate charm into the tier instead of a new slot', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 42);
    openFirstDraft(sim);
    const idx = sim.draft.cards.findIndex((c) => c?.kind === 'charm');
    if (idx < 0) {
      step(sim, draftCmd(5), SIM_DT);
      return;
    }
    const charm = sim.draft.cards[idx]?.charm as CharmId;
    step(sim, draftCmd(idx + 1), SIM_DT);
    const slot = sim.player.charms.indexOf(charm);
    expect(slot).toBeGreaterThanOrEqual(0);
    expect(sim.player.slotTiers[slot]).toBe(1);
    enterFirstCombat(sim);
    clearRoom(sim);
    settleClear(sim);
    stepN(sim, 22);
    const hand = sim.draft.cards.map((c) => (c?.kind === 'charm' ? c.charm : null));
    if (!hand.includes(charm)) {
      step(sim, draftCmd(5), SIM_DT);
      return;
    }
    const pick = hand.indexOf(charm);
    step(sim, draftCmd(pick + 1), SIM_DT);
    expect(sim.player.slotTiers[slot]).toBe(2);
    expect(sim.player.charms.filter((c) => c === charm).length).toBe(1);
  });
});

describe('v3 yarn shield loop', () => {
  it('caps red hearts plus shield at eight hearts', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    sim.player.maxHp = 6;
    sim.player.hp = 6;
    sim.player.shield = 0;
    sim.pickups.push({ x: sim.player.x, y: sim.player.y, kind: 'shield', charmIndex: -1 });
    stepN(sim, 3);
    expect(sim.player.shield).toBe(2);
    for (let i = 0; i < 20; i += 1) {
      sim.pickups.push({ x: sim.player.x, y: sim.player.y, kind: 'shield', charmIndex: -1 });
      stepN(sim, 2);
    }
    expect(sim.player.shield).toBeLessThanOrEqual(16 - sim.player.maxHp);
  });
});
