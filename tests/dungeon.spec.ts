import { describe, expect, it } from 'vitest';
import { generateDungeon } from '../src/sim/dungeon/generate';

describe('seeded 9-room dungeon generation', () => {
  it('generates 1,000 seeds with exactly 9 fully connected non-overlapping rooms', () => {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const dungeon = generateDungeon(seed);
      expect(dungeon.rooms.length).toBe(9);
      const coords = new Set(dungeon.rooms.map((room) => `${room.gx},${room.gy}`));
      expect(coords.size).toBe(9);
      const queue = [dungeon.startId];
      const seen = new Set(queue);
      while (queue.length > 0) {
        const room = dungeon.rooms[queue.shift() ?? 0];
        for (const dir of ['N', 'E', 'S', 'W'] as const) {
          const next = room.doors[dir];
          if (next !== null && !seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      expect(seen.size).toBe(9);
      expect(dungeon.rooms.filter((room) => room.type === 'boss').length).toBe(1);
      expect(dungeon.rooms.filter((room) => room.type === 'treasure').length).toBe(1);
      expect(dungeon.rooms.filter((room) => room.type === 'altar').length).toBe(1);
      expect(dungeon.rooms[dungeon.bossId].isDeadEnd).toBe(true);
    }
  });

  it('keeps combat obstacles outside the 48px door entry safety zone', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const dungeon = generateDungeon(seed);
      for (const room of dungeon.rooms) {
        if (room.type !== 'combat') continue;
        for (const spawn of Object.values(room.entrySpawn)) {
          expect(spawn.tx).toBeGreaterThanOrEqual(2);
          expect(spawn.tx).toBeLessThanOrEqual(21);
          expect(spawn.ty).toBeGreaterThanOrEqual(2);
          expect(spawn.ty).toBeLessThanOrEqual(15);
        }
      }
    }
  });
});
