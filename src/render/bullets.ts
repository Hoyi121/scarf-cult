import { PAL } from '../data/palette';
import type { BulletPool } from '../sim/bullets/types';

type BulletSprites = readonly [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];

let cachedSprites: BulletSprites | null = null;

function rgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function putPixel(data: Uint8ClampedArray, x: number, y: number, color: readonly [number, number, number]): void {
  const index = (y * 7 + x) * 4;
  data[index] = color[0];
  data[index + 1] = color[1];
  data[index + 2] = color[2];
  data[index + 3] = 255;
}

function makeCircleSprite(fillHex: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 7;
  canvas.height = 7;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const image = ctx.createImageData(7, 7);
  const ink = rgb(PAL.INK);
  const fill = rgb(fillHex);
  for (let y = 0; y < 7; y += 1) {
    for (let x = 0; x < 7; x += 1) {
      const dx = x - 3;
      const dy = y - 3;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= 9) putPixel(image.data, x, y, ink);
      if (dist2 <= 4) putPixel(image.data, x, y, fill);
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function makeDiamondSprite(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 7;
  canvas.height = 7;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const image = ctx.createImageData(7, 7);
  const ink = rgb(PAL.INK);
  const gold = rgb(PAL.GOLD);
  for (let y = 0; y < 7; y += 1) {
    for (let x = 0; x < 7; x += 1) {
      const dist = Math.abs(x - 3) + Math.abs(y - 3);
      if (dist === 4) putPixel(image.data, x, y, ink);
      else if (dist === 3) putPixel(image.data, x, y, gold);
    }
  }
  putPixel(image.data, 3, 3, ink);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

function sprites(): BulletSprites {
  if (cachedSprites === null) {
    cachedSprites = [makeCircleSprite(PAL.BONE), makeCircleSprite(PAL.GOLD), makeDiamondSprite(), makeCircleSprite(PAL.CRIMSON)];
  }
  return cachedSprites;
}

export function drawBullets(
  ctx: CanvasRenderingContext2D,
  pool: BulletPool,
  prevX: Float64Array,
  prevY: Float64Array,
  alpha: number,
  currentTick: number,
): void {
  const spriteSet = sprites();
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    if (!b.alive) continue;
    const justSpawned = b.spawnedAt >= currentTick - 1;
    const x = justSpawned ? b.x : prevX[i] + (b.x - prevX[i]) * alpha;
    const y = justSpawned ? b.y : prevY[i] + (b.y - prevY[i]) * alpha;
    const sprite = b.owner === 'enemy' ? spriteSet[3] : spriteSet[Math.min(2, b.generation)];
    const size = Math.max(7, Math.round(b.radius * 2 + 1));
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = PAL.INK;
    ctx.beginPath();
    ctx.ellipse(Math.round(x), Math.round(y) + 1, size * 0.42, 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(sprite, Math.round(x - size / 2), Math.round(y - b.z - size / 2), size, size);
    ctx.restore();
  }
}
