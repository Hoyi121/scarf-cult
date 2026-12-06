import { describe, expect, it, vi } from 'vitest';
import { FRAME_H, FRAME_W } from '../src/data/tuning';
import { drawBullets } from '../src/render/bullets';
import { createBulletPool, spawnBullet } from '../src/sim/bullets/pool';
import type { Tick } from '../src/sim/core/types';
import {
  computeFrameTransform,
  createWxAdapter,
  viewportPointToFrame,
  type ViewportInfo,
  type WxWindowInfo,
  type WxApi,
} from '../src/platform/adapter';

type TouchListeners = Record<string, ((e: unknown) => void) | undefined>;

interface WxMockBundle {
  listeners: TouchListeners;
  wxMock: Record<string, unknown>;
  shareOptions: () => unknown;
  shareTitle: () => string | undefined;
}

function createWxMock(info: WxWindowInfo, preferWindowInfo = false): WxMockBundle {
  const listeners: TouchListeners = {};
  let shareOptions: unknown;
  let shareHandler: (() => { title: string }) | undefined;
  const wxMock: Record<string, unknown> = {
    createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
    onTouchStart: (cb: (e: unknown) => void) => { listeners.start = cb; },
    onTouchMove: (cb: (e: unknown) => void) => { listeners.move = cb; },
    onTouchEnd: (cb: (e: unknown) => void) => { listeners.end = cb; },
    getSystemInfoSync: () => info,
    createInnerAudioContext: () => { throw new Error('unsupported'); },
    getStorageSync: () => '',
    setStorageSync: () => undefined,
    showShareMenu: (options: unknown) => { shareOptions = options; },
    onShareAppMessage: (cb: () => { title: string }) => { shareHandler = cb; },
  };
  if (preferWindowInfo) wxMock.getWindowInfo = () => info;
  return {
    listeners,
    wxMock,
    shareOptions: () => shareOptions,
    shareTitle: () => shareHandler?.().title,
  };
}

async function bootWithWx(wxMock: Record<string, unknown>): Promise<{
  stepLogic(n: number): void;
  input: { moveX: number; moveY: number; interact: boolean; fire: boolean; draft: number };
  sim: { tick: number };
  touch(x: number, y: number, id?: number): void;
  debug(): { unlocked: boolean; open: boolean };
} | undefined> {
  vi.resetModules();
  (globalThis as unknown as { wx: unknown }).wx = wxMock;
  await import('../src/main-wx');
  return (globalThis as unknown as {
    __SCARF_WX_TEST__?: {
      stepLogic(n: number): void;
      input: { moveX: number; moveY: number; interact: boolean; fire: boolean; draft: number };
      sim: { tick: number };
      touch(x: number, y: number, id?: number): void;
      debug(): { unlocked: boolean; open: boolean };
    };
  }).__SCARF_WX_TEST__;
}

function rawPointForFrame(x: number, y: number, viewport: ViewportInfo, transform: { scale: number; offsetX: number; offsetY: number }): { x: number; y: number } {
  return {
    x: (x * transform.scale + transform.offsetX) / FRAME_W * viewport.width,
    y: (y * transform.scale + transform.offsetY) / FRAME_H * viewport.height,
  };
}

