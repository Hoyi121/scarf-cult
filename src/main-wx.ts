import { computeFrameTransform, createWxAdapter, viewportPointToFrame, type ViewportInfo, type WxApi } from './platform/adapter';
import { ZONES } from './platform/canvas-controls';
import { applyPipeline, createSim, inputFrame, SIM_DT, step, type InputFrame } from './sim/index';
import { STARTER_CLASSES } from './data/classes';
import { createWxStorage } from './platform/storage';
import { ACHIEVEMENTS, completeRun, evaluateAchievements, loadMeta, noteCharms, saveMeta } from './platform/progress';
import { angleFromQuantum } from './sim/math/trig';
import { dailySeed } from './platform/seed';
import { FRAME_H, FRAME_W } from './data/tuning';
import { PAL } from './data/palette';
import { ARENA_X, ENEMY_BULLET_CAP, PLAYER_BULLET_CAP } from './data/tuning';
import { drawBullets } from './render/bullets';
import { drawCat } from './render/cat';
import { drawFrameUi } from './render/frame';
import { drawEnemies, drawPickups, drawRoom, drawSigils, drawTurrets } from './render/room';
import { drawScarf } from './render/scarf';

export interface WxHarness {
  sim: ReturnType<typeof createSim>;
  input: InputFrame;
  stepLogic(ticks: number): void;
  touch(x: number, y: number, id?: number): void;
  debug(): { unlocked: boolean; open: boolean };
}

declare global {
  var __SCARF_WX_TEST__: WxHarness | undefined;
}

let bootedApi: WxApi | undefined;

