import { expect, test } from '@playwright/test';

test('keyboard Tab navigation can focus and start the random seed button', async ({ page }) => {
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

  const overlay = page.getByTestId('title-overlay');
  const daily = page.getByTestId('start-daily');
  const random = page.getByTestId('start-random');

  await expect(daily).toBeFocused();
  await expect(overlay).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(random).toBeFocused();
  await expect(overlay).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(overlay).toBeHidden();
  await expect.poll(async () => page.evaluate(() => window.__SCARF_TEST__?.seed())).toBe(123456789);
});

test('touch activation waits for click release instead of pointerdown', async ({ page }) => {
  await page.goto('/?test=1');
  const overlay = page.getByTestId('title-overlay');
  const random = page.getByTestId('start-random');

  await random.dispatchEvent('pointerdown');
  await expect(overlay).toBeVisible();
  await random.dispatchEvent('click');
  await expect(overlay).toBeHidden();
});
