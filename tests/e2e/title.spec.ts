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

test('starter class cards apply loadouts and persist codex discovery', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  await clickFrame(page, 304, 149);
  await clickFrame(page, 252, 192);
  await expect.poll(async () => (await page.evaluate(() => window.__SCARF_TEST__?.summary().maxHp))).toBe(6);
  const summary = await page.evaluate(() => window.__SCARF_TEST__?.summary());
  expect(summary?.charms.slice(0, 2)).toEqual(['cracked_bell', 'ricochet_claw']);
  await expect.poll(async () => page.evaluate(() => {
    const raw = window.localStorage.getItem('scarf-cult-meta-v1');
    return raw !== null && raw.includes('cracked_bell');
  })).toBe(true);
});

test('victory loop button preserves scarf, items, max hp and enters loop two floor one', async ({ page }) => {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  await page.evaluate(() => window.__SCARF_TEST__?.start('random'));
  await page.evaluate(() => window.__SCARF_TEST__?.setPipeline(['mimic_stitch', 'gravity_knot', 'static_fur']));
  await page.evaluate(() => {
    if (window.__SCARF_TEST__ !== undefined) window.__SCARF_TEST__.forceVictory();
  });
  await clickFrame(page, 460, 192);
  await expect.poll(async () => (await page.evaluate(() => window.__SCARF_TEST__?.summary().loopCount))).toBe(1);
  const summary = await page.evaluate(() => window.__SCARF_TEST__?.summary());
  expect(summary?.floor).toBe(1);
  expect(summary?.hp).toBe(summary?.maxHp);
  expect(summary?.charms.slice(0, 3)).toEqual(['mimic_stitch', 'gravity_knot', 'static_fur']);
});