export function bootWx(apiOverride?: WxApi): WxHarness | null {
  const wxApi = apiOverride ?? globalThis.wx;
  if (wxApi === undefined) return null;
  if (bootedApi === wxApi && globalThis.__SCARF_WX_TEST__ !== undefined) return globalThis.__SCARF_WX_TEST__;
  try {
    wxApi.showShareMenu?.({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
    wxApi.onShareAppMessage?.(() => ({ title: '快帮我的诅咒小猫救回蠢铲屎官！' }));
  } catch {
    // 分享能力不可用时保持游戏可启动。
  }
  const adapter = createWxAdapter(wxApi);
  const canvas = adapter.createCanvas() as { width: number; height: number; getContext(type: '2d'): CanvasRenderingContext2D | null };
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const storage = createWxStorage(wxApi);
  const meta = loadMeta(storage);
  let selectedClassIndex = 0;
  let codexOpen = false;
  let runCompleted = false;
  let achievementText = '';
  let achievementMs = 0;
  let debugUnlocked = false;
  let debugOpen = false;
  const secretTapTimes: number[] = [];
  let currentDailyKey: string | null = null;
  let sim = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[0].id }, 20261205);
  const input = inputFrame() as { -readonly [K in keyof InputFrame]: InputFrame[K] };
  let started = false;
  let selectedSlot = -1;
  let moveTouchId = -1;
  let fireTouchId = -1;
  function updateMove(x: number, y: number): void {
    input.moveX = Math.max(-127, Math.min(127, Math.round((x - 56) / 34 * 127)));
    input.moveY = Math.max(-127, Math.min(127, Math.round((y - 230) / 34 * 127)));
  }
  function updateFire(x: number, y: number): void {
    input.fire = true;
    input.autoAim = false;
    const dx = x - 552;
    const dy = y - 238;
    input.aim = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 0 : 512) : (dy >= 0 ? 256 : 768);
  }
  function resetRun(seed: number): void {
    sim = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[selectedClassIndex].id }, seed);
    runCompleted = false;
    codexOpen = false;
    noteCharms(meta, sim.player.charms);
    saveMeta(storage, meta);
    input.moveX = 0;
    input.moveY = 0;
    input.aim = 0;
    input.autoAim = true;
    input.fire = false;
    input.item = 0;
    input.interact = false;
    input.swapA = -1;
    input.swapB = -1;
    input.draft = 0;
    selectedSlot = -1;
    moveTouchId = -1;
    fireTouchId = -1;
    harness.sim = sim;
  }
  function drawWxDebug(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(136, 48, 336, 92);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(136.5, 48.5, 335, 91);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('临时调试抽屉', 304, 66);
    ctx.font = '700 10px system-ui, sans-serif';
    for (const [x, label] of [[154, '满配'], [234, '治愈'], [314, '关闭']] as const) {
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(x, 88, 66, 28);
      ctx.strokeStyle = PAL.BONE;
      ctx.strokeRect(x + 0.5, 88.5, 65, 27);
      ctx.fillStyle = PAL.BONE;
      ctx.fillText(label, x + 33, 106);
    }
  }
  function handleWxDebugTouch(x: number, y: number): boolean {
    if (!debugOpen) return false;
    if (x >= 154 && x <= 220 && y >= 88 && y <= 116) {
      applyPipeline(sim, ['mimic_stitch', 'gravity_knot', 'static_fur', 'bone_dice', 'mirror_yarn', 'heavy_yarn']);
      sim.player.openSlots = 6;
    } else if (x >= 234 && x <= 300 && y >= 88 && y <= 116) {
      sim.player.hp = sim.player.maxHp;
    } else if (x >= 314 && x <= 380 && y >= 88 && y <= 116) {
      debugOpen = false;
    }
    return true;
  }
  function startLoopPlus(): void {
    if (sim.phase !== 'victory') return;
    const previous = sim;
    const next = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[selectedClassIndex].id, loopCount: previous.loopCount + 1 }, sim.seed);
    next.player.openSlots = previous.player.openSlots;
    next.player.maxHp = previous.player.maxHp;
    next.player.hp = previous.player.maxHp;
    next.items.can = previous.items.can;
    next.items.catnip = previous.items.catnip;
    for (let i = 0; i < 6; i += 1) next.player.slotTiers[i] = previous.player.slotTiers[i];
    applyPipeline(next, Array.from(previous.player.charms));
    sim = next;
    currentDailyKey = null;
    runCompleted = false;
    harness.sim = sim;
  }
  function updateProgress(runAlreadyCompleted = false): void {
    let dirty = noteCharms(meta, sim.player.charms);
    const unlocked = evaluateAchievements(meta, { grazes: meta.totalGrazes + (runAlreadyCompleted ? 0 : sim.counters.grazes), floor: sim.floor, loopCount: sim.loopCount });
    if (unlocked.length > 0) {
      achievementText = `成就解锁：${ACHIEVEMENTS.find((entry) => entry.id === unlocked[0])?.name ?? unlocked[0]}`;
      achievementMs = 2200;
      dirty = true;
    }
    if (dirty) saveMeta(storage, meta);
  }
  const px = new Float64Array(PLAYER_BULLET_CAP);
  const py = new Float64Array(PLAYER_BULLET_CAP);
  const ex = new Float64Array(ENEMY_BULLET_CAP);
  const ey = new Float64Array(ENEMY_BULLET_CAP);
  const harness: WxHarness = {
    sim,
    input,
    stepLogic(ticks: number): void {
      for (let i = 0; i < ticks; i += 1) {
        step(sim, input, SIM_DT);
        input.item = 0; input.interact = false; input.swapA = -1; input.swapB = -1; input.draft = 0;
      }
      updateProgress(runCompleted);
      if (!runCompleted && sim.phase !== 'playing') {
        completeRun(meta, { victory: sim.phase === 'victory', ticks: sim.tick, grazes: sim.counters.grazes, loopCount: sim.loopCount, dailyKey: currentDailyKey });
        saveMeta(storage, meta);
        runCompleted = true;
      }
    },
    debug(): { unlocked: boolean; open: boolean } {
      return { unlocked: debugUnlocked, open: debugOpen };
    },
    touch(x: number, y: number, id = 1): void {
      if (!started) {
        const dx = x - 304;
        const dy = y - 105;
        if (dx * dx + dy * dy <= 55 * 55) {
          const now = Date.now();
          while (secretTapTimes.length > 0 && now - secretTapTimes[0] > 3000) secretTapTimes.shift();
          secretTapTimes.push(now);
          if (secretTapTimes.length >= 5) {
            debugUnlocked = true;
            debugOpen = true;
            secretTapTimes.length = 0;
          }
        }
        if (debugOpen && handleWxDebugTouch(x, y)) return;
        if (x >= 532 && x <= 596 && y >= 6 && y <= 26) codexOpen = !codexOpen;
        else if (x >= 204 && x <= 300 && y >= 178 && y <= 206) {
          currentDailyKey = null;
          resetRun((Date.now() ^ 0x9e3779b9) >>> 0);
          started = true;
        } else if (x >= 308 && x <= 404 && y >= 178 && y <= 206) {
          const daily = dailySeed();
          currentDailyKey = String(daily);
          resetRun(daily);
          started = true;
        } else if (y >= 128 && y <= 170) {
          if (x >= 79 && x <= 219) selectedClassIndex = 0;
          else if (x >= 234 && x <= 374) selectedClassIndex = 1;
          else if (x >= 389 && x <= 529) selectedClassIndex = 2;
        }
        return;
      }
      if ((sim.phase === 'victory' || sim.phase === 'dead') && y >= 178 && y <= 206) {
        if (x >= 204 && x <= 300) { currentDailyKey = null; resetRun((Date.now() ^ 0x9e3779b9) >>> 0); }
        else if (x >= 308 && x <= 404) { const daily = dailySeed(); currentDailyKey = String(daily); resetRun(daily); }
        else if (sim.phase === 'victory' && x >= 412 && x <= 508) startLoopPlus();
        return;
      }
      if (debugOpen && handleWxDebugTouch(x, y)) return;
      if (debugUnlocked && x >= 548 && x <= 590 && y >= 4 && y <= 20) {
        debugOpen = !debugOpen;
        return;
      }
      if (id === moveTouchId) {
        updateMove(x, y);
        return;
      }
      if (id === fireTouchId) {
        updateFire(x, y);
        return;
      }
      if (sim.draft.open) {
        for (let card = 0; card < 3; card += 1) {
          const zone = ZONES.draftCards[card];
          const lockX = zone.x + zone.w - ZONES.draftLockSize - 2;
          if (x >= lockX - 4 && x <= lockX + 20 && y >= zone.y - 2 && y <= zone.y + 22) {
            input.draft = 6 + card;
            return;
          }
          if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
            input.draft = 1 + card;
            return;
          }
        }
        if (x >= ZONES.draftReroll.x && x <= ZONES.draftReroll.x + ZONES.draftReroll.w && y >= ZONES.draftReroll.y && y <= ZONES.draftReroll.y + ZONES.draftReroll.h) {
          input.draft = 4;
          return;
        }
        if (x >= ZONES.draftSkip.x && x <= ZONES.draftSkip.x + ZONES.draftSkip.w && y >= ZONES.draftSkip.y && y <= ZONES.draftSkip.y + ZONES.draftSkip.h) {
          input.draft = 5;
          return;
        }
      } else if (sim.casino.open || sim.casino.rollTicks > 0) {
        for (const btn of ZONES.casinoButtons) {
          if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
            input.draft = btn.cmd;
            return;
          }
        }
        if (sim.casino.rollTicks > 0 && x >= ZONES.casinoModal.x && x <= ZONES.casinoModal.x + ZONES.casinoModal.w && y >= ZONES.casinoModal.y && y <= ZONES.casinoModal.y + ZONES.casinoModal.h) {
          input.draft = 1;
          return;
        }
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
      if (x >= 0 && x < 112 && y >= 0 && y <= FRAME_H && moveTouchId < 0) {
        moveTouchId = id;
        updateMove(x, y);
      } else if (x <= FRAME_W && x > 496 && y > 188 && y <= FRAME_H && fireTouchId < 0) {
        fireTouchId = id;
        updateFire(x, y);
      }
    },
  };
  let pendingItem: { id: number; kind: 1 | 2; at: number } | null = null;
  const viewport: ViewportInfo = adapter.viewport?.() ?? {
    width: FRAME_W,
    height: FRAME_H,
    safeArea: { left: 0, right: 0, top: 0, bottom: 0 },
  };
  const frameTransform = computeFrameTransform(viewport, FRAME_W, FRAME_H);
  function framePoint(x: number, y: number): { x: number; y: number } {
    return viewportPointToFrame(x, y, viewport, frameTransform, FRAME_W, FRAME_H);
  }
  adapter.onTouchStart((rawX, rawY, id) => {
    const p = framePoint(rawX, rawY);
    if (started && p.y >= 164 && p.y <= 186 && p.x >= 506 && p.x <= 580) {
      pendingItem = { id, kind: p.x < 546 ? 1 : 2, at: Date.now() };
      return;
    }
    harness.touch(p.x, p.y, id);
  });
  adapter.onTouchMove((rawX, rawY, id) => {
    if (pendingItem !== null && pendingItem.id === id) return;
    if (id !== moveTouchId && id !== fireTouchId) return;
    const p = framePoint(rawX, rawY);
    harness.touch(p.x, p.y, id);
  });
  adapter.onTouchEnd((_x, _y, id) => {
    if (pendingItem !== null && pendingItem.id === id) {
      input.item = pendingItem.kind === 1 && Date.now() - pendingItem.at >= 350 ? 3 : pendingItem.kind;
      pendingItem = null;
      return;
    }
    if (id === moveTouchId) {
      moveTouchId = -1;
      input.moveX = 0;
      input.moveY = 0;
    }
    if (id === fireTouchId) {
      fireTouchId = -1;
      input.fire = false;
      input.autoAim = true;
    }
  });
  globalThis.__SCARF_WX_TEST__ = harness;
  bootedApi = wxApi;
  const ctx = canvas.getContext('2d');
  if (ctx !== null && typeof ctx.fillRect === 'function') {
    ctx.imageSmoothingEnabled = false;
    const render = (): void => {
      try {
        if (started) harness.stepLogic(1);
        for (let i = 0; i < sim.bullets.items.length; i += 1) { px[i] = sim.bullets.items[i].x; py[i] = sim.bullets.items[i].y; }
        for (let i = 0; i < sim.enemyBullets.items.length; i += 1) { ex[i] = sim.enemyBullets.items[i].x; ey[i] = sim.enemyBullets.items[i].y; }
        if (typeof ctx.setTransform === 'function') ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(0, 0, FRAME_W, FRAME_H);
        ctx.save();
        ctx.translate(frameTransform.offsetX, frameTransform.offsetY);
        ctx.scale(frameTransform.scale, frameTransform.scale);
        ctx.save();
        ctx.translate(ARENA_X, 0);
        drawRoom(ctx, sim.roomGrid, sim.doorsOpen, Date.now(), sim.dungeon.rooms[sim.roomId].doors, sim.dungeon.rooms[sim.roomId].type, sim.floor);
        if (sim.trapdoorOpen && sim.roomId === sim.dungeon.bossId) {
          ctx.fillStyle = PAL.INK;
          ctx.fillRect(166, 120, 52, 42);
          ctx.strokeStyle = PAL.GOLD;
          ctx.lineWidth = 3;
          ctx.strokeRect(168.5, 122.5, 47, 37);
        }
        drawTurrets(ctx, sim.turrets, Date.now());
        drawSigils(ctx, sim.sigils, Date.now());
        drawEnemies(ctx, sim.enemies, Date.now());
        drawPickups(ctx, sim.pickups, sim.lures, Date.now());
        drawScarf(ctx, sim.scarf, sim.player.x, sim.player.y, sim.player.charms, sim.player.grazeFlashTicks);
        drawBullets(ctx, sim.bullets, px, py, 1, sim.tick);
        drawBullets(ctx, sim.enemyBullets, ex, ey, 1, sim.tick);
        drawCat(ctx, sim.player.x, sim.player.y, angleFromQuantum(sim.player.aim), Math.hypot(sim.player.vx, sim.player.vy), sim.player.demonFaceTicks, Date.now(), sim.player.iframes);
        ctx.restore();
        if (achievementMs > 0) achievementMs = Math.max(0, achievementMs - 16.67);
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
          titleSubtitle: 'SCARF.CAT',
          controlsHint: '左侧轮盘移动 · 右侧四向按键攻击',
          starterClassIndex: selectedClassIndex,
          codexOpen,
          codexIds: meta.codex,
          achievementText: achievementMs > 0 ? achievementText : '',
          hideDebug: !debugUnlocked,
        }, Date.now());
        if (debugOpen) drawWxDebug(ctx);
        ctx.restore();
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
