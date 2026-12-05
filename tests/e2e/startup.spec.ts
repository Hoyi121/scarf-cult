import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { InputFrame } from '../../src/sim/index';
import { runInputReplay, runInputReplayDetailed } from '../../tools/sim-runner';
import { firstDiff, openTestGame } from './helpers';

const golden = JSON.parse(readFileSync('tests/fixtures/golden/m1_walk.json', 'utf8')) as {
  seed: number;
  inputs: InputFrame[];
  expected: { finalHash: number; checkpoints: number[] };
};

test.describe('startup and deterministic browser replay', () => {
  test('Chromium cold startup is operable within 2000ms under 4x CPU throttling', async ({ browser, browserName }, testInfo) => {
    test.skip(browserName !== 'chromium', 'Chromium-specific startup gate');
    const samples: { run: number; readyMs: number; firstInputMs: number }[] = [];
    for (let run = 0; run < 5; run += 1) {
      const context = await browser.newContext({
        viewport: { width: 844, height: 390 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.goto('/?test=1', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__SCARF_READY_MS__ !== undefined && window.__SCARF_TEST__ !== undefined);
      const readyMs = await page.evaluate(() => window.__SCARF_READY_MS__ ?? -1);
      const clickStart = Date.now();
      const rect = await page.locator('[data-testid=world-canvas]').boundingBox();
      if (!rect) throw new Error('canvas missing');
      await page.mouse.click(rect.x + 252 / 608 * rect.width, rect.y + 192 / 288 * rect.height);
      await page.waitForFunction(() => (window.__SCARF_TEST__?.tick() ?? 0) > 0, undefined, { timeout: 2000 });
      const firstInputMs = Date.now() - clickStart;
      samples.push({ run: run + 1, readyMs, firstInputMs });
      await context.close();
    }
    await testInfo.attach('startup-metrics.json', {
      body: JSON.stringify({ samples, maxReadyMs: Math.max(...samples.map((s) => s.readyMs)) }, null, 2),
      contentType: 'application/json',
    });
    console.log('startup samples', samples);
    expect(Math.max(...samples.map((s) => s.readyMs))).toBeLessThanOrEqual(2000);
    expect(Math.max(...samples.map((s) => s.firstInputMs))).toBeLessThanOrEqual(2000);
  });

  test('browser replay checkpoints match Node checkpoints exactly', async ({ page }) => {
    await openTestGame(page, false);
    const inputs = golden.inputs as InputFrame[];
    const nodeResult = runInputReplay(golden.seed, inputs);
    const browserResult = await page.evaluate(
      ({ seed, replayInputs }) => window.__SCARF_TEST__?.runReplay(seed, replayInputs),
      { seed: golden.seed, replayInputs: inputs },
    );
    if (!browserResult) throw new Error('test api missing');

    if (browserResult.finalHash !== nodeResult.finalHash || JSON.stringify(browserResult.checkpoints) !== JSON.stringify(nodeResult.checkpoints)) {
      const nodeDetailed = runInputReplayDetailed(golden.seed, inputs);
      const browserDetailed = await page.evaluate(
        ({ seed, replayInputs }) => window.__SCARF_TEST__?.runReplay(seed, replayInputs, true),
        { seed: golden.seed, replayInputs: inputs },
      );
      let mismatchTick = -1;
      for (let i = 0; i < Math.max(nodeDetailed.snapshots.length, browserDetailed?.snapshots?.length ?? 0); i += 1) {
        if (JSON.stringify(nodeDetailed.snapshots[i]) !== JSON.stringify(browserDetailed?.snapshots?.[i])) {
          mismatchTick = (i + 1) * 60;
          const diff = firstDiff(nodeDetailed.snapshots[i], browserDetailed?.snapshots?.[i]);
          throw new Error(`browser/node replay mismatch at tick ${mismatchTick}, path ${diff?.path}: node=${JSON.stringify(diff?.expected)} browser=${JSON.stringify(diff?.actual)}`);
        }
      }
      throw new Error(`browser/node replay hash mismatch without snapshot difference; first checkpoint mismatch tick ${mismatchTick}`);
    }

    expect(browserResult.checkpoints).toEqual(nodeResult.checkpoints);
    expect(browserResult.finalHash).toBe(nodeResult.finalHash);
  });
});
