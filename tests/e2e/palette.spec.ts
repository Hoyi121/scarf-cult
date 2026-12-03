import { expect, test } from '@playwright/test';
import { PAL } from '../../src/data/palette';
import { openTestGame } from './helpers';

test('world layer pixels are palette colors or two-color linear blends', async ({ page }) => {
  await openTestGame(page, true);
  await page.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointerdown', {
      pointerId: 91,
      clientX: 700,
      clientY: 200,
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

    function valid(r: number, g: number, b: number): boolean {
      for (const c of colors) {
        if (Math.abs(r - c[0]) <= 3 && Math.abs(g - c[1]) <= 3 && Math.abs(b - c[2]) <= 3) return true;
      }
      for (let i = 0; i < colors.length; i += 1) {
        for (let j = i + 1; j < colors.length; j += 1) {
          const a = colors[i];
          const c = colors[j];
          const dx = c[0] - a[0];
          const dy = c[1] - a[1];
          const dz = c[2] - a[2];
          const len2 = dx * dx + dy * dy + dz * dz;
          let t = ((r - a[0]) * dx + (g - a[1]) * dy + (b - a[2]) * dz) / len2;
          if (t < 0 || t > 1) continue;
          const er = r - (a[0] + dx * t);
          const eg = g - (a[1] + dy * t);
          const eb = b - (a[2] + dz * t);
          if (Math.max(Math.abs(er), Math.abs(eg), Math.abs(eb)) <= 3) return true;
        }
      }
      return false;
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

  expect(result.pixelCount).toBe(480 * 272);
  expect(result.violationCount, JSON.stringify(result.violations)).toBe(0);
});
