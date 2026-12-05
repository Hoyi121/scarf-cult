import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { openTestGame } from './helpers';

test('showcase drawer presets and heavy barrage keep interactive FPS without console errors', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('pageerror', (error) => consoleErrors.push(error.message));
  await openTestGame(page, true);

  await page.keyboard.press('F9');
  await expect(page.getByTestId('showcase-drawer')).toBeVisible();
  await page.keyboard.press('F9');
  await expect(page.getByTestId('showcase-drawer')).toBeHidden();
  await page.keyboard.press('F9');
  await expect(page.getByTestId('showcase-drawer')).toBeVisible();
  const drawerBox = await page.getByTestId('showcase-drawer').boundingBox();
  expect(drawerBox).not.toBeNull();
  expect((drawerBox?.y ?? 999) + (drawerBox?.height ?? 999)).toBeLessThanOrEqual(390);
  await expect(page.getByTestId('showcase-stats')).toBeVisible();
  await page.getByTestId('showcase-stats-toggle').click();
  await expect(page.getByTestId('showcase-stats')).toBeHidden();
  await page.getByTestId('showcase-stats-toggle').click();
  await expect(page.getByTestId('showcase-stats')).toBeVisible();
  await page.getByRole('button', { name: '四联秘社祭坛' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.charms().slice(0, 3))).toEqual([
    'hairball_sac', 'pentagram_stamp', 'twin_button',
  ]);
  const enemiesBefore = await page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1);
  await page.getByRole('button', { name: '重置靶子怪' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1)).toBe(enemiesBefore + 2);
  await page.getByRole('button', { name: '靶子开关' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1)).toBe(enemiesBefore);
  await page.getByRole('button', { name: '靶子开关' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1)).toBe(enemiesBefore + 2);
  await page.getByRole('button', { name: '靶子开关' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1)).toBe(enemiesBefore);
  await page.getByRole('button', { name: '靶子开关' }).click();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.enemies() ?? -1)).toBe(enemiesBefore + 2);

  await page.evaluate(() => window.__SCARF_TEST__?.setPipeline(['twin_button', 'twin_button', 'twin_button', 'orbit_whisker', 'pentagram_stamp', 'mirror_yarn']));
  await page.keyboard.press('F9');
  await expect(page.getByTestId('showcase-drawer')).toBeHidden();
  await page.keyboard.down('ArrowRight');
  await page.waitForTimeout(1200);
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
    enemy: window.__SCARF_TEST__?.enemyBullets() ?? -1,
    sigils: window.__SCARF_TEST__?.sigils() ?? -1,
  }));
  await page.keyboard.up('ArrowRight');

  mkdirSync('reports', { recursive: true });
  writeFileSync(`reports/showcase-stress-${test.info().project.name}.json`, JSON.stringify({
    project: test.info().project.name,
    fps: Number(fps.toFixed(2)),
    counts,
    consoleErrors,
  }, null, 2));

  expect(fps).toBeGreaterThanOrEqual(55);
  expect(counts.player).toBeGreaterThan(0);
  expect(counts.maxPlayer).toBeGreaterThanOrEqual(30);
  expect(counts.sigils).toBeGreaterThanOrEqual(12);
  expect(counts.player).toBeLessThanOrEqual(300);
  expect(counts.enemy).toBeLessThanOrEqual(150);
  expect(consoleErrors).toEqual([]);
});
