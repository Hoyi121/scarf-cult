import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step, applyPipeline } from '../../src/sim/index';
import { releaseEnemy } from '../../src/sim/enemies/pool';
import type { Dir } from '../../src/sim/dungeon/types';
import type { InputFrame } from '../../src/sim/core/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };
type Sim = ReturnType<typeof createSim>;

function stepN(sim: Sim, n: number, input?: InputFrame): void {
  for (let i = 0; i < n; i += 1) step(sim, input ?? inputFrame(), SIM_DT);
}

function gotoCasino(sim: Sim): void {
  const altar = sim.dungeon.rooms.find((room) => room.type === 'altar');
  if (altar === undefined) throw new Error('no altar room');
  sim.roomId = altar.id;
  sim.player.vx = 0;
  sim.player.vy = 0;
}

describe('v3 review regressions', () => {
  it('nausea shuffle carries slot tiers with the charms', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    sim.player.openSlots = 6;
    applyPipeline(sim, ['twin_button', 'heavy_yarn', null, null, null, null]);
    sim.player.slotTiers[0] = 3;
    sim.player.slotTiers[1] = 2;
    applyPipeline(sim, Array.from(sim.player.charms));
    sim.items.can = 1;
    sim.player.hp = sim.player.maxHp - 1;
    const tiersBefore = new Map<unknown, number>();
    for (let i = 0; i < 6; i += 1) {
      if (sim.player.charms[i] !== null) tiersBefore.set(sim.player.charms[i], sim.player.slotTiers[i]);
    }
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const input = inputFrame() as MutableInput;
      input.item = 1;
      sim.items.can = 1;
      sim.player.hp = sim.player.maxHp - 1;
      step(sim, input, SIM_DT);
      if (sim.player.statuses.some((st) => st.id === 'nausea')) break;
    }
    for (let i = 0; i < 6; i += 1) {
      const charm = sim.player.charms[i];
      if (charm !== null && tiersBefore.has(charm)) {
        expect(sim.player.slotTiers[i], `tier of ${String(charm)}`).toBe(tiersBefore.get(charm));
      }
    }
  });

  it('interacting at the slot machine never triggers altar sacrifice', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    gotoCasino(sim);
    sim.player.x = 12 * 16;
    sim.player.y = 56 + 20;
    const hp = sim.player.hp;
    const input = inputFrame() as MutableInput;
    input.interact = true;
    step(sim, input, SIM_DT);
    expect(sim.casino.open).toBe(true);
    expect(sim.player.hp).toBe(hp);
  });

  it('leaving the room mid-roll refunds the stake and spin', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    gotoCasino(sim);
    sim.player.x = 12 * 16;
    sim.player.y = 56 + 30;
    sim.player.coins = 30;
    const interact = inputFrame() as MutableInput;
    interact.interact = true;
    step(sim, interact, SIM_DT);
    const bet = inputFrame() as MutableInput;
    bet.draft = 1;
    step(sim, bet, SIM_DT);
    expect(sim.casino.rollTicks).toBeGreaterThan(0);
    expect(sim.player.coins).toBe(25);
    expect(sim.casino.cost).toBe(8);
    const start = sim.dungeon.startId;
    sim.roomId = start;
    stepN(sim, 2);
    expect(sim.casino.rollTicks).toBe(0);
    expect(sim.player.coins).toBe(30);
    expect(sim.casino.cost).toBe(5);
    expect(sim.casino.spinsUsed).toBe(0);
  });

  it('all-in heart stake is refunded on early exit', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    gotoCasino(sim);
    sim.player.x = 12 * 16;
    sim.player.y = 56 + 30;
    const interact = inputFrame() as MutableInput;
    interact.interact = true;
    step(sim, interact, SIM_DT);
    const hp = sim.player.hp;
    const bet = inputFrame() as MutableInput;
    bet.draft = 2;
    step(sim, bet, SIM_DT);
    expect(sim.player.hp).toBe(hp - 2);
    sim.roomId = sim.dungeon.startId;
    stepN(sim, 2);
    expect(sim.player.hp).toBe(hp);
  });

  it('pending draft survives walking out through a door before it opens', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    const start = sim.dungeon.rooms[sim.dungeon.startId];
    const dir = (['N', 'E', 'S', 'W'] as Dir[]).find((d) => start.doors[d] !== null);
    if (dir === undefined) throw new Error('start room has no doors');
    if (dir === 'N') { sim.player.x = 192; sim.player.y = 24; }
    else if (dir === 'E') { sim.player.x = 360; sim.player.y = 144; }
    else if (dir === 'S') { sim.player.x = 192; sim.player.y = 264; }
    else { sim.player.x = 24; sim.player.y = 144; }
    step(sim, inputFrame(), SIM_DT);
    const combatRoom = sim.roomId;
    let index = sim.enemies.liveHead;
    while (index >= 0) {
      const enemy = sim.enemies.items[index];
      const next = enemy.nextLive;
      if (enemy.kind !== 'candle' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket' && enemy.kind !== 'eye_turret') releaseEnemy(sim.enemies, enemy);
      index = next;
    }
    for (let i = 0; i < 60 && !sim.dungeon.rooms[combatRoom].cleared; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.draft.pendingTicks).toBeGreaterThan(0);
    const room = sim.dungeon.rooms[combatRoom];
    const exitDir = (['N', 'E', 'S', 'W'] as Dir[]).find((d) => room.doors[d] !== null);
    if (exitDir === undefined) throw new Error('no exit');
    if (exitDir === 'N') { sim.player.x = 192; sim.player.y = 24; }
    else if (exitDir === 'E') { sim.player.x = 360; sim.player.y = 144; }
    else if (exitDir === 'S') { sim.player.x = 192; sim.player.y = 264; }
    else { sim.player.x = 24; sim.player.y = 144; }
    step(sim, inputFrame(), SIM_DT);
    stepN(sim, 30);
    expect(sim.draft.open).toBe(true);
  });

  it('draft commands never become casino bets while the draft is open', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 5);
    gotoCasino(sim);
    sim.player.x = 12 * 16;
    sim.player.y = 56 + 20;
    sim.player.coins = 30;
    const interact = inputFrame() as MutableInput;
    interact.interact = true;
    step(sim, interact, SIM_DT);
    expect(sim.casino.open).toBe(true);
    sim.draft.open = true;
    sim.draft.freePickUsed = false;
    sim.draft.cards = [null, { kind: 'charm', charm: 'twin_button' }, null];
    const hp = sim.player.hp;
    const coins = sim.player.coins;
    const pick = inputFrame() as MutableInput;
    pick.draft = 2;
    step(sim, pick, SIM_DT);
    expect(sim.casino.rollTicks).toBe(0);
    expect(sim.player.hp).toBe(hp);
    expect(sim.player.coins).toBe(coins);
    expect(Array.from(sim.player.charms)).toContain('twin_button');
  });
});
