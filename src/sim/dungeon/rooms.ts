import { TILE } from '../../data/tuning';
import type { TileGrid } from '../collision/tiles';
import type { RoomNode, Dir } from './types';

const WALL = 35;
const FLOOR = 46;
const PILLAR = 80;
const DOOR = 68;
const ALTAR = 65;
const CHEST = 67;

function idx(tx: number, ty: number): number {
  return ty * 24 + tx;
}

function doorTiles(dir: Dir): readonly [number, number][] {
  if (dir === 'N') return [[11, 0], [12, 0]];
  if (dir === 'S') return [[11, 17], [12, 17]];
  if (dir === 'W') return [[0, 8], [0, 9]];
  return [[23, 8], [23, 9]];
}

export function buildRoomGrid(room: RoomNode, out: TileGrid): void {
  out.cells.fill(FLOOR);
  for (let y = 0; y < 18; y += 1) {
    for (let x = 0; x < 24; x += 1) {
      if (x === 0 || y === 0 || x === 23 || y === 17) out.cells[idx(x, y)] = WALL;
    }
  }
  for (const dir of ['N', 'E', 'S', 'W'] as const) {
    for (const [x, y] of doorTiles(dir)) out.cells[idx(x, y)] = room.doors[dir] === null ? WALL : DOOR;
  }

  if (room.type === 'combat') {
    const pattern = room.id % 6;
    const pillars: [number, number][] = [];
    if (pattern === 0) pillars.push([7, 5], [16, 5], [7, 12], [16, 12]);
    if (pattern === 1) pillars.push([11, 6], [12, 6], [11, 11], [12, 11]);
    if (pattern === 2) pillars.push([6, 8], [17, 9]);
    if (pattern === 3) pillars.push([8, 4], [15, 4], [8, 13], [15, 13]);
    if (pattern === 4) pillars.push([10, 8], [13, 9]);
    if (pattern === 5) pillars.push([6, 5], [17, 5], [11, 9], [12, 9], [6, 13], [17, 13]);
    if (room.floor === 2) {
      pillars.push([4, 4], [19, 4], [4, 14], [19, 14]);
      if (pattern % 2 === 0) pillars.push([5, 9], [18, 8]);
      else pillars.push([9, 7], [14, 10]);
    }
    for (const [x, y] of pillars) out.cells[idx(x, y)] = PILLAR;
  } else if (room.type === 'treasure') {
    out.cells[idx(12, 9)] = CHEST;
  } else if (room.type === 'altar') {
    out.cells[idx(12, 9)] = ALTAR;
  }
}

export function setDoorsOpen(room: RoomNode, grid: TileGrid, open: boolean): void {
  for (const dir of ['N', 'E', 'S', 'W'] as const) {
    if (room.doors[dir] === null) continue;
    for (const [x, y] of doorTiles(dir)) grid.cells[idx(x, y)] = open ? FLOOR : DOOR;
  }
}

export function tileDoorDirection(x: number, y: number): Dir | null {
  if (y < TILE * 1.6 && x > 10 * TILE && x < 14 * TILE) return 'N';
  if (y > 16.4 * TILE && x > 10 * TILE && x < 14 * TILE) return 'S';
  if (x < TILE * 1.6 && y > 7 * TILE && y < 11 * TILE) return 'W';
  if (x > 22.4 * TILE && y > 7 * TILE && y < 11 * TILE) return 'E';
  return null;
}

export function entryPosition(dir: Dir): { x: number; y: number } {
  if (dir === 'N') return { x: 12 * TILE, y: 2.5 * TILE };
  if (dir === 'S') return { x: 12 * TILE, y: 15.5 * TILE };
  if (dir === 'W') return { x: 2.5 * TILE, y: 9 * TILE };
  return { x: 21.5 * TILE, y: 9 * TILE };
}
