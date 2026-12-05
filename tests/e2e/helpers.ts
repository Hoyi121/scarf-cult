import { expect, type Page } from '@playwright/test';

export async function openTestGame(page: Page, autostart = true): Promise<void> {
  await page.goto('/?test=1');
  await page.waitForFunction(() => window.__SCARF_TEST__ !== undefined);
  if (autostart) await page.evaluate(() => window.__SCARF_TEST__?.start('daily'));
  await page.waitForTimeout(80);
}


export async function framePoint(page: Page, x: number, y: number): Promise<{ x: number; y: number }> {
  return page.evaluate(({ fx, fy }) => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=world-canvas]');
    if (!canvas) throw new Error('world canvas missing');
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + fx / 608 * rect.width, y: rect.top + fy / 288 * rect.height };
  }, { fx: x, fy: y });
}

export async function clickFrame(page: Page, x: number, y: number): Promise<void> {
  const point = await framePoint(page, x, y);
  await page.mouse.click(point.x, point.y);
}

export async function inputState(page: Page): Promise<{
  moveX: number;
  moveY: number;
  aim: number;
  autoAim: boolean;
  fire: boolean;
}> {
  return page.evaluate(() => {
    const input = window.__SCARF_TEST__?.input();
    if (!input) throw new Error('test api missing');
    return input;
  });
}

export async function tick(page: Page): Promise<number> {
  return page.evaluate(() => window.__SCARF_TEST__?.tick() ?? -1);
}

export async function expectInputCleared(page: Page): Promise<void> {
  await expect.poll(async () => inputState(page)).toMatchObject({
    moveX: 0,
    moveY: 0,
    fire: false,
  });
}

export interface DiffResult {
  readonly path: string;
  readonly expected: unknown;
  readonly actual: unknown;
}

export function firstDiff(expected: unknown, actual: unknown, path = '$'): DiffResult | null {
  if (Object.is(expected, actual)) return null;
  if (
    typeof expected !== 'object' || expected === null ||
    typeof actual !== 'object' || actual === null ||
    Array.isArray(expected) !== Array.isArray(actual)
  ) {
    return { path, expected, actual };
  }
  const expectedObj = expected as Record<string, unknown>;
  const actualObj = actual as Record<string, unknown>;
  const keys = Object.keys(expectedObj);
  for (const key of keys) {
    if (!(key in actualObj)) return { path: `${path}.${key}`, expected: expectedObj[key], actual: undefined };
    const diff = firstDiff(expectedObj[key], actualObj[key], `${path}.${key}`);
    if (diff) return diff;
  }
  for (const key of Object.keys(actualObj)) {
    if (!(key in expectedObj)) return { path: `${path}.${key}`, expected: undefined, actual: actualObj[key] };
  }
  return null;
}

export async function setSyntheticVisibility(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    const target = window as unknown as { __forcedHidden?: boolean };
    target.__forcedHidden = value;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => target.__forcedHidden === true,
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (target.__forcedHidden === true ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

export async function restoreVisibilityAndReadTick(page: Page): Promise<number> {
  return page.evaluate(() => {
    const target = window as unknown as { __forcedHidden?: boolean };
    target.__forcedHidden = false;
    Object.defineProperty(document, 'hidden', {
      configurable: true,
      get: () => target.__forcedHidden === true,
    });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (target.__forcedHidden === true ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
    return window.__SCARF_TEST__?.tick() ?? -1;
  });
}
