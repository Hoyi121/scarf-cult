import { PAL } from '../data/palette';
import type { BulletPool } from '../sim/bullets/types';

export function drawBullets(
  ctx: CanvasRenderingContext2D,
  pool: BulletPool,
  prevX: Float64Array,
  prevY: Float64Array,
  alpha: number,
  currentTick: number,
): void {
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    if (!b.alive) continue;
    const justSpawned = b.spawnedAt >= currentTick - 1;
    const x = justSpawned ? b.x : prevX[i] + (b.x - prevX[i]) * alpha;
    const y = justSpawned ? b.y : prevY[i] + (b.y - prevY[i]) * alpha;

    ctx.lineWidth = 1;
    ctx.strokeStyle = PAL.INK;
    if (b.generation === 2) {
      ctx.beginPath();
      ctx.moveTo(x, y - b.radius - 1);
      ctx.lineTo(x + b.radius + 1, y);
      ctx.lineTo(x, y + b.radius + 1);
      ctx.lineTo(x - b.radius - 1, y);
      ctx.closePath();
      ctx.strokeStyle = PAL.GOLD;
      ctx.stroke();
      ctx.strokeStyle = PAL.INK;
      ctx.strokeRect(x - 0.5, y - 0.5, 1, 1);
    } else {
      if (b.generation === 0) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();
    }
  }
}
