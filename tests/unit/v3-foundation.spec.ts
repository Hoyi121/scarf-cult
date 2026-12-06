import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step } from '../../src/sim/index';
import { spawnBullet } from '../../src/sim/bullets/pool';
import { spawnEnemy } from '../../src/sim/enemies/pool';
import { releaseEnemy } from '../../src/sim/enemies/pool';
import type { Dir } from '../../src/sim/dungeon/types';
import type { InputFrame } from '../../src/sim/core/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };

function enemyBulletAt(sim: ReturnType<typeof createSim>, x: number, y: number, damage = 1): void {
  spawnBullet(sim.enemyBullets, {
    id: sim.nextEntityId,
    owner: 'enemy',
    generation: 0,
    pipelineId: -1,
    segment: 0,
    x,
    y,
    vx: 0,
    vy: 0,
    z: 0,
    vz: 0,
    originAngle: 0,
    radius: 1,
    damage,
    life: 60,
    pierce: 0,
    knockback: 0,
    tick: sim.tick,
  });
  sim.nextEntityId += 1;
}

function enterFirstCombat(sim: ReturnType<typeof createSim>): void {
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

describe('v3 action feel foundation', () => {
  it('uses a smaller downward-offset player hurt circle than the visual body', () => {
    const outside = createSim({ mode: 'run', startCharms: [] }, 81);
    const hp = outside.player.hp;
    enemyBulletAt(outside, outside.player.x, outside.player.y - 6);
    step(outside, inputFrame(), SIM_DT);
    expect(outside.player.hp).toBe(hp);

    const inside = createSim({ mode: 'run', startCharms: [] }, 81);
    const insideHp = inside.player.hp;
    enemyBulletAt(inside, inside.player.x, inside.player.y + 2);
    step(inside, inputFrame(), SIM_DT);
    expect(inside.player.hp).toBe(insideHp - 1);
  });

  it('buffers a fresh fire press for five ticks, but not six', () => {
    const buffered = createSim({ mode: 'run', startCharms: [] }, 4);
    buffered.player.fireCooldown = 5;
    const press = inputFrame() as MutableInput;
    press.firePressed = true;
    press.autoAim = false;
    press.aim = 0;
    step(buffered, press, SIM_DT);
    press.firePressed = false;
    for (let i = 0; i < 4; i += 1) step(buffered, press, SIM_DT);
    expect(buffered.bullets.liveCount).toBe(1);

    const expired = createSim({ mode: 'run', startCharms: [] }, 4);
    expired.player.fireCooldown = 6;
    const latePress = inputFrame() as MutableInput;
    latePress.firePressed = true;
    step(expired, latePress, SIM_DT);
    latePress.firePressed = false;
    for (let i = 0; i < 5; i += 1) step(expired, latePress, SIM_DT);
    expect(expired.bullets.liveCount).toBe(0);
  });

  it('protects a new enemy from contact damage for exactly 27 ticks', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 11);
    const enemy = spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind: 'gray_rat',
      x: sim.player.x,
      y: sim.player.y - 2,
      hp: 40,
      radius: 7,
      tick: sim.tick,
      spawnTicks: 27,
    });
    expect(enemy).not.toBeNull();
    const hp = sim.player.hp;
    for (let i = 0; i < 27; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.player.hp).toBe(hp);
    step(sim, inputFrame(), SIM_DT);
    expect(sim.player.hp).toBe(hp - 1);
  });

  it('prevents a newly spawned enemy from firing while protected', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 15);
    const enemy = spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind: 'eye_acolyte',
      x: 80,
      y: 80,
      hp: 40,
      radius: 7,
      tick: sim.tick,
      spawnTicks: 27,
    });
    expect(enemy).not.toBeNull();
    enemy!.fireTimer = 95;
    for (let i = 0; i < 27; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.enemyBullets.liveCount).toBe(0);
    for (let i = 0; i < 7; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(sim.enemyBullets.liveCount).toBeGreaterThan(0);
  });

  it('consumes shield before health', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 12);
    sim.player.shield = 1;
    const hp = sim.player.hp;
    enemyBulletAt(sim, sim.player.x, sim.player.y + 2);
    step(sim, inputFrame(), SIM_DT);
    expect(sim.player.shield).toBe(0);
    expect(sim.player.hp).toBe(hp);
    enemyBulletAt(sim, sim.player.x, sim.player.y + 2);
    sim.player.iframes = 0;
    step(sim, inputFrame(), SIM_DT);
    expect(sim.player.hp).toBe(hp - 1);
  });

  it('keeps combat enemies at least 110px from every room door across seeds', () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const sim = createSim({ mode: 'run', startCharms: [] }, seed);
      enterFirstCombat(sim);
      const room = sim.dungeon.rooms[sim.roomId];
      const doors = (['N', 'E', 'S', 'W'] as const)
        .filter((dir) => room.doors[dir] !== null)
        .map((dir) => dir === 'N' ? [192, 0] : dir === 'E' ? [384, 144] : dir === 'S' ? [192, 288] : [0, 144]);
      let index = sim.enemies.liveHead;
      while (index >= 0) {
        const enemy = sim.enemies.items[index];
        if (enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket' && enemy.kind !== 'candle') {
          for (const [x, y] of doors) expect((enemy.x - x) ** 2 + (enemy.y - y) ** 2).toBeGreaterThanOrEqual(110 * 110);
        }
        index = enemy.nextLive;
      }
    }
  });

  it('awards coins for kills, grazes, and combat clears', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 21);
    const enemy = spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind: 'gray_rat',
      x: sim.player.x + 20,
      y: sim.player.y,
      hp: 1,
      radius: 7,
      tick: sim.tick,
    });
    expect(enemy).not.toBeNull();
    const input = inputFrame() as MutableInput;
    input.fire = true;
    input.autoAim = false;
    input.aim = 0;
    for (let i = 0; i < 8 && sim.player.coins === 0; i += 1) step(sim, input, SIM_DT);
    expect(sim.player.coins).toBe(1);

    const target = createSim({ mode: 'run', startCharms: [] }, 22);
    step(target, inputFrame(), SIM_DT);
    enemyBulletAt(target, target.scarf.x[6], target.scarf.y[6]);
    step(target, inputFrame(), SIM_DT);
    expect(target.player.coins).toBe(1);

    const clear = createSim({ mode: 'run', startCharms: [] }, 23);
    enterFirstCombat(clear);
    let index = clear.enemies.liveHead;
    while (index >= 0) {
      const current = clear.enemies.items[index];
      const next = current.nextLive;
      if (current.kind !== 'pot' && current.kind !== 'yarn_basket' && current.kind !== 'candle' && current.kind !== 'eye_turret' && current.kind !== 'gray_rat') {
        releaseEnemy(clear.enemies, current);
      }
      index = next;
    }
    for (let i = 0; i < 35; i += 1) step(clear, inputFrame(), SIM_DT);
    expect(clear.player.coins).toBe(2);
  });
});
