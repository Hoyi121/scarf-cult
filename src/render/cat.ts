import { PAL } from '../data/palette';
import { PLAYER_MAX_SPEED } from '../data/tuning';

function drawPentagram(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i <= 5; i += 1) {
    const point = (i * 2) % 5;
    const angle = Math.PI / 2 + (point / 5) * Math.PI * 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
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
): void {
  const speed01 = Math.min(1, speed / PLAYER_MAX_SPEED);
  const step = Math.sin(timeMs / 105) * speed01;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.fillStyle = PAL.INK;
  ctx.globalAlpha = 0.5;
  ctx.beginPath();
  ctx.ellipse(0, 8, 10, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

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
  ctx.lineTo(-6, -14);
  ctx.lineTo(-2, -7);
  ctx.lineTo(2, -7);
  ctx.lineTo(6, -14);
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
    drawPentagram(ctx, faceX, -8 + faceY, 2.5);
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
  ctx.stroke();
  ctx.restore();
}
