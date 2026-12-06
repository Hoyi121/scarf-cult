import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../src/sim/index';
import { spawnEnemy } from '../src/sim/enemies/pool';
import type { InputFrame } from '../src/sim/core/types';

function mutable(patch: Partial<InputFrame>): InputFrame {
  return { ...inputFrame(), ...patch };
}

function crossFirstDoor(sim: ReturnType<typeof createSim>): void {
  const room = sim.dungeon.rooms[sim.roomId];
  const dir = (['N', 'E', 'S', 'W'] as const).find((d) => room.doors[d] !== null);
  if (!dir) throw new Error('no door');
  if (dir === 'N') { sim.player.x = 192; sim.player.y = 23; }
  if (dir === 'S') { sim.player.x = 192; sim.player.y = 265; }
  if (dir === 'W') { sim.player.x = 23; sim.player.y = 144; }
  if (dir === 'E') { sim.player.x = 361; sim.player.y = 144; }
  step(sim, inputFrame(), SIM_DT);
}

describe('release review regressions', () => {
  it('crossing a room releases player-bullet pipeline references', () => {
    const sim = createSim({ mode: 'run', startCharms: ['cracked_bell'] }, 501);
    step(sim, mutable({ fire: true, autoAim: false, aim: 0 }), SIM_DT);
    expect(sim.pipeline.refCount).toBeGreaterThan(0);
    crossFirstDoor(sim);
    expect(sim.pipeline.refCount).toBe(0);
  });

  it('crossing a room clears carried enemies, loot, lures, sigils, and boss state', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 502);
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: 100, y: 100, hp: 26, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
    sim.pickups.push({ x: 100, y: 100, kind: 'heart', charmIndex: -1 });
    sim.lures.push({ x: 100, y: 100, ticksLeft: 100 });
    sim.sigils.push({ x: 100, y: 100, radius: 30, ticksLeft: 100, tickTimer: 1, tickDamage: 1, tier: 1, zapTimer: 60, zapDamage: 0, zapInterval: 60, slowInside: 0 });
    sim.boss = { kind: 'grand_vacuum', hp: 420, maxHp: 420, phase: 1, invulnerableTicks: 0, attackTicks: 10, transformed: false };
    const before = sim.enemies.liveCount;
    expect(before).toBeGreaterThan(0);
    crossFirstDoor(sim);
    expect(sim.pickups.length).toBe(0);
    expect(sim.lures.length).toBe(0);
    expect(sim.sigils.length).toBe(0);
    if (sim.dungeon.rooms[sim.roomId].type !== 'combat' && sim.dungeon.rooms[sim.roomId].type !== 'boss') {
      expect(sim.enemies.liveCount).toBe(0);
      expect(sim.boss).toBeNull();
    }
  });

  it('locked scarf slots cannot receive swapped charms', () => {
    const sim = createSim({ mode: 'run', startCharms: ['cracked_bell', 'heavy_yarn'] }, 503);
    sim.player.openSlots = 4;
    const before = Array.from(sim.player.charms);
    step(sim, mutable({ swapA: 0, swapB: 4 }), SIM_DT);
    expect(Array.from(sim.player.charms)).toEqual(before);
  });

  it('catnip halves the next firing cooldown while preserving the speed bonus design', () => {
    const normal = createSim({ mode: 'run', startCharms: [] }, 504);
    step(normal, mutable({ fire: true, autoAim: false, aim: 0 }), SIM_DT);
    const frenzy = createSim({ mode: 'run', startCharms: [] }, 504);
    frenzy.player.statuses.push({ id: 'frenzy', ticksLeft: 480 });
    step(frenzy, mutable({ fire: true, autoAim: false, aim: 0 }), SIM_DT);
    expect(frenzy.player.fireCooldown).toBeLessThan(normal.player.fireCooldown * 0.6);
  });
});
