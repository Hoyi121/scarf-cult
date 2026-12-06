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

  it('generates 1,000 floor-2 seeds with exactly 10 fully connected non-softlocked rooms', () => {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const dungeon = generateDungeon(seed, 2);
      expect(dungeon.floor).toBe(2);
      expect(dungeon.rooms.length).toBe(10);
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
      expect(seen.size).toBe(10);
      expect(dungeon.rooms.filter((room) => room.type === 'boss').length).toBe(1);
      expect(dungeon.rooms.filter((room) => room.type === 'treasure').length).toBe(1);
      expect(dungeon.rooms.filter((room) => room.type === 'altar').length).toBe(1);
      expect(dungeon.rooms[dungeon.bossId].isDeadEnd).toBe(true);
      expect(dungeon.rooms[dungeon.bossId].depth).toBeGreaterThanOrEqual(3);
    }
  });


  it('keeps every room internally walkable without softlocks on both floors for 1,000 seeds each', () => {
    const grid: TileGrid = { width: 24, height: 18, cells: new Uint8Array(24 * 18) };
    for (const floor of [1, 2]) {
      for (let seed = 1; seed <= 1000; seed += 1) {
        const dungeon = generateDungeon(seed, floor);
        for (const room of dungeon.rooms) {
          buildRoomGrid(room, grid);
          let start = 9 * 24 + 12;
          if (grid.cells[start] === 80) {
            start = 8 * 24 + 12;
            if (grid.cells[start] === 80) start = 7 * 24 + 7;
          }
          const seen = new Uint8Array(24 * 18);
          const queue = [start];
          seen[start] = 1;
          let reachable = 0;
          while (queue.length > 0) {
            const cur = queue.shift() ?? 0;
            reachable += 1;
            const x = cur % 24;
            const y = Math.floor(cur / 24);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= 24 || ny >= 18) continue;
              const ni = ny * 24 + nx;
              if (seen[ni] || grid.cells[ni] === 35 || grid.cells[ni] === 68 || grid.cells[ni] === 80) continue;
              seen[ni] = 1;
              queue.push(ni);
            }
          }
          let open = 0;
          for (let ty = 1; ty < 17; ty += 1) {
            for (let tx = 1; tx < 23; tx += 1) {
              const code = grid.cells[ty * 24 + tx];
              if (code !== 35 && code !== 80) open += 1;
            }
          }
          expect(reachable, `floor ${floor} seed ${seed} room ${room.id}`).toBe(open);
        }
      }
    }
  });

});
