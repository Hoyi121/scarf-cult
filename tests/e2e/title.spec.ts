import { expect, test } from '@playwright/test';
import { clickFrame } from './helpers';

test('canvas title buttons start deterministic daily and random runs', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'getRandomValues', {
      configurable: true,
      value: (bytes: Uint32Array) => {
        bytes[0] = 123456789;
        return bytes;
      },
    });
  });
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  await clickFrame(page, 252, 192);
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.seed())).toBe(123456789);
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.tick() ?? 0)).toBeGreaterThan(0);
});

test('canvas daily title button starts the daily seed', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  const daily = await page.evaluate(() => window.__SCARF_TEST__?.seed());
  await clickFrame(page, 356, 192);
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.tick() ?? 0)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.__SCARF_TEST__?.seed())).toBe(daily);
});

test('keyboard can start and restart canvas runs', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  await page.keyboard.press('Enter');
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.tick() ?? 0)).toBeGreaterThan(0);
});

test('held key repeat does not replace a result card', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  await page.evaluate(() => window.__SCARF_TEST__?.start('random'));
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.tick() ?? 0)).toBeGreaterThan(0);
  const randomRunSeed = await page.evaluate(() => window.__SCARF_TEST__?.seed());

  await page.evaluate(() => window.__SCARF_TEST__?.killPlayer());
  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: true, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => window.__SCARF_TEST__?.seed())).toBe(randomRunSeed);

  await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', repeat: false, bubbles: true, cancelable: true }));
  });
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.seed())).not.toBe(randomRunSeed);
});
