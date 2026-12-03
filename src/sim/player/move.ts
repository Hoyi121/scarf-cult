import { MAX_SUBSTEP_PX, PLAYER_RADIUS, TILE } from '../../data/tuning';
import { circleHitsSolid, type TileGrid } from '../collision/tiles';
import type { InputFrame } from '../core/types';
import type { BaseStats, PlayerState } from './types';

function correctAxis(grid: TileGrid, p: { x: number; y: number }, radius: number, axis: 'x' | 'y', delta: number): void {
  if (delta === 0) return;
  if (!circleHitsSolid(grid, p.x, p.y, radius)) return;

  if (axis === 'x') {
    if (delta > 0) {
      const tx = Math.floor((p.x + radius) / TILE);
      p.x = tx * TILE - radius;
    } else {
      const tx = Math.floor((p.x - radius) / TILE);
      p.x = (tx + 1) * TILE + radius;
    }
  } else if (delta > 0) {
    const ty = Math.floor((p.y + radius) / TILE);
    p.y = ty * TILE - radius;
  } else {
    const ty = Math.floor((p.y - radius) / TILE);
    p.y = (ty + 1) * TILE + radius;
  }
}

export function moveCircleAxisSeparated(
  grid: TileGrid,
  body: { x: number; y: number },
  vx: number,
  vy: number,
  radius: number,
): void {
  const distance = Math.sqrt(vx * vx + vy * vy);
  const steps = Math.max(1, Math.ceil(distance / MAX_SUBSTEP_PX));
  const dx = vx / steps;
  const dy = vy / steps;

  for (let i = 0; i < steps; i += 1) {
    body.x += dx;
    correctAxis(grid, body, radius, 'x', dx);
    body.y += dy;
    correctAxis(grid, body, radius, 'y', dy);
  }
}

export function movePlayer(player: PlayerState, grid: TileGrid, input: InputFrame, stats: Readonly<BaseStats>): void {
  let ix = input.moveX / 127;
  let iy = input.moveY / 127;
  const inputLength = Math.sqrt(ix * ix + iy * iy);
  if (inputLength > 1) {
    ix /= inputLength;
    iy /= inputLength;
  }

  if (inputLength > 0) {
    player.vx += ix * stats.accel;
    player.vy += iy * stats.accel;
    const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
    if (speed > stats.maxSpeed) {
      const scale = stats.maxSpeed / speed;
      player.vx *= scale;
      player.vy *= scale;
    }
  } else {
    const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
    if (speed <= stats.decel) {
      player.vx = 0;
      player.vy = 0;
    } else if (speed > 0) {
      const scale = (speed - stats.decel) / speed;
      player.vx *= scale;
      player.vy *= scale;
    }
  }

  moveCircleAxisSeparated(grid, player, player.vx, player.vy, PLAYER_RADIUS);
}
