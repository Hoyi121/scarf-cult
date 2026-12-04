import { PAL } from '../data/palette';
import type { EnemyPool } from '../sim/enemies/types';
import { ARENA_H, ARENA_W, TILE } from '../data/tuning';
import { isSolidTileCode, type TileGrid } from '../sim/collision/tiles';

export function drawRoom(ctx: CanvasRenderingContext2D, grid: TileGrid): void {
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  for (let ty = 0; ty < grid.height; ty += 1) {
    for (let tx = 0; tx < grid.width; tx += 1) {
      const code = grid.cells[ty * grid.width + tx];
      if (!isSolidTileCode(code)) continue;
      const x = tx * TILE;
      const y = ty * TILE;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(x + 1, y + 1, TILE - 2, 1);
    }
  }
}

export function drawEnemies(ctx: CanvasRenderingContext2D, enemies: EnemyPool, timeMs: number): void {
  let index = enemies.liveHead;
  while (index >= 0) {
    const e = enemies.items[index];
    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y));
    const flash = e.flashTicks > 0;
    if (e.kind === 'candle') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 7, 7, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(-3, -3, 6, 10);
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-3, 5, 6, 2);
      const flicker = Math.sin(timeMs / 90 + e.poolIndex) > 0 ? 1 : 0;
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-1, -8 - flicker, 2, 5);
      ctx.fillRect(-2, -5 - flicker, 4, 2);
    } else if (e.kind === 'eye_turret') {
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.BONE;
      ctx.fillRect(-1, -1, 2, 2);
    } else {
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-6, -4, 12, 8);
      ctx.fillRect(3, -7, 4, 4);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(5, -6, 1, 1);
    }
    if (e.burnTicks > 0) {
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-3, -10, 2, 4);
      ctx.fillRect(2, -9, 2, 3);
    }
    ctx.restore();
    if (e.flashTicks > 0) e.flashTicks -= 1;
    index = e.nextLive;
  }
}
