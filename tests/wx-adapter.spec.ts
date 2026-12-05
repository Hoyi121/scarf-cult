import { describe, expect, it } from 'vitest';

describe('wechat minigame adapter', () => {
  it('loads entry, steps 10s deterministic logic, dispatches touch, and survives audio fallback', async () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const wxMock = {
      createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
      onTouchStart: (cb: (e: unknown) => void) => { listeners.start = cb; },
      onTouchMove: (cb: (e: unknown) => void) => { listeners.move = cb; },
      onTouchEnd: (cb: (e: unknown) => void) => { listeners.end = cb; },
      createInnerAudioContext: () => { throw new Error('unsupported'); },
      getStorageSync: () => '',
      setStorageSync: () => undefined,
    };
    (globalThis as unknown as { wx: unknown }).wx = wxMock;
    await import('../src/main-wx');
    const harness = (globalThis as unknown as { __SCARF_WX_TEST__?: { stepLogic(n: number): void; input: { moveX: number }; sim: { tick: number } } }).__SCARF_WX_TEST__;
    expect(harness).toBeDefined();
    harness?.stepLogic(600);
    expect(harness?.sim.tick).toBe(600);
    listeners.start?.({ touches: [{ clientX: 80, clientY: 230, identifier: 1 }] });
    listeners.start?.({ touches: [{ clientX: 80, clientY: 230, identifier: 1 }] });
    expect(harness?.input.moveX).toBeGreaterThan(0);
    expect(() => harness?.stepLogic(10)).not.toThrow();
  });
});
