import { describe, expect, it } from 'vitest';
import startRoomJson from '../../src/data/rooms/start_01.json';
import { circleHitsSolid, tileGridFromRoom, validateRoomTemplate, type RoomTemplate } from '../../src/sim/collision/tiles';
import { moveCircleAxisSeparated } from '../../src/sim/player/move';
import { mulberry32 } from '../../src/sim/rng/mulberry32';

const room = startRoomJson as unknown as RoomTemplate;
const grid = tileGridFromRoom(room);

describe('tile collision', () => {
  it('validates room dimensions and characters', () => {
    expect(() => validateRoomTemplate(room)).not.toThrow();
    expect(() => validateRoomTemplate({ ...room, tiles: room.tiles.slice(1) })).toThrow(/tile rows/);
    const badTiles = Array.from(room.tiles);
    badTiles[1] = `#X${badTiles[1].slice(2)}`;
    expect(() => validateRoomTemplate({ ...room, tiles: badTiles })).toThrow(/invalid tile char/);
  });

  it('never penetrates walls in 1000 diagonal 4px/tick collision runs', () => {
    const rng = mulberry32(912834);
    let contacts = 0;
    for (let iter = 0; iter < 1000; iter += 1) {
      const body = { x: 40 + rng.next() * 304, y: 40 + rng.next() * 208 };
      const angle = rng.next() * Math.PI * 2;
      const vx = Math.cos(angle) * 4;
      const vy = Math.sin(angle) * 4;
      let contacted = false;
      for (let tick = 0; tick < 160; tick += 1) {
        const expectedX = body.x + vx;
        const expectedY = body.y + vy;
        moveCircleAxisSeparated(grid, body, vx, vy, 6);
        expect(circleHitsSolid(grid, body.x, body.y, 6)).toBe(false);
        if (Math.abs(body.x - expectedX) > 1e-9 || Math.abs(body.y - expectedY) > 1e-9) contacted = true;
      }
      if (contacted) contacts += 1;
    }
    expect(contacts).toBe(1000);
  });

  it('slides along a wall instead of sticking', () => {
    const body = { x: 360, y: 136 };
    moveCircleAxisSeparated(grid, body, 2, -1.5, 6);
    expect(body.x).toBeCloseTo(362, 8);
    expect(body.y).toBeCloseTo(134.5, 8);
    moveCircleAxisSeparated(grid, body, 2, -1.5, 6);
    expect(body.x).toBeCloseTo(362, 8);
    expect(body.y).toBeCloseTo(133, 8);
  });
});
