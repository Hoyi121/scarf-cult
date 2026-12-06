import { describe, expect, it } from 'vitest';
import { generateDungeon } from '../src/sim/dungeon/generate';
import { buildRoomGrid } from '../src/sim/dungeon/rooms';
import type { TileGrid } from '../src/sim/collision/tiles';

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
    const grid: TileGrid = { width: 24, height: 18, cells: new Uint8Array(24 * 18) };
    const doorCenters = {
      N: { x: 12 * 16, y: 0 },
      S: { x: 12 * 16, y: 17 * 16 },
      W: { x: 0, y: 9 * 16 },
      E: { x: 23 * 16, y: 9 * 16 },
    } as const;
    for (let seed = 1; seed <= 1000; seed += 1) {
      const dungeon = generateDungeon(seed);
      for (const room of dungeon.rooms) {
        if (room.type !== 'combat') continue;
        buildRoomGrid(room, grid);
        for (let ty = 1; ty < 17; ty += 1) {
          for (let tx = 1; tx < 23; tx += 1) {
            if (grid.cells[ty * 24 + tx] !== 80) continue;
            const px = tx * 16 + 8;
            const py = ty * 16 + 8;
            for (const dir of ['N', 'E', 'S', 'W'] as const) {
              if (room.doors[dir] === null) continue;
              const door = doorCenters[dir];
              const distance = Math.sqrt((px - door.x) * (px - door.x) + (py - door.y) * (py - door.y));
              expect(distance).toBeGreaterThanOrEqual(48);
            }
          }
        }
      }
    }
  });
});
