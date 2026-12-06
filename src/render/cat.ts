import { PAL } from '../data/palette';
import { PLAYER_MAX_SPEED } from '../data/tuning';
import { drawSprite } from './spriteLoader';

function drawCatPawMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.2, r * 0.3, 0, Math.PI * 2);
  ctx.moveTo(cx - r * 0.3, cy - r * 0.15);
  ctx.arc(cx - r * 0.3, cy - r * 0.15, r * 0.12, 0, Math.PI * 2);
  ctx.moveTo(cx, cy - r * 0.25);
  ctx.arc(cx, cy - r * 0.25, r * 0.12, 0, Math.PI * 2);
  ctx.moveTo(cx + r * 0.3, cy - r * 0.15);
  ctx.arc(cx + r * 0.3, cy - r * 0.15, r * 0.12, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawCat(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  aim: number,
  speed: number,
  demonFaceTicks: number,
  timeMs: number,
  hitFlashTicks = 0,
  pose: 'auto' | 'lift' = 'auto',
): void {
  const speed01 = Math.min(1, speed / PLAYER_MAX_SPEED);
  const step = Math.sin(timeMs / 105) * speed01;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = PAL.INK;
  ctx.globalAlpha = 0.34;
  ctx.beginPath();
  ctx.ellipse(0, 10, 12, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const facingLeft = Math.cos(aim) < -0.2;
  const moving = speed01 > 0.12;
  let sprite: 'hero_idle' | 'hero_run_a' | 'hero_run_b' | 'hero_lift' | 'hero_hurt' | 'hero_hurt_white' = 'hero_idle';
  if (pose === 'lift') sprite = 'hero_lift';
  else if (hitFlashTicks > 0 && Math.floor(hitFlashTicks / 4) % 2 === 0) sprite = 'hero_hurt_white';
  else if (hitFlashTicks > 0) sprite = 'hero_hurt';
  else if (moving) sprite = (Math.floor(timeMs / 130) % 2 === 0) !== facingLeft ? 'hero_run_a' : 'hero_run_b';
  const squash = moving ? 1 + speed01 * 0.07 : 1;
  if (drawSprite(ctx, sprite, 0, 10, { width: 32 * squash, height: 32 / squash })) {
    if (demonFaceTicks > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.34;
      ctx.fillStyle = PAL.CRIMSON;
      ctx.beginPath();
      ctx.ellipse(0, -2, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  ctx.scale(1.35, 1.35);

  ctx.rotate(step * 0.035);
  ctx.fillStyle = PAL.BONE;
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 2;

  // Compact body: head is deliberately about 65% of total silhouette height.
  ctx.beginPath();
  ctx.ellipse(0, 5, 6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-8, -4);
  ctx.lineTo(-12, -15);
  ctx.lineTo(-3, -8);
  ctx.lineTo(3, -8);
  ctx.lineTo(12, -15);
  ctx.lineTo(8, -4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, -2, 9, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = PAL.INK;
  ctx.fillRect(-5, -11, 2, 4);
  ctx.fillRect(3, -11, 2, 4);

  const faceX = Math.cos(aim) * 1.2;
  const faceY = Math.sin(aim) * 1.0;
  const blink = Math.floor(timeMs / 1800) % 5 === 4 && Math.floor(timeMs / 130) % 2 === 0;
  if (demonFaceTicks > 0) {
    ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(-5 + faceX, -4 + faceY, 3, 4);
    ctx.fillRect(3 + faceX, -4 + faceY, 3, 4);
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(-4 + faceX, -4 + faceY, 1, 1);
    ctx.fillRect(4 + faceX, -4 + faceY, 1, 1);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(-6 + faceX, -5 + faceY, 5, 6);
    ctx.fillRect(2 + faceX, -5 + faceY, 5, 6);
    ctx.restore();
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 1;
    drawCatPawMark(ctx, faceX, -8 + faceY, 2.5);
  } else if (blink) {
    ctx.strokeStyle = PAL.INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-5 + faceX, -2 + faceY);
    ctx.lineTo(-2 + faceX, -2 + faceY);
    ctx.moveTo(2 + faceX, -2 + faceY);
    ctx.lineTo(5 + faceX, -2 + faceY);
    ctx.stroke();
  } else {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(-5 + faceX, -4 + faceY, 3, 3);
    ctx.fillRect(3 + faceX, -4 + faceY, 3, 3);
  }

  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-2 + faceX, 2 + faceY);
  ctx.quadraticCurveTo(faceX, 3.5 + faceY, 2 + faceX, 2 + faceY);
  for (const side of [-1, 1]) {
    ctx.moveTo(side * 5 + faceX, 0 + faceY);
    ctx.lineTo(side * 12 + faceX, -2 + faceY);
    ctx.moveTo(side * 5 + faceX, 2 + faceY);
    ctx.lineTo(side * 12 + faceX, 3 + faceY);
  }
  ctx.stroke();
  if (demonFaceTicks <= 0 && !blink) {
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(-4 + faceX, -4 + faceY, 1, 1);
    ctx.fillRect(4 + faceX, -4 + faceY, 1, 1);
  }
  ctx.restore();
}
