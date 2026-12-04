import { TILE } from '../../data/tuning';

export interface TileGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
}

export interface RoomTemplate {
  readonly v: number;
  readonly id: string;
  readonly types: readonly string[];
  readonly size: { readonly w: number; readonly h: number };
  readonly tiles: readonly string[];
  readonly doorSlots: Readonly<Record<string, readonly number[]>>;
  readonly entrySpawn: Readonly<Record<string, unknown>>;
  readonly waves: readonly unknown[];
}

const CHAR_WALL = 35;
const CHAR_FLOOR = 46;
const CHAR_PILLAR = 80;
const CHAR_DOOR = 68;
const CHAR_ALTAR = 65;
const CHAR_CHEST = 67;

export function validateRoomTemplate(room: RoomTemplate): void {
  if (room.v !== 1) throw new Error(`room ${room.id}: unsupported version`);
  if (room.size.w !== 24 || room.size.h !== 18) throw new Error(`room ${room.id}: size must be 24x18`);
  if (room.tiles.length !== room.size.h) throw new Error(`room ${room.id}: expected ${room.size.h} tile rows`);
  for (let y = 0; y < room.tiles.length; y += 1) {
    const row = room.tiles[y];
    if (row.length !== room.size.w) throw new Error(`room ${room.id}: row ${y} must be ${room.size.w} chars`);
    for (let x = 0; x < row.length; x += 1) {
      const c = row.charCodeAt(x);
      if (c !== CHAR_WALL && c !== CHAR_FLOOR && c !== CHAR_PILLAR && c !== CHAR_DOOR && c !== CHAR_ALTAR && c !== CHAR_CHEST) {
        throw new Error(`room ${room.id}: invalid tile char at ${x},${y}`);
      }
    }
  }
}

export function tileGridFromRoom(room: RoomTemplate): TileGrid {
  validateRoomTemplate(room);
  const cells = new Uint8Array(room.size.w * room.size.h);
  for (let y = 0; y < room.size.h; y += 1) {
    for (let x = 0; x < room.size.w; x += 1) {
      cells[y * room.size.w + x] = room.tiles[y].charCodeAt(x);
    }
  }
  return { width: room.size.w, height: room.size.h, cells };
}

export function tileAt(grid: TileGrid, tx: number, ty: number): number {
  if (tx < 0 || ty < 0 || tx >= grid.width || ty >= grid.height) return CHAR_WALL;
  return grid.cells[ty * grid.width + tx];
}

export function isSolidTileCode(code: number): boolean {
  return code === CHAR_WALL || code === CHAR_PILLAR || code === CHAR_DOOR;
}

export function isSolidTile(grid: TileGrid, tx: number, ty: number): boolean {
  return isSolidTileCode(tileAt(grid, tx, ty));
}

export function circleHitsSolid(grid: TileGrid, x: number, y: number, radius: number): boolean {
  const minTx = Math.floor((x - radius) / TILE);
  const maxTx = Math.floor((x + radius) / TILE);
  const minTy = Math.floor((y - radius) / TILE);
  const maxTy = Math.floor((y + radius) / TILE);
  const r2 = radius * radius;

  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!isSolidTile(grid, tx, ty)) continue;
      const left = tx * TILE;
      const right = left + TILE;
      const top = ty * TILE;
      const bottom = top + TILE;
      const closestX = x < left ? left : x > right ? right : x;
      const closestY = y < top ? top : y > bottom ? bottom : y;
      const dx = x - closestX;
      const dy = y - closestY;
      if (dx * dx + dy * dy < r2) return true;
    }
  }
  return false;
}
