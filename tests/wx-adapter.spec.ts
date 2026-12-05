import { describe, expect, it } from 'vitest';

describe('wechat minigame adapter', () => {
  it('loads entry, steps 10s deterministic logic, dispatches touch, and survives audio fallback', async () => {
    const listeners: Record<string, (e: unknown) => void> = {};
    const wxMock = {
      createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
      onTouchStart: (cb: (e: unknown) => void) => { listeners.start = cb; },
      onTouchMove: (cb: (e: unknown) => void) => { listeners.move = cb; },
      onTouchEnd: (cb: (e: unknown) => void) => { listeners.end = cb; },
      getSystemInfoSync: () => ({ windowWidth: 1216, windowHeight: 576 }),
      createInnerAudioContext: () => { throw new Error('unsupported'); },
      getStorageSync: () => '',
      setStorageSync: () => undefined,
    };
    (globalThis as unknown as { wx: unknown }).wx = wxMock;
    await import('../src/main-wx');
    const harness = (globalThis as unknown as { __SCARF_WX_TEST__?: { stepLogic(n: number): void; input: { moveX: number; interact: boolean; fire: boolean }; sim: { tick: number } } }).__SCARF_WX_TEST__;
    expect(harness).toBeDefined();
    harness?.stepLogic(600);
    expect(harness?.sim.tick).toBe(600);
    listeners.start?.({ touches: [{ clientX: 504, clientY: 384, identifier: 0 }] });
    listeners.start?.({ touches: [{ clientX: 160, clientY: 460, identifier: 1 }] });
    expect(harness?.input.moveX).toBeGreaterThan(0);
    listeners.start?.({ touches: [{ clientX: 1104, clientY: 476, identifier: 2 }] });
    expect(harness?.input.fire).toBe(true);
    expect(harness?.input.moveX).toBeGreaterThan(0);
    listeners.end?.({ changedTouches: [{ clientX: 160, clientY: 460, identifier: 1 }] });
    expect(harness?.input.moveX).toBe(0);
    expect(harness?.input.fire).toBe(true);
    listeners.end?.({ changedTouches: [{ clientX: 1104, clientY: 476, identifier: 2 }] });
    expect(harness?.input.fire).toBe(false);
    listeners.start?.({ touches: [{ clientX: 100, clientY: 240, identifier: 3 }] });
    expect(harness?.input.interact).toBe(true);
    expect(() => harness?.stepLogic(10)).not.toThrow();
    expect(harness?.input.interact).toBe(false);
  });
});
