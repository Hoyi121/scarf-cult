import { expect, test } from '@playwright/test';
import { openTestGame } from './helpers';

test.describe('v3 gacha draft and cult casino', () => {
  test('draft reroll then picking owned charm merges it to tier 2', async ({ page }) => {
    await openTestGame(page, true);
    await page.evaluate(() => {
      window.__SCARF_TEST__?.setPipeline(['twin_button']);
      window.__SCARF_TEST__?.addCoins(9999);
      window.__SCARF_TEST__?.openDraftNow();
    });
    await page.waitForFunction(() => window.__SCARF_TEST__?.v3().draftOpen === true);
    let merged = false;
    for (let attempt = 0; attempt < 60 && !merged; attempt += 1) {
      const state = await page.evaluate(() => window.__SCARF_TEST__?.v3());
      if (!state) break;
      if (state.tier0 >= 2) {
        merged = true;
        break;
      }
      if (!state.draftOpen) {
        await page.evaluate(() => window.__SCARF_TEST__?.openDraftNow());
        await page.waitForFunction(() => window.__SCARF_TEST__?.v3().draftOpen === true);
        continue;
      }
      const index = state.draftCards.indexOf('twin_button');
      if (index >= 0) {
        await page.keyboard.press(String(index + 1));
        await page.waitForTimeout(150);
      } else {
        await page.keyboard.press('r');
        await page.waitForTimeout(90);
      }
    }
    expect(merged).toBe(true);
  });

  test('cult casino pull resolves to an outcome and consumes a spin', async ({ page }) => {
    await openTestGame(page, true);
    await page.evaluate(() => {
      window.__SCARF_TEST__?.teleportCasino();
      window.__SCARF_TEST__?.addCoins(100);
    });
    await page.waitForTimeout(200);
    const roomType = await page.evaluate(() => window.__SCARF_TEST__?.v3().roomType);
    expect(roomType).toBe('altar');
    await page.keyboard.press('f');
    await page.waitForTimeout(150);
    const open = await page.evaluate(() => window.__SCARF_TEST__?.v3().casinoOpen);
    expect(open).toBe(true);
    await page.keyboard.press('1');
    await page.waitForTimeout(120);
    await page.keyboard.press('1');
    await page.waitForFunction(() => {
      const v3 = window.__SCARF_TEST__?.v3();
      return v3 !== undefined && v3.rollTicks === 0 && v3.spinsUsed >= 1;
    }, undefined, { timeout: 5000 });
    const v3 = await page.evaluate(() => window.__SCARF_TEST__?.v3());
    expect(v3?.spinsUsed).toBe(1);
    expect(v3?.casinoOutcome).toBeGreaterThanOrEqual(1);
    expect(v3?.casinoOutcome).toBeLessThanOrEqual(4);
  });
});

test('6-slot all-3star awakened barrage holds 55+ FPS with zero console errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await openTestGame(page, true);
  await page.evaluate(() => {
    window.__SCARF_TEST__?.setPipeline(['twin_button', 'twin_button', 'twin_button', 'orbit_whisker', 'pentagram_stamp', 'mirror_yarn']);
    window.__SCARF_TEST__?.setAllTiers(3);
  });
  const tiers = await page.evaluate(() => window.__SCARF_TEST__?.v3().tier0);
  expect(tiers).toBe(3);
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1000);
  const fps = await page.evaluate(async () => new Promise<number>((resolve) => {
    let frames = 0;
    const started = performance.now();
    function count(): void {
      frames += 1;
      if (performance.now() - started < 2000) requestAnimationFrame(count);
      else resolve(frames / ((performance.now() - started) / 1000));
    }
    requestAnimationFrame(count);
  }));
  const counts = await page.evaluate(() => ({
    player: window.__SCARF_TEST__?.liveBullets() ?? -1,
    maxPlayer: window.__SCARF_TEST__?.maxLiveBullets() ?? -1,
  }));
  await page.keyboard.up('ArrowRight');
  const { writeFileSync } = await import('node:fs');
  writeFileSync(`reports/v3-awakened-stress-${test.info().project.name}.json`, JSON.stringify({ fps: Number(fps.toFixed(2)), counts, consoleErrors }, null, 2));
  expect(fps).toBeGreaterThanOrEqual(55);
  expect(counts.maxPlayer).toBeGreaterThanOrEqual(20);
  expect(counts.player).toBeLessThanOrEqual(300);
  expect(consoleErrors).toEqual([]);
});
