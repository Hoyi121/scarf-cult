import { createWxAdapter } from './platform/adapter';
import { createSim, inputFrame, SIM_DT, step, type InputFrame } from './sim/index';
import { angleFromQuantum } from './sim/math/trig';
import { dailySeed } from './platform/seed';
import { FRAME_H, FRAME_W } from './data/tuning';
import { PAL } from './data/palette';
import { ARENA_X, ENEMY_BULLET_CAP, PLAYER_BULLET_CAP } from './data/tuning';
import { drawBullets } from './render/bullets';
import { drawCat } from './render/cat';
import { drawFrameUi } from './render/frame';
import { drawEnemies, drawPickups, drawRoom, drawSigils } from './render/room';
import { drawScarf } from './render/scarf';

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
  let sim = createSim({ mode: 'run', startCharms: [] }, 20261205);
  const input = inputFrame() as { -readonly [K in keyof InputFrame]: InputFrame[K] };
  let started = false;
  let selectedSlot = -1;
  function resetRun(seed: number): void {
    sim = createSim({ mode: 'run', startCharms: [] }, seed);
    input.moveX = 0;
    input.moveY = 0;
    input.aim = 0;
    input.autoAim = true;
    input.fire = false;
    input.item = 0;
    input.interact = false;
    input.swapA = -1;
    input.swapB = -1;
    selectedSlot = -1;
    harness.sim = sim;
  }
  const px = new Float64Array(PLAYER_BULLET_CAP);
  const py = new Float64Array(PLAYER_BULLET_CAP);
  const ex = new Float64Array(ENEMY_BULLET_CAP);
  const ey = new Float64Array(ENEMY_BULLET_CAP);
  const harness: WxHarness = {
    sim,
    input,
    stepLogic(ticks: number): void {
      for (let i = 0; i < ticks; i += 1) { step(sim, input, SIM_DT); input.item = 0; input.interact = false; input.swapA = -1; input.swapB = -1; }
    },
    touch(x: number, y: number): void {
      if (!started) {
        if (x >= 204 && x <= 300 && y >= 178 && y <= 206) {
          resetRun((Date.now() ^ 0x9e3779b9) >>> 0);
          started = true;
        } else if (x >= 308 && x <= 404 && y >= 178 && y <= 206) {
          resetRun(dailySeed());
          started = true;
        }
        return;
      }
      if ((sim.phase === 'victory' || sim.phase === 'dead') && y >= 178 && y <= 206) {
        if (x >= 204 && x <= 300) resetRun((Date.now() ^ 0x9e3779b9) >>> 0);
        else if (x >= 308 && x <= 404) resetRun(dailySeed());
        return;
      }
      if (x >= 8 && x <= 104 && y >= 110 && y <= 142) {
        input.interact = true;
        return;
      }
      if (y >= 164 && y <= 186 && x >= 506 && x <= 580) {
        input.item = x < 546 ? 1 : 2;
        return;
      }
      const col = x >= 508 && x <= 540 ? 0 : x >= 546 && x <= 578 ? 1 : -1;
      const row = y >= 72 && y <= 98 ? 0 : y >= 102 && y <= 128 ? 1 : y >= 132 && y <= 158 ? 2 : -1;
      if (col >= 0 && row >= 0) {
        const slot = row * 2 + col;
        if (selectedSlot >= 0 && selectedSlot !== slot) {
          input.swapA = selectedSlot;
          input.swapB = slot;
          selectedSlot = -1;
        } else selectedSlot = slot;
        return;
      }
      input.moveX = x < 112 ? Math.max(-127, Math.min(127, Math.round((x - 56) / 34 * 127))) : 0;
      input.moveY = x < 112 ? Math.max(-127, Math.min(127, Math.round((y - 230) / 34 * 127))) : 0;
      input.fire = x > 496 && y > 188;
      if (input.fire) {
        input.autoAim = false;
        const dx = x - 552;
        const dy = y - 238;
        input.aim = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 512) : (dy >= 0 ? 256 : 768);
      }
    },
  };
  let pendingItem: { id: number; kind: 1 | 2; at: number } | null = null;
  adapter.onTouchStart((x, y, id) => {
    if (started && y >= 164 && y <= 186 && x >= 506 && x <= 580) {
      pendingItem = { id, kind: x < 546 ? 1 : 2, at: Date.now() };
      return;
    }
    harness.touch(x, y);
  });
  adapter.onTouchMove((x, y) => {
    if (pendingItem === null) harness.touch(x, y);
  });
  adapter.onTouchEnd((_x, _y, id) => {
    if (pendingItem !== null && pendingItem.id === id) {
      input.item = pendingItem.kind === 1 && Date.now() - pendingItem.at >= 350 ? 3 : pendingItem.kind;
      pendingItem = null;
      return;
    }
    input.moveX = 0;
    input.moveY = 0;
    input.fire = false;
  });
  globalThis.__SCARF_WX_TEST__ = harness;
  const ctx = canvas.getContext('2d');
  if (ctx !== null && typeof ctx.fillRect === 'function') {
    const render = (): void => {
      try {
        if (started) harness.stepLogic(1);
        for (let i = 0; i < sim.bullets.items.length; i += 1) { px[i] = sim.bullets.items[i].x; py[i] = sim.bullets.items[i].y; }
        for (let i = 0; i < sim.enemyBullets.items.length; i += 1) { ex[i] = sim.enemyBullets.items[i].x; ey[i] = sim.enemyBullets.items[i].y; }
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(0, 0, FRAME_W, FRAME_H);
        ctx.save();
        ctx.translate(ARENA_X, 0);
        drawRoom(ctx, sim.roomGrid, sim.doorsOpen, Date.now(), sim.dungeon.rooms[sim.roomId].doors, sim.dungeon.rooms[sim.roomId].type);
        drawSigils(ctx, sim.sigils, Date.now());
        drawEnemies(ctx, sim.enemies, Date.now());
        drawPickups(ctx, sim.pickups, sim.lures, Date.now());
        drawScarf(ctx, sim.scarf, sim.player.x, sim.player.y, sim.player.charms, sim.player.grazeFlashTicks);
        drawBullets(ctx, sim.bullets, px, py, 1, sim.tick);
        drawBullets(ctx, sim.enemyBullets, ex, ey, 1, sim.tick);
        drawCat(ctx, sim.player.x, sim.player.y, angleFromQuantum(sim.player.aim), Math.hypot(sim.player.vx, sim.player.vy), sim.player.demonFaceTicks, Date.now());
        ctx.restore();
        drawFrameUi(ctx, sim, {
          mode: started ? (sim.phase === 'victory' ? 'victory' : sim.phase === 'dead' ? 'dead' : 'game') : 'title',
          moveActive: input.moveX !== 0 || input.moveY !== 0,
          moveKnobX: input.moveX / 127 * 34,
          moveKnobY: input.moveY / 127 * 34,
          fireDir: input.fire ? (input.aim === 0 ? 0 : input.aim === 256 ? 1 : input.aim === 512 ? 2 : 3) : -1,
          selectedSlot,
          muted: false,
          showcaseOpen: false,
          portraitMood: sim.player.statuses.some((status) => status.id === 'frenzy' && status.ticksLeft > 0) ? 'frenzy' : sim.player.iframes > 45 ? 'scared' : sim.player.demonFaceTicks > 0 ? 'demon' : 'normal',
          statsText: `${sim.tick}`,
          resultText: '',
        }, Date.now());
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
