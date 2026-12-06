import { PAL } from '../data/palette';

const MAX_TEXT_SPRITES = 192;
const sprites = new Map<string, HTMLCanvasElement>();
let measureCanvas: HTMLCanvasElement | null = null;
let measureCtx: CanvasRenderingContext2D | null = null;

function spriteFor(text: string, font: string, paint: string): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const key = `${font}\n${paint}\n${text}`;
  const cached = sprites.get(key);
  if (cached !== undefined) return cached;
  if (measureCanvas === null) {
    measureCanvas = document.createElement('canvas');
    measureCtx = measureCanvas.getContext('2d');
  }
  if (measureCtx === null) return null;
  measureCtx.font = font;
  const metrics = measureCtx.measureText(text);
  const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(font);
  const fontSize = sizeMatch === null ? 10 : Number(sizeMatch[1]);
  const ascent = metrics.actualBoundingBoxAscent || fontSize * 0.82;
  const descent = metrics.actualBoundingBoxDescent || fontSize * 0.24;
  const width = Math.max(1, Math.ceil(metrics.width) + 4);
  const height = Math.max(1, Math.ceil(ascent + descent) + 4);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  ctx.font = font;
  if (paint === PAL.INK) ctx.fillStyle = PAL.INK;
  else if (paint === PAL.CRIMSON) ctx.fillStyle = PAL.CRIMSON;
  else if (paint === PAL.GOLD) ctx.fillStyle = PAL.GOLD;
  else if (paint === PAL.DUSK) ctx.fillStyle = PAL.DUSK;
  else ctx.fillStyle = PAL.BONE;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, 2, ascent + 2);
  if (sprites.size >= MAX_TEXT_SPRITES) {
    const oldest = sprites.keys().next();
    if (!oldest.done) sprites.delete(oldest.value);
  }
  sprites.set(key, canvas);
  return canvas;
}

export function fillTextCached(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  const rawPaintValue = ctx.fillStyle;
  const rawPaint = typeof rawPaintValue === 'string' ? rawPaintValue : PAL.BONE;
  const normalizedPaint = rawPaint.toUpperCase();
  const paint = normalizedPaint === PAL.INK || normalizedPaint === PAL.CRIMSON || normalizedPaint === PAL.GOLD || normalizedPaint === PAL.DUSK ? normalizedPaint : PAL.BONE;
  const sprite = spriteFor(text, ctx.font, paint);
  if (sprite === null) {
    ctx.fillText(text, x, y);
    return;
  }
  let dx = x;
  if (ctx.textAlign === 'center') dx = x - sprite.width / 2;
  else if (ctx.textAlign === 'right' || ctx.textAlign === 'end') dx = x - sprite.width;
  let dy = y;
  if (ctx.textBaseline === 'middle') dy = y - sprite.height / 2;
  else if (ctx.textBaseline === 'bottom' || ctx.textBaseline === 'ideographic') dy = y - sprite.height;
  else if (ctx.textBaseline === 'alphabetic') {
    const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
    const fontSize = sizeMatch === null ? 10 : Number(sizeMatch[1]);
    dy = y - fontSize * 0.82 - 2;
  }
  ctx.drawImage(sprite, Math.round(dx), Math.round(dy));
}
