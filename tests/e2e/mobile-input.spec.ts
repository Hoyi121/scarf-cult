import { expect, test } from '@playwright/test';
import { expectInputCleared, inputState, openTestGame, restoreVisibilityAndReadTick, setSyntheticVisibility, tick } from './helpers';

async function expectOrientationPauseAndResume(page: import('@playwright/test').Page): Promise<void> {
  await page.waitForTimeout(120);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('orientation-overlay')).toBeVisible();
  await page.waitForTimeout(60);
  const portrait = await tick(page);
  await page.waitForTimeout(220);
  expect(await tick(page)).toBe(portrait);

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(60);
  const resumedStart = await tick(page);
  expect(resumedStart).toBeGreaterThanOrEqual(portrait);
  await page.waitForTimeout(220);
  expect(await tick(page)).toBeGreaterThan(resumedStart);
  await expect(page.getByTestId('orientation-overlay')).toBeHidden();
}

async function expectBackgroundNoTimeJump(page: import('@playwright/test').Page): Promise<void> {
  await setSyntheticVisibility(page, true);
  await page.waitForTimeout(80);
  const hiddenStart = await tick(page);
  await page.waitForTimeout(240);
  expect(await tick(page)).toBe(hiddenStart);
  const returned = await restoreVisibilityAndReadTick(page);
  expect(returned - hiddenStart).toBeLessThanOrEqual(1);
  await page.waitForTimeout(100);
  const afterNormalTicks = await tick(page);
  // 100 ms is up to 12 rendered frames on 120 Hz mobile browsers; the strict no-jump assertion is above.
  expect(afterNormalTicks - returned).toBeLessThanOrEqual(12);
  await page.waitForTimeout(120);
  expect(await tick(page)).toBeGreaterThan(returned);
}

// Geometry is the fixed diegetic sidebar layout at the mobile landscape viewport:
// left stick center ~(80,310); right diamond centers right ~(805,309), down ~(764,350).
test.describe('mobile fixed sidebar input', () => {
  test('Chromium CDP multitouch covers move pad, diamond fire, slide switching, release, cancel, rotation and background', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP multitouch is Chromium-specific');
    await openTestGame(page, true);
    const cdp = await page.context().newCDPSession(page);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 80, y: 310, id: 1 },
        { x: 805, y: 309, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    expect((await inputState(page)).autoAim).toBe(false);
    expect((await inputState(page)).aim).toBe(0);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 122, y: 310, id: 1 },
        { x: 805, y: 309, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).moveX).toBeGreaterThan(120);
    expect((await inputState(page)).moveY).toBe(0);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 122, y: 310, id: 1 },
        { x: 764, y: 350, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).aim).toBe(256);
    expect((await inputState(page)).fire).toBe(true);

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expectInputCleared(page);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 80, y: 310, id: 3 },
        { x: 805, y: 309, id: 4 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expectInputCleared(page);

    await expectOrientationPauseAndResume(page);
    await expectBackgroundNoTimeJump(page);
  });

  test('WebKit synthetic Pointer events cover move pad, diamond fire, slide switching, release, cancel, rotation and background', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'Synthetic pointer injection is the WebKit path');
    await openTestGame(page, true);

    async function pointer(type: string, pointerId: number, x: number, y: number, selector?: string): Promise<void> {
      await page.evaluate(
        ({ eventType, id, clientX, clientY, targetSelector }) => {
          const selected = targetSelector === undefined ? null : document.querySelector(targetSelector);
          const target = selected ?? document.elementFromPoint(clientX, clientY) ?? window;
          const event = new PointerEvent(eventType, {
            pointerId: id,
            clientX,
            clientY,
            pointerType: 'touch',
            bubbles: true,
            cancelable: true,
            isPrimary: id === 1,
          });
          // Some Linux WebKit builds ignore mouse coordinates in the PointerEvent constructor.
          Object.defineProperties(event, {
            clientX: { value: clientX },
            clientY: { value: clientY },
          });
          target.dispatchEvent(event);
        },
        { eventType: type, id: pointerId, clientX: x, clientY: y, targetSelector: selector },
      );
    }

    async function centerOf(selector: string): Promise<{ x: number; y: number }> {
      return page.evaluate((query) => {
        const element = document.querySelector(query);
        if (!(element instanceof HTMLElement)) throw new Error(`missing ${query}`);
        const rect = element.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }, selector);
    }
    await expect.poll(async () => (await centerOf('[data-testid=move-pad]')).x).toBeGreaterThan(50);
    const padCenter = await centerOf('[data-testid=move-pad]');
    const rightFire = await centerOf('[data-fire-dir=right]');
    const downFire = await centerOf('[data-fire-dir=down]');
    const moveRight = { x: padCenter.x + 42, y: padCenter.y };

    await pointer('pointerdown', 1, padCenter.x, padCenter.y, '[data-testid=move-pad]');
    await pointer('pointerdown', 2, rightFire.x, rightFire.y, '[data-fire-dir=right]');
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    expect((await inputState(page)).autoAim).toBe(false);
    expect((await inputState(page)).aim).toBe(0);

    await pointer('pointermove', 1, moveRight.x, moveRight.y, '[data-testid=move-pad]');
    await expect.poll(async () => (await inputState(page)).moveX).toBeGreaterThan(120);
    expect((await inputState(page)).moveY).toBe(0);

    await pointer('pointermove', 2, downFire.x, downFire.y);
    await expect.poll(async () => (await inputState(page)).aim).toBe(256);
    expect((await inputState(page)).fire).toBe(true);

    await pointer('pointerup', 1, moveRight.x, moveRight.y, '[data-testid=move-pad]');
    await pointer('pointerup', 2, downFire.x, downFire.y);
    await expectInputCleared(page);

    await pointer('pointerdown', 1, padCenter.x, padCenter.y, '[data-testid=move-pad]');
    await pointer('pointerdown', 2, rightFire.x, rightFire.y, '[data-fire-dir=right]');
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    await pointer('pointercancel', 1, padCenter.x, padCenter.y, '[data-testid=move-pad]');
    await pointer('pointercancel', 2, rightFire.x, rightFire.y, '[data-fire-dir=right]');
    await expectInputCleared(page);

    await expectOrientationPauseAndResume(page);
    await expectBackgroundNoTimeJump(page);
  });
});
