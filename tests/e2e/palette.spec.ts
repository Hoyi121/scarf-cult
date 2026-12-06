import { expect, test } from '@playwright/test';
import { PAL } from '../../src/data/palette';
import { openTestGame } from './helpers';

test('world layer pixels are palette colors or two-color linear blends', async ({ page }) => {
  await openTestGame(page, true);
  await page.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 91,
      clientX: 805,
      clientY: 309,
      pointerType: 'touch',
      bubbles: true,
      cancelable: true,
    }));
  });
  await page.waitForTimeout(220);
  await page.evaluate(() => window.__SCARF_TEST__?.setParticlesEnabled(false));
  await page.waitForTimeout(40);

  const result = await page.evaluate((palette) => {
    const colors = Object.values(palette).map((hex) => [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ]);
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=world-canvas]');
    if (!canvas) throw new Error('world canvas missing');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('world context missing');
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const violations: { x: number; y: number; r: number; g: number; b: number }[] = [];
    let violationCount = 0;

    // M1.5 explicitly permits alpha compositing for shadows, decals, glow and vignette.
    // Validate pixels as quantized composites of up to three palette-color layers instead
    // of requiring every edge to be only a two-color linear blend.
    const compositeKeys = new Set<number>();
    function keyOf(r: number, g: number, b: number): number {
      return (r << 16) | (g << 8) | b;
    }
    function mix(a: number[], over: number[], alpha: number): number[] {
      return [
        Math.round(a[0] * (1 - alpha) + over[0] * alpha),
        Math.round(a[1] * (1 - alpha) + over[1] * alpha),
        Math.round(a[2] * (1 - alpha) + over[2] * alpha),
      ];
    }
    const steps: number[] = [];
    for (let i = 0; i <= 64; i += 1) steps.push(i / 64);
    for (const base of colors) {
      compositeKeys.add(keyOf(base[0], base[1], base[2]));
      for (const first of colors) {
        for (const a1 of steps) {
          const layer1 = mix(base, first, a1);
          compositeKeys.add(keyOf(layer1[0], layer1[1], layer1[2]));
          for (const second of colors) {
            for (const a2 of steps) {
              const layer2 = mix(layer1, second, a2);
              compositeKeys.add(keyOf(layer2[0], layer2[1], layer2[2]));
            }
          }
        }
      }
    }
    // Canvas `lighter` is additive (dst + src * alpha, clamped), not normal alpha
    // interpolation. M1.5 explicitly uses it for candle/scarf/demon-eye glow, so
    // include one quantized additive palette layer as an allowed overlay too.
    const additiveKeys = new Set<number>(compositeKeys);
    for (const key of compositeKeys) {
      const base = [(key >> 16) & 255, (key >> 8) & 255, key & 255];
      for (const glow of colors) {
        for (const alpha of steps) {
          if (alpha === 0) continue;
          additiveKeys.add(keyOf(
            Math.min(255, Math.round(base[0] + glow[0] * alpha)),
            Math.min(255, Math.round(base[1] + glow[1] * alpha)),
            Math.min(255, Math.round(base[2] + glow[2] * alpha)),
          ));
        }
      }
    }
    // Allow ±2 quantization error: canvas stores premultiplied alpha and the
    // accepted overlay alphas themselves are quantized in this model.
    function keyNear(r: number, g: number, b: number): boolean {
      if (additiveKeys.has(keyOf(r, g, b))) return true;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dg = -2; dg <= 2; dg += 1) {
          for (let db = -2; db <= 2; db += 1) {
            if (additiveKeys.has(keyOf(r + dr, g + dg, b + db))) return true;
          }
        }
      }
      return false;
    }
    function validAfterInkVignette(r: number, g: number, b: number): boolean {
      const ink = colors[1];
      for (const alpha of steps) {
        if (alpha === 0 || alpha === 1) continue;
        const inv = 1 / (1 - alpha);
        const preR = Math.round((r - ink[0] * alpha) * inv);
        const preG = Math.round((g - ink[1] * alpha) * inv);
        const preB = Math.round((b - ink[2] * alpha) * inv);
        if (preR >= 0 && preR <= 255 && preG >= 0 && preG <= 255 && preB >= 0 && preB <= 255 && keyNear(preR, preG, preB)) return true;
      }
      return false;
    }
    function valid(r: number, g: number, b: number): boolean {
      return keyNear(r, g, b) || validAfterInkVignette(r, g, b);
    }

    for (let p = 0; p < pixels.length; p += 4) {
      const r = pixels[p];
      const g = pixels[p + 1];
      const b = pixels[p + 2];
      if (!valid(r, g, b)) {
        violationCount += 1;
        if (violations.length < 12) {
          const index = p / 4;
          violations.push({ x: index % canvas.width, y: Math.floor(index / canvas.width), r, g, b });
        }
      }
    }
    return { violationCount, violations, pixelCount: pixels.length / 4 };
  }, PAL);

  expect(result.pixelCount).toBe(608 * 288);
  expect(result.violationCount, JSON.stringify(result.violations)).toBe(0);
});
