import { PAL } from '../data/palette';

export interface StickVisual {
  active: boolean;
  originX: number;
  originY: number;
  x: number;
  y: number;
}

export interface StickVisualState {
  readonly left: StickVisual;
  readonly right: StickVisual;
}

export function createStickVisualState(): StickVisualState {
  return {
    left: { active: false, originX: 0, originY: 0, x: 0, y: 0 },
    right: { active: false, originX: 0, originY: 0, x: 0, y: 0 },
  };
}

function drawOne(ctx: CanvasRenderingContext2D, stick: StickVisual, toWorldX: (x: number) => number, toWorldY: (y: number) => number): void {
  if (!stick.active) return;
  const ox = toWorldX(stick.originX);
  const oy = toWorldY(stick.originY);
  const x = toWorldX(stick.x);
  const y = toWorldY(stick.y);
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = PAL.BONE;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(ox, oy, 18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = PAL.BONE;
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawSticks(
  ctx: CanvasRenderingContext2D,
  state: StickVisualState,
  toWorldX: (x: number) => number,
  toWorldY: (y: number) => number,
): void {
  drawOne(ctx, state.left, toWorldX, toWorldY);
  drawOne(ctx, state.right, toWorldX, toWorldY);
}
