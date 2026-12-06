import { mulberry32 } from '../rng/mulberry32';
import type { DungeonGraph, Dir, RoomNode } from './types';

const DIRS: readonly [Dir, number, number][] = [['N', 0, -1], ['E', 1, 0], ['S', 0, 1], ['W', -1, 0]];
const OPPOSITE: Record<Dir, Dir> = { N: 'S', E: 'W', S: 'N', W: 'E' };

function emptyDoors(): Record<Dir, number | null> {
  return { N: null, E: null, S: null, W: null };
}

function key(x: number, y: number): number {
  return x + y * 9;
}

export function generateDungeon(seed: number, floor = 1): DungeonGraph {
  const roomCount = floor === 1 ? 9 : 10;
  for (let attempt = 1; attempt <= 100; attempt += 1) {
    const rng = mulberry32((seed + (floor === 1 ? 0 : floor * 0x51f15e) + attempt * 0x9e3779) | 0);
    const cell = new Int16Array(9 * 8);
    cell.fill(-1);
    const positions: { x: number; y: number }[] = [{ x: 4, y: 4 }];
    cell[key(4, 4)] = 0;
    let guard = 0;
    while (positions.length < roomCount && guard < 900) {
      guard += 1;
      const from = positions[rng.int(0, positions.length - 1)];
      const dir = DIRS[rng.int(0, 3)];
      const nx = from.x + dir[1];
      const ny = from.y + dir[2];
      if (nx < 0 || ny < 0 || nx >= 9 || ny >= 8 || cell[key(nx, ny)] >= 0) continue;
      let neighbors = 0;
      for (const [, dx, dy] of DIRS) if (cell[key(nx + dx, ny + dy)] >= 0) neighbors += 1;
      if (neighbors !== 1) continue;
      cell[key(nx, ny)] = positions.length;
      positions.push({ x: nx, y: ny });
    }
    if (positions.length !== roomCount) continue;

    const rooms: RoomNode[] = [];
    for (let i = 0; i < positions.length; i += 1) {
      rooms.push({
        id: i,
        floor,
        gx: positions[i].x,
        gy: positions[i].y,
        type: 'combat',
        doors: emptyDoors(),
        depth: 0,
        isDeadEnd: false,
        templateId: `combat_${i % 6}`,
        entrySpawn: {
          N: { tx: 11, ty: 2, r: 2 },
          E: { tx: 21, ty: 9, r: 2 },
          S: { tx: 11, ty: 15, r: 2 },
          W: { tx: 2, ty: 9, r: 2 },
        },
        enemyMinDistFromEntry: 3,
        cleared: false,
        rewardTaken: false,
      });
    }
    for (const room of rooms) {
      let count = 0;
      for (const [dir, dx, dy] of DIRS) {
        const other = cell[key(room.gx + dx, room.gy + dy)];
        if (other >= 0) {
          room.doors[dir] = other;
          count += 1;
        }
      }
      room.isDeadEnd = count === 1;
    }

    const queue = [0];
    const seen = new Set<number>([0]);
    while (queue.length > 0) {
      const id = queue.shift() ?? 0;
      const room = rooms[id];
      for (const dir of ['N', 'E', 'S', 'W'] as const) {
        const next = room.doors[dir];
        if (next !== null && !seen.has(next)) {
          seen.add(next);
          rooms[next].depth = room.depth + 1;
          queue.push(next);
        }
      }
    }
    if (seen.size !== roomCount) continue;
    const deadEnds = rooms.filter((room) => room.isDeadEnd && room.id !== 0);
    if (deadEnds.length < 3) continue;
    deadEnds.sort((a, b) => b.depth - a.depth || a.id - b.id);
    const boss = deadEnds[0];
    if (boss.depth < 3) continue;
    boss.type = 'boss';
    deadEnds[1].type = 'treasure';
    deadEnds[2].type = 'altar';
    for (const room of rooms) {
      if (room.id === 0) room.type = 'start';
      room.templateId = `${room.type}_${room.id % 6}`;
      if (room.type === 'start') room.cleared = true;
    }
    return {
      seed,
      floor,
      gridW: 9,
      gridH: 8,
      rooms,
      cell,
      startId: 0,
      bossId: boss.id,
      attempts: attempt,
    };
  }
  throw new Error(`unable to generate valid dungeon for seed ${seed}`);
}

export function oppositeDir(dir: Dir): Dir {
  return OPPOSITE[dir];
}
