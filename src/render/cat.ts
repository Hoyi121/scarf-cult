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
  const wobble = Math.sin(timeMs / 115) * speed01;
  const tilt = wobble * (Math.PI / 30);
  const scaleX = 1 + speed01 * 0.08 * Math.sin(timeMs / 90);
  const scaleY = 1 - speed01 * 0.06 * Math.sin(timeMs / 90);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(scaleX, scaleY);

  ctx.fillStyle = PAL.BONE;
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-5, -4);
  ctx.lineTo(-3, -10);
  ctx.lineTo(0, -5);
  ctx.lineTo(3, -10);
  ctx.lineTo(5, -4);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fill();

  const faceX = Math.cos(aim) * 1.2;
  const faceY = Math.sin(aim) * 1.2;
  if (demonFaceTicks > 0) {
    ctx.fillStyle = PAL.CRIMSON;
    ctx.beginPath();
    ctx.arc(-2.2 + faceX, -1.4 + faceY, 1.2, 0, Math.PI * 2);
    ctx.arc(2.2 + faceX, -1.4 + faceY, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 0.8;
    drawPentagram(ctx, faceX, -3.5 + faceY, 1.2);
  } else {
    ctx.fillStyle = PAL.INK;
    ctx.beginPath();
    ctx.arc(-2.2 + faceX, -1.5 + faceY, 0.9, 0, Math.PI * 2);
    ctx.arc(2.2 + faceX, -1.5 + faceY, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.INK;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-1.2 + faceX, 2.2 + faceY);
    ctx.quadraticCurveTo(faceX, 3 + faceY, 1.2 + faceX, 2.2 + faceY);
    ctx.stroke();
  }

  ctx.restore();
}
