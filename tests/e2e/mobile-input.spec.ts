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
  expect(afterNormalTicks - returned).toBeLessThanOrEqual(8);
  await page.waitForTimeout(120);
  expect(await tick(page)).toBeGreaterThan(returned);
}

test.describe('mobile dual-stick input', () => {
  test('Chromium CDP multitouch covers dual input, aim modes, release, cancel, rotation and background', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'CDP multitouch is Chromium-specific');
    await openTestGame(page, true);
    const cdp = await page.context().newCDPSession(page);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 100, y: 200, id: 1 },
        { x: 700, y: 200, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    expect((await inputState(page)).autoAim).toBe(true);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 140, y: 200, id: 1 },
        { x: 732, y: 190, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).moveX).toBeGreaterThan(100);
    await expect.poll(async () => (await inputState(page)).autoAim).toBe(false);
    expect((await inputState(page)).fire).toBe(true);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 184, y: 242, id: 1 },
        { x: 732, y: 190, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).moveX).toBe(114);
    expect((await inputState(page)).moveY).toBe(57);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 140, y: 200, id: 1 },
        { x: 702, y: 201, id: 2 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).autoAim).toBe(true);

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expectInputCleared(page);

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 100, y: 200, id: 3 },
        { x: 700, y: 200, id: 4 },
      ],
    });
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await expectInputCleared(page);

    await expectOrientationPauseAndResume(page);
    await expectBackgroundNoTimeJump(page);
  });

  test('WebKit synthetic Pointer events cover dual input, aim modes, release, cancel, rotation and background', async ({ page, browserName }) => {
    test.skip(browserName !== 'webkit', 'Synthetic pointer injection is the WebKit path');
    await openTestGame(page, true);

    async function pointer(type: string, pointerId: number, x: number, y: number): Promise<void> {
      await page.evaluate(
        ({ eventType, id, clientX, clientY }) => {
          window.dispatchEvent(new PointerEvent(eventType, {
            pointerId: id,
            clientX,
            clientY,
            pointerType: 'touch',
            bubbles: true,
            cancelable: true,
            isPrimary: id === 1,
          }));
        },
        { eventType: type, id: pointerId, clientX: x, clientY: y },
      );
    }

    await pointer('pointerdown', 1, 100, 200);
    await pointer('pointerdown', 2, 700, 200);
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    expect((await inputState(page)).autoAim).toBe(true);

    await pointer('pointermove', 1, 140, 200);
    await pointer('pointermove', 2, 732, 190);
    await expect.poll(async () => (await inputState(page)).moveX).toBeGreaterThan(100);
    await expect.poll(async () => (await inputState(page)).autoAim).toBe(false);

    await pointer('pointermove', 1, 184, 242);
    await expect.poll(async () => (await inputState(page)).moveX).toBe(114);
    expect((await inputState(page)).moveY).toBe(57);
    await pointer('pointermove', 1, 140, 200);

    await pointer('pointermove', 2, 702, 201);
    await expect.poll(async () => (await inputState(page)).autoAim).toBe(true);

    await pointer('pointerup', 1, 140, 200);
    await pointer('pointerup', 2, 702, 201);
    await expectInputCleared(page);

    await pointer('pointerdown', 1, 100, 200);
    await pointer('pointerdown', 2, 700, 200);
    await expect.poll(async () => (await inputState(page)).fire).toBe(true);
    await pointer('pointercancel', 1, 100, 200);
    await pointer('pointercancel', 2, 700, 200);
    await expectInputCleared(page);

    await expectOrientationPauseAndResume(page);
    await expectBackgroundNoTimeJump(page);
  });
});
