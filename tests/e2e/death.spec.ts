import { expect, test } from '@playwright/test';
import { clickFrame, openTestGame, tick } from './helpers';

test('player death shows the canvas result card and starting again resets the run', async ({ page }) => {
  await openTestGame(page, true);
  const before = await tick(page);
  await page.evaluate(() => window.__SCARF_TEST__?.killPlayer());
  await page.waitForTimeout(80);
  await clickFrame(page, 356, 192);
  await page.waitForTimeout(120);
  expect(await tick(page)).toBeLessThan(before + 20);
  expect(await tick(page)).toBeGreaterThan(0);
});
