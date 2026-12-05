import { PAL } from '../data/palette';
import type { EnemyPool } from '../sim/enemies/types';
import type { SigilState } from '../sim/sigils';
import { ARENA_H, ARENA_W, TILE } from '../data/tuning';
import { isSolidTileCode, type TileGrid } from '../sim/collision/tiles';

export function drawRoom(ctx: CanvasRenderingContext2D, grid: TileGrid): void {
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);

  ctx.globalAlpha = 0.13;
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1;
  for (let x = TILE; x < ARENA_W; x += TILE) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, TILE);
    ctx.lineTo(x + 0.5, ARENA_H - TILE);
    ctx.stroke();
  }
  for (let y = TILE; y < ARENA_H; y += TILE) {
    ctx.beginPath();
    ctx.moveTo(TILE, y + 0.5);
    ctx.lineTo(ARENA_W - TILE, y + 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = PAL.INK;
  ctx.beginPath();
  ctx.arc(ARENA_W / 2, ARENA_H / 2, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ARENA_W / 2, ARENA_H / 2 + 8, 12, 0, Math.PI * 2);
  for (const dx of [-15, 0, 15]) {
    ctx.moveTo(ARENA_W / 2 + dx + 5, ARENA_H / 2 - 10);
    ctx.arc(ARENA_W / 2 + dx, ARENA_H / 2 - 10, 5, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  for (let ty = 0; ty < grid.height; ty += 1) {
    for (let tx = 0; tx < grid.width; tx += 1) {
      const code = grid.cells[ty * grid.width + tx];
      if (!isSolidTileCode(code)) continue;
      const x = tx * TILE;
      const y = ty * TILE;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(x + 1, y + 1, TILE - 2, 5);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = PAL.BONE;
      ctx.beginPath();
      ctx.moveTo(x, y + 8.5);
      ctx.lineTo(x + TILE, y + 8.5);
      ctx.moveTo(x + ((tx + ty) % 2 === 0 ? 5 : 11) + 0.5, y + 1);
      ctx.lineTo(x + ((tx + ty) % 2 === 0 ? 5 : 11) + 0.5, y + 8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if ((tx * 17 + ty * 31) % 13 === 0) {
        ctx.strokeStyle = PAL.DUSK;
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 10);
        ctx.lineTo(x + 8, y + 13);
        ctx.lineTo(x + 11, y + 11);
        ctx.stroke();
      }
    }
  }

  for (const [x, y] of [[0, 0], [ARENA_W - TILE, 0], [0, ARENA_H - TILE], [ARENA_W - TILE, ARENA_H - TILE]] as const) {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(x - 1, y - 1, TILE + 2, TILE + 2);
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = PAL.GOLD;
    ctx.fillRect(x + 5, y + 5, TILE - 10, 2);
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
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-2, -9 - flicker, 4, 7);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(-1, -5 - flicker, 2, 3);
      ctx.restore();
    } else if (e.kind === 'eye_turret') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 8, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-8, -8, 16, 16);
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-7, -7, 3, 2);
      ctx.fillRect(4, -7, 3, 2);
      ctx.fillRect(-7, 5, 3, 2);
      ctx.fillRect(4, 5, 3, 2);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.BONE;
      ctx.fillRect(-1, -1, 2, 2);
    } else {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 6, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-7, -5, 14, 10);
      ctx.fillRect(2, -9, 7, 7);
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-6, -4, 12, 8);
      ctx.fillRect(3, -8, 5, 5);
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(3, -10, 2, 3);
      ctx.fillRect(7, -10, 2, 3);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(6, -6, 2, 2);
      ctx.fillRect(-10, -1, 4, 2);
    }
    if (e.burnTicks > 0) {
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-3, -10, 2, 4);
      ctx.fillRect(2, -9, 2, 3);
    }
    if (e.slowTicks > 0) {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = PAL.BONE;
      ctx.beginPath();
      ctx.ellipse(0, 6, 8, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    index = e.nextLive;
  }
}

export function drawSigils(ctx: CanvasRenderingContext2D, sigils: readonly SigilState[], timeMs: number): void {
  for (const sigil of sigils) {
    const pulse = Math.sin(timeMs / 130) > 0 ? 1 : 0;
    ctx.save();
    ctx.translate(sigil.x, sigil.y);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius * 0.42 + pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PAL.CRIMSON;
    ctx.beginPath();
    ctx.arc(0, 2, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const dx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.arc(dx, -3 - Math.abs(dx) * 0.2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = PAL.GOLD;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}