describe('wechat minigame adapter', () => {
  it('loads entry, steps 10s deterministic logic, dispatches touch, registers share, and survives audio fallback', async () => {
    const mock = createWxMock({ windowWidth: 1216, windowHeight: 576 });
    const harness = await bootWithWx(mock.wxMock);
    expect(harness).toBeDefined();
    expect(mock.shareOptions()).toEqual({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    expect(mock.shareTitle()).toBe('快帮我的诅咒小猫救回蠢铲屎官！');

    harness?.stepLogic(600);
    expect(harness?.sim.tick).toBe(600);
    mock.listeners.start?.({ touches: [{ clientX: 504, clientY: 384, identifier: 0 }] });
    mock.listeners.start?.({ touches: [{ clientX: 160, clientY: 460, identifier: 1 }] });
    expect(harness?.input.moveX).toBeGreaterThan(0);
    mock.listeners.start?.({ touches: [{ clientX: 1104, clientY: 476, identifier: 2 }] });
    expect(harness?.input.fire).toBe(true);
    expect(harness?.input.moveX).toBeGreaterThan(0);
    mock.listeners.end?.({ changedTouches: [{ clientX: 160, clientY: 460, identifier: 1 }] });
    expect(harness?.input.moveX).toBe(0);
    expect(harness?.input.fire).toBe(true);
    mock.listeners.end?.({ changedTouches: [{ clientX: 1104, clientY: 476, identifier: 2 }] });
    expect(harness?.input.fire).toBe(false);
    mock.listeners.start?.({ touches: [{ clientX: 100, clientY: 240, identifier: 3 }] });
    expect(harness?.input.interact).toBe(true);
    expect(() => harness?.stepLogic(10)).not.toThrow();
    expect(harness?.input.interact).toBe(false);
  });

  it('reads system-info safeArea insets and maps safe rectangle edges to frame edges', () => {
    const info: WxWindowInfo = {
      windowWidth: 852,
      windowHeight: 390,
      safeArea: { left: 59, right: 793, top: 0, bottom: 390, width: 734, height: 390 },
    };
    const mock = createWxMock(info);
    const viewport = createWxAdapter(mock.wxMock as unknown as WxApi).viewport?.();
    expect(viewport).toBeDefined();
    expect(viewport?.safeArea).toEqual({ left: 59, right: 59, top: 0, bottom: 0 });
    if (!viewport) throw new Error('viewport missing');

    const transform = computeFrameTransform(viewport, FRAME_W, FRAME_H);
    expect(transform.scale).toBeLessThan(1);
    const leftEdge = viewportPointToFrame(59, 195, viewport, transform, FRAME_W, FRAME_H);
    const rightEdge = viewportPointToFrame(793, 195, viewport, transform, FRAME_W, FRAME_H);
    expect(leftEdge.x).toBeCloseTo(0, 5);
    expect(rightEdge.x).toBeCloseTo(FRAME_W, 5);
    expect(leftEdge.y).toBeCloseTo(FRAME_H / 2, 5);
  });

  it('converts portrait-up safeArea conservatively for either landscape rotation', () => {
    const info: WxWindowInfo = {
      windowWidth: 852,
      windowHeight: 390,
      safeArea: { left: 0, right: 393, top: 59, bottom: 818, width: 393, height: 759 },
    };
    const mock = createWxMock(info, true);
    const viewport = createWxAdapter(mock.wxMock as unknown as WxApi).viewport?.();
    expect(viewport?.safeArea).toEqual({ left: 59, right: 59, top: 0, bottom: 0 });
  });

  it('uses getWindowInfo safeArea and ignores touches in the unsafe bars', async () => {
    const info: WxWindowInfo = {
      windowWidth: 852,
      windowHeight: 390,
      safeArea: { left: 59, right: 793, top: 0, bottom: 390, width: 734, height: 390 },
    };
    const mock = createWxMock(info, true);
    const harness = await bootWithWx(mock.wxMock);
    const viewport = createWxAdapter(mock.wxMock as unknown as WxApi).viewport?.();
    if (!viewport) throw new Error('viewport missing');
    const transform = computeFrameTransform(viewport, FRAME_W, FRAME_H);
    const start = rawPointForFrame(252, 192, viewport, transform);
    mock.listeners.start?.({ touches: [{ clientX: start.x, clientY: start.y, identifier: 0 }] });
    harness?.stepLogic(1);
    expect(harness?.sim.tick).toBe(1);

    const move = rawPointForFrame(90, 230, viewport, transform);
    const fire = rawPointForFrame(552, 238, viewport, transform);
    mock.listeners.start?.({ touches: [{ clientX: 10, clientY: 330, identifier: 1 }] });
    expect(harness?.input.moveX).toBe(0);
    expect(harness?.input.moveY).toBe(0);
    mock.listeners.start?.({ touches: [{ clientX: 842, clientY: 330, identifier: 3 }] });
    expect(harness?.input.fire).toBe(false);
    mock.listeners.start?.({ touches: [{ clientX: move.x, clientY: 4, identifier: 4 }] });
    expect(harness?.input.moveX).toBe(0);
    expect(harness?.input.moveY).toBe(0);
    mock.listeners.start?.({ touches: [{ clientX: fire.x, clientY: 386, identifier: 5 }] });
    expect(harness?.input.fire).toBe(false);

    mock.listeners.start?.({ touches: [{ clientX: move.x, clientY: move.y, identifier: 2 }] });
    expect(harness?.input.moveX).toBeGreaterThan(0);
  });



  it('maps draft card and action centers through the shared canvas hit zones', async () => {
    const mock = createWxMock({ windowWidth: 1216, windowHeight: 576 });
    const harness = await bootWithWx(mock.wxMock);
    expect(harness).toBeDefined();
    harness?.touch(252, 192);
    (harness?.sim as unknown as { draft: { open: boolean } }).draft.open = true;
    harness?.touch(216, 104);
    expect(harness?.input.draft).toBe(1);
    harness?.touch(334, 104);
    expect(harness?.input.draft).toBe(2);
    harness?.touch(452, 104);
    expect(harness?.input.draft).toBe(3);
    harness?.touch(232, 195);
    expect(harness?.input.draft).toBe(4);
    harness?.touch(448, 195);
    expect(harness?.input.draft).toBe(5);
  });

  it('maps casino button centers through the shared canvas hit zones', async () => {
    const mock = createWxMock({ windowWidth: 1216, windowHeight: 576 });
    const harness = await bootWithWx(mock.wxMock);
    expect(harness).toBeDefined();
    harness?.touch(252, 192);
    (harness?.sim as unknown as { casino: { open: boolean } }).casino.open = true;
    harness?.touch(210, 177);
    expect(harness?.input.draft).toBe(1);
    harness?.touch(304, 177);
    expect(harness?.input.draft).toBe(2);
    harness?.touch(398, 177);
    expect(harness?.input.draft).toBe(5);
  });

  it('draws bullets without document by using the procedural fallback', () => {
    const pool = createBulletPool(1);
    const bullet = spawnBullet(pool, {
      id: 1,
      owner: 'player',
      generation: 0,
      pipelineId: 0,
      segment: 0,
      x: 10,
      y: 10,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      originAngle: 0,
      radius: 3,
      damage: 1,
      life: 60,
      pierce: 0,
      knockback: 0,
      tick: 0 as Tick,
    });
    expect(bullet).not.toBeNull();
    let arcs = 0;
    const ctx = {
      save: () => undefined,
      restore: () => undefined,
      beginPath: () => undefined,
      arc: () => { arcs += 1; },
      ellipse: () => undefined,
      fill: () => undefined,
      moveTo: () => undefined,
      lineTo: () => undefined,
      closePath: () => undefined,
      drawImage: () => undefined,
      globalCompositeOperation: 'source-over',
      fillStyle: '#000000',
    } as unknown as CanvasRenderingContext2D;
    expect(() => drawBullets(ctx, pool, new Float64Array([10]), new Float64Array([10]), 1, 0)).not.toThrow();
    expect(arcs).toBeGreaterThan(0);
  });

  it('hides wx debug by default, unlocks it with five portrait taps, and persists through wx storage', async () => {
    const writes = new Map<string, string>();
    const mock = createWxMock({ windowWidth: 1216, windowHeight: 576 });
    mock.wxMock.setStorageSync = (key: string, value: string) => { writes.set(key, value); };
    const harness = await bootWithWx(mock.wxMock);
    expect(harness?.debug()).toEqual({ unlocked: false, open: false });

    harness?.touch(252, 192);
    harness?.touch(569, 12);
    expect(harness?.debug()).toEqual({ unlocked: false, open: false });

    vi.resetModules();
    (globalThis as unknown as { wx: unknown }).wx = mock.wxMock;
    await import('../src/main-wx');
    const fresh = (globalThis as unknown as { __SCARF_WX_TEST__?: { touch(x: number, y: number): void; debug(): { unlocked: boolean; open: boolean } } }).__SCARF_WX_TEST__;
    for (let i = 0; i < 5; i += 1) fresh?.touch(304, 105);
    expect(fresh?.debug()).toEqual({ unlocked: true, open: true });
    fresh?.touch(347, 102);
    expect(fresh?.debug()?.open).toBe(false);
    fresh?.touch(304, 149);
    fresh?.touch(252, 192);
    expect(writes.get('scarf-cult-meta-v1')).toContain('cracked_bell');
    fresh?.touch(569, 12);
    expect(fresh?.debug()?.open).toBe(true);
  });

});
