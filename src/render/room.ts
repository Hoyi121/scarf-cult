import { PAL } from '../data/palette';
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
