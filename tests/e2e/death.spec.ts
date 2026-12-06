import { expect, test } from '@playwright/test';
import { openTestGame, tick } from './helpers';

test('player death reopens the title overlay and starting again resets the run', async ({ page }) => {
  await openTestGame(page, true);
  const before = await tick(page);
  await page.evaluate(() => window.__SCARF_TEST__?.killPlayer());
  await expect(page.getByTestId('title-overlay')).toBeVisible();
  await page.getByTestId('start-random').click();
  await expect(page.getByTestId('title-overlay')).toBeHidden();
  await page.waitForTimeout(120);
  expect(await tick(page)).toBeLessThan(before + 20);
});
