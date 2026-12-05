import { createWxAdapter } from './platform/adapter';
import { createSim, inputFrame, SIM_DT, step, type InputFrame } from './sim/index';
import { FRAME_H, FRAME_W } from './data/tuning';
import { PAL } from './data/palette';

export interface WxHarness {
  sim: ReturnType<typeof createSim>;
  input: InputFrame;
  stepLogic(ticks: number): void;
  touch(x: number, y: number): void;
}

declare global {
  var __SCARF_WX_TEST__: WxHarness | undefined;
}

export function bootWx(): WxHarness | null {
  if (typeof globalThis.wx === 'undefined') return null;
  const adapter = createWxAdapter(globalThis.wx);
  const canvas = adapter.createCanvas() as { width: number; height: number; getContext(type: '2d'): CanvasRenderingContext2D | null };
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const sim = createSim({ mode: 'run', startCharms: [] }, 20261205);
  const input = inputFrame() as { -readonly [K in keyof InputFrame]: InputFrame[K] };
  const harness: WxHarness = {
    sim,
    input,
    stepLogic(ticks: number): void {
      for (let i = 0; i < ticks; i += 1) step(sim, input, SIM_DT);
    },
    touch(x: number, y: number): void {
      input.moveX = Math.max(-127, Math.min(127, Math.round((x - 56) / 34 * 127)));
      input.moveY = Math.max(-127, Math.min(127, Math.round((y - 230) / 34 * 127)));
      input.fire = x > FRAME_W / 2;
    },
  };
  adapter.onTouchStart((x, y) => harness.touch(x, y));
  adapter.onTouchMove((x, y) => harness.touch(x, y));
  adapter.onTouchEnd(() => {
    input.moveX = 0;
    input.moveY = 0;
    input.fire = false;
  });
  globalThis.__SCARF_WX_TEST__ = harness;
  const ctx = canvas.getContext('2d');
  if (ctx !== null && typeof ctx.fillRect === 'function') {
    const render = (): void => {
      try {
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(0, 0, FRAME_W, FRAME_H);
        ctx.fillStyle = PAL.BONE;
        ctx.fillRect(112 + sim.player.x - 4, sim.player.y - 4, 8, 8);
      } catch {
        // 渲染降级不影响确定性逻辑。
      }
      adapter.requestFrame(render);
    };
    adapter.requestFrame(render);
  }
  return harness;
}

bootWx();
