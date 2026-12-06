import { PAL } from '../data/palette';
import type { BulletPool } from '../sim/bullets/types';

type BulletSpriteCanvas = HTMLCanvasElement;
type BulletSprites = readonly [BulletSpriteCanvas, BulletSpriteCanvas, BulletSpriteCanvas, BulletSpriteCanvas];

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


function createSpriteCanvas(width: number, height: number): BulletSpriteCanvas | null {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  const ttApi = (globalThis as unknown as { tt?: { createCanvas?: () => BulletSpriteCanvas } }).tt;
  if (ttApi?.createCanvas !== undefined) {
    const canvas = ttApi.createCanvas();
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  const wxApi = (globalThis as unknown as { wx?: { createCanvas?: () => BulletSpriteCanvas } }).wx;
  if (wxApi?.createCanvas !== undefined) {
    const canvas = wxApi.createCanvas();
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function makeCircleSprite(fillHex: string): BulletSpriteCanvas | null {
  const canvas = createSpriteCanvas(7, 7);
  if (canvas === null) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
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

function makeDiamondSprite(): BulletSpriteCanvas | null {
  const canvas = createSpriteCanvas(7, 7);
  if (canvas === null) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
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

function sprites(): BulletSprites | null {
  if (cachedSprites === null) {
    const bone = makeCircleSprite(PAL.BONE);
    const gold = makeCircleSprite(PAL.GOLD);
    const diamond = makeDiamondSprite();
    const crimson = makeCircleSprite(PAL.CRIMSON);
    if (bone === null || gold === null || diamond === null || crimson === null) return null;
    cachedSprites = [bone, gold, diamond, crimson];
  }
  return cachedSprites;
}

function drawProceduralBullet(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, owner: string, generation: number): void {
  ctx.fillStyle = PAL.INK;
  ctx.beginPath();
  ctx.arc(x, y, size / 2, 0, Math.PI * 2);
  ctx.fill();
  if (owner === 'enemy') ctx.fillStyle = PAL.CRIMSON;
  else if (generation >= 2) ctx.fillStyle = PAL.GOLD;
  else ctx.fillStyle = PAL.BONE;
  if (generation === 2 && owner !== 'enemy') {
    ctx.beginPath();
    ctx.moveTo(x, y - size / 2 + 1);
    ctx.lineTo(x + size / 2 - 1, y);
    ctx.lineTo(x, y + size / 2 - 1);
    ctx.lineTo(x - size / 2 + 1, y);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, size / 2 - 1.5), 0, Math.PI * 2);
    ctx.fill();
  }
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
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = PAL.INK;
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    if (!b.alive) continue;
    const justSpawned = b.spawnedAt >= currentTick - 1;
    const x = justSpawned ? b.x : prevX[i] + (b.x - prevX[i]) * alpha;
    const y = justSpawned ? b.y : prevY[i] + (b.y - prevY[i]) * alpha;
    const size = Math.max(7, Math.round(b.radius * 2 + 1));
    ctx.beginPath();
    ctx.ellipse(Math.round(x), Math.round(y) + 1, size * 0.42, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    if (!b.alive) continue;
    const justSpawned = b.spawnedAt >= currentTick - 1;
    const x = justSpawned ? b.x : prevX[i] + (b.x - prevX[i]) * alpha;
    const y = justSpawned ? b.y : prevY[i] + (b.y - prevY[i]) * alpha;
    const sprite = spriteSet === null ? null : b.owner === 'enemy' ? spriteSet[3] : spriteSet[Math.min(2, b.generation)];
    const size = Math.max(7, Math.round(b.radius * 2 + 1));
    if (sprite === null) drawProceduralBullet(ctx, Math.round(x), Math.round(y - b.z), size, b.owner, b.generation);
    else ctx.drawImage(sprite, Math.round(x - size / 2), Math.round(y - b.z - size / 2), size, size);
  }
  ctx.restore();
}
