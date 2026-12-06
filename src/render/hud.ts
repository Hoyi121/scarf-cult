import { PAL } from '../data/palette';
import { ARENA_W, HP_PER_HEART, MAX_SLOTS } from '../data/tuning';
import type { PlayerState } from '../sim/player/types';

function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, fill: 'full' | 'half' | 'empty'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-8, -1, -5, -7, 0, -3);
  ctx.bezierCurveTo(5, -7, 8, -1, 0, 5);
  ctx.closePath();
  if (fill === 'empty') ctx.fillStyle = PAL.DUSK;
  else ctx.fillStyle = PAL.CRIMSON;
  ctx.fill();
  ctx.stroke();
  if (fill === 'half') {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(0, -6, 8, 11);
    ctx.strokeStyle = PAL.INK;
    ctx.strokeRect(0, -6, 8, 11);
  }
  ctx.restore();
}

export function drawHud(ctx: CanvasRenderingContext2D, player: PlayerState): void {
  const hearts = Math.ceil(player.maxHp / HP_PER_HEART);
  for (let i = 0; i < hearts; i += 1) {
    const hpInHeart = player.hp - i * HP_PER_HEART;
    drawHeart(ctx, 15 + i * 17, 14, hpInHeart >= 2 ? 'full' : hpInHeart === 1 ? 'half' : 'empty');
  }

  const slotSize = 20;
  const gap = 5;
  const total = MAX_SLOTS * slotSize + (MAX_SLOTS - 1) * gap;
  const startX = (ARENA_W - total) / 2;
  const y = 244;
  for (let i = 0; i < MAX_SLOTS; i += 1) {
    const x = startX + i * (slotSize + gap);
    const open = i < player.openSlots;
    if (open) {
      ctx.fillStyle = PAL.DUSK;
      ctx.strokeStyle = PAL.BONE;
    } else {
      ctx.fillStyle = PAL.INK;
      ctx.strokeStyle = PAL.GOLD;
    }
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, slotSize, slotSize);
    ctx.strokeRect(x + 0.5, y + 0.5, slotSize - 1, slotSize - 1);
    if (!open) {
      ctx.strokeStyle = PAL.GOLD;
      ctx.beginPath();
      ctx.arc(x + 10, y + 9, 4, Math.PI, 0);
      ctx.stroke();
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(x + 6, y + 9, 8, 7);
    }
  }
}
