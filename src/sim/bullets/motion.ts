import { MAX_SUBSTEP_PX } from '../../data/tuning';
import { circleHitsSolid, type TileGrid } from '../collision/tiles';
import type { BulletEntity } from './types';

export function moveBulletWithWalls(b: BulletEntity, grid: TileGrid): void {
  if (!b.alive || b.ending !== null) return;
  const distance = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  const steps = Math.max(1, Math.ceil(distance / MAX_SUBSTEP_PX));
  const stepX = b.vx / steps;
  const stepY = b.vy / steps;

  for (let i = 0; i < steps; i += 1) {
    const oldX = b.x;
    const oldY = b.y;
    b.x += stepX;
    b.y += stepY;
    if (circleHitsSolid(grid, b.x, b.y, b.radius)) {
      const hitXOnly = circleHitsSolid(grid, b.x, oldY, b.radius);
      const hitYOnly = circleHitsSolid(grid, oldX, b.y, b.radius);
      b.wallNormalX = 0;
      b.wallNormalY = 0;
      if (hitXOnly) b.wallNormalX = -Math.sign(stepX);
      if (hitYOnly) b.wallNormalY = -Math.sign(stepY);
      if (b.wallNormalX === 0 && b.wallNormalY === 0) {
        if (Math.abs(stepX) >= Math.abs(stepY)) b.wallNormalX = -Math.sign(stepX);
        else b.wallNormalY = -Math.sign(stepY);
      }
      b.x = oldX;
      b.y = oldY;
      b.ending = 'wall';
      return;
    }
  }
}
