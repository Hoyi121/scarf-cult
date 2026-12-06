import { PAL } from '../data/palette';
import { ARENA_H, ARENA_W, ARENA_X, ARENA_Y, ENEMY_BULLET_CAP, FRAME_H, FRAME_W, PLAYER_BULLET_CAP } from '../data/tuning';
import { EV_DEATH, EV_EXPIRE, EV_FIRE, EV_HIT, EV_PLAYER_HIT } from '../sim/core/events';
import type { SimulationState } from '../sim/index';
import { angleFromQuantum } from '../sim/math/trig';
import { drawBullets } from './bullets';
import { drawCat } from './cat';
import { drawAwakenAura } from './frame';
import { drawFrameUi, type FrameUiState } from './frame';
import { clearFx, consumeSimEvents, createFxState, updateAndDrawFx, type FxState } from './fx';
import { drawCasinoMachine, drawEnemies, drawPickups, drawRoom, drawSigils, drawTurrets } from './room';
import { drawScarf } from './scarf';
import { spriteAtlasVersion } from './spriteLoader';

export interface Renderer {
  readonly container: HTMLDivElement;
  readonly worldCanvas: HTMLCanvasElement;
  readonly scale: number;
  resize(): void;
  capturePrevious(sim: SimulationState): void;
  consumeEvents(sim: SimulationState): void;
  render(sim: SimulationState, alpha: number, dtMs: number, view: FrameUiState): void;
  reset(sim: SimulationState): void;
  setParticlesEnabled(enabled: boolean): void;
  readonly fxState: FxState;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.imageRendering = 'pixelated';
  return canvas;
}


function drawCandleGlows(ctx: CanvasRenderingContext2D, now: number): void {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const positions = [[24, 29], [ARENA_W - 24, 29], [24, ARENA_H - 13], [ARENA_W - 24, ARENA_H - 13]] as const;
  for (let i = 0; i < positions.length; i += 1) {
    const [x, y] = positions[i];
    const breathe = 1 + Math.sin(now / 520 + i * 1.7) * 0.08;
    const bands = [
      [25 * breathe, 15 * breathe, 4 / 64],
      [15 * breathe, 8 * breathe, 6 / 64],
    ] as const;
    ctx.fillStyle = PAL.GOLD;
    for (const [outer, inner, alpha] of bands) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, outer, 0, Math.PI * 2);
      ctx.arc(x, y, inner, 0, Math.PI * 2, true);
      ctx.fill('evenodd');
    }
    ctx.globalAlpha = 8 / 64;
    ctx.fillStyle = PAL.CRIMSON;
    ctx.beginPath();
    ctx.arc(x, y, 8 * breathe, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function createRenderer(root: HTMLElement): Renderer {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.inset = '0';
  container.style.overflow = 'hidden';
  container.style.background = PAL.INK;
  container.style.touchAction = 'none';
  container.style.userSelect = 'none';
  container.style.webkitUserSelect = 'none';

  const worldCanvas = makeCanvas(FRAME_W, FRAME_H);
  worldCanvas.dataset.testid = 'world-canvas';
  worldCanvas.style.position = 'absolute';
  container.append(worldCanvas);
  root.append(container);

  const frameCtx = worldCanvas.getContext('2d');
  if (!frameCtx) throw new Error('Canvas 2D unavailable');
  frameCtx.imageSmoothingEnabled = false;

  const arenaCanvas = document.createElement('canvas');
  arenaCanvas.width = ARENA_W;
  arenaCanvas.height = ARENA_H;
  const arenaCtx = arenaCanvas.getContext('2d');
  if (!arenaCtx) throw new Error('Canvas 2D unavailable');
  arenaCtx.imageSmoothingEnabled = false;

  let scale = 1;
  const prevPlayer = { x: 0, y: 0 };
  const prevBulletX = new Float64Array(PLAYER_BULLET_CAP);
  const prevBulletY = new Float64Array(PLAYER_BULLET_CAP);
  const prevEnemyBulletX = new Float64Array(ENEMY_BULLET_CAP);
  const prevEnemyBulletY = new Float64Array(ENEMY_BULLET_CAP);
  const fxState = createFxState();
  let shakeTicks = 0;
  const decalCanvas = document.createElement('canvas');
  decalCanvas.width = ARENA_W;
  decalCanvas.height = ARENA_H;
  const decalCtx = decalCanvas.getContext('2d');
  if (!decalCtx) throw new Error('Canvas 2D unavailable');
  decalCtx.imageSmoothingEnabled = false;
  const roomCanvas = document.createElement('canvas');
  roomCanvas.width = ARENA_W;
  roomCanvas.height = ARENA_H;
  const roomCtx = roomCanvas.getContext('2d');
  if (!roomCtx) throw new Error('Canvas 2D unavailable');
  roomCtx.imageSmoothingEnabled = false;
  let baseDirty = true;
  let lastSpriteVersion = -1;
  let lastRoomId = -1;
  let roomTransitionMs = 0;
  let bossIntroMs = 0;
  let introRoomKey = -1;
  const vignetteCanvas = document.createElement('canvas');
  vignetteCanvas.width = ARENA_W;
  vignetteCanvas.height = ARENA_H;
  const vignetteCtx = vignetteCanvas.getContext('2d');
  if (!vignetteCtx) throw new Error('Canvas 2D unavailable');
  const gradient = vignetteCtx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.32, ARENA_W / 2, ARENA_H / 2, ARENA_H * 0.78);
  gradient.addColorStop(0, 'rgba(20,16,19,0)');
  gradient.addColorStop(1, 'rgba(20,16,19,0.45)');
  vignetteCtx.fillStyle = gradient;
  vignetteCtx.fillRect(0, 0, ARENA_W, ARENA_H);

  function resize(): void {
    const sx = window.innerWidth / FRAME_W;
    const sy = window.innerHeight / FRAME_H;
    scale = Math.min(sx, sy);
    const cssW = FRAME_W * scale;
    const cssH = FRAME_H * scale;
    worldCanvas.style.width = `${cssW}px`;
    worldCanvas.style.height = `${cssH}px`;
    worldCanvas.style.left = `${Math.floor((window.innerWidth - cssW) / 2)}px`;
    worldCanvas.style.top = `${Math.floor((window.innerHeight - cssH) / 2)}px`;
  }

  function capturePrevious(sim: SimulationState): void {
    prevPlayer.x = sim.player.x;
    prevPlayer.y = sim.player.y;
    for (let i = 0; i < sim.bullets.items.length; i += 1) {
      prevBulletX[i] = sim.bullets.items[i].x;
      prevBulletY[i] = sim.bullets.items[i].y;
    }
    for (let i = 0; i < sim.enemyBullets.items.length; i += 1) {
      prevEnemyBulletX[i] = sim.enemyBullets.items[i].x;
      prevEnemyBulletY[i] = sim.enemyBullets.items[i].y;
    }
  }

  const renderer: Renderer = {
    container,
    worldCanvas,
    get scale() {
      return scale;
    },
    resize,
    capturePrevious,
    consumeEvents(sim: SimulationState): void {
      for (let i = 0; i < sim.events.count; i += 1) {
        const ev = sim.events.items[i];
        if (ev.type === EV_FIRE) shakeTicks = Math.max(shakeTicks, 2);
        if (ev.type === EV_HIT || ev.type === EV_PLAYER_HIT || ev.type === EV_DEATH) {
          const dx = Math.round(ev.a);
          const dy = Math.round(ev.b);
          if (ev.type === EV_DEATH) {
            decalCtx.globalAlpha = 0.34;
            decalCtx.fillStyle = PAL.INK;
            decalCtx.beginPath();
            decalCtx.ellipse(dx, dy + 3, 9, 4, 0, 0, Math.PI * 2);
            decalCtx.fill();
            decalCtx.globalAlpha = 0.62;
            decalCtx.fillStyle = PAL.DUSK;
            for (let shard = 0; shard < 5; shard += 1) {
              const sx = dx + Math.round(Math.sin(ev.a * 0.37 + shard * 2.1) * 8);
              const sy = dy + Math.round(Math.cos(ev.b * 0.29 + shard * 1.7) * 5);
              decalCtx.fillRect(sx, sy, shard % 2 === 0 ? 3 : 2, 1);
            }
          } else {
            decalCtx.globalAlpha = 0.55;
            if (ev.type === EV_PLAYER_HIT) decalCtx.fillStyle = PAL.CRIMSON;
            else decalCtx.fillStyle = PAL.GOLD;
            decalCtx.fillRect(dx - 2, dy - 1, 5, 3);
            decalCtx.fillRect(dx + 3, dy + 2, 2, 2);
          }
          decalCtx.globalAlpha = 1;
          baseDirty = true;
          shakeTicks = Math.max(shakeTicks, ev.type === EV_DEATH || ev.type === EV_PLAYER_HIT ? 4 : 2);
        } else if (ev.type === EV_EXPIRE && ev.d === 1) {
          decalCtx.globalAlpha = 0.35;
          decalCtx.fillStyle = PAL.CRIMSON;
          decalCtx.fillRect(Math.round(ev.a) - 2, Math.round(ev.b) - 1, 4, 2);
          decalCtx.globalAlpha = 1;
          baseDirty = true;
        }
      }
      consumeSimEvents(fxState, sim.events);
    },
    render(sim: SimulationState, alpha: number, dtMs: number, view: FrameUiState): void {
      const now = performance.now();
      const x = prevPlayer.x + (sim.player.x - prevPlayer.x) * alpha;
      const y = prevPlayer.y + (sim.player.y - prevPlayer.y) * alpha;
      if (sim.roomId !== lastRoomId) {
        baseDirty = true;
        if (lastRoomId >= 0) roomTransitionMs = 180;
        lastRoomId = sim.roomId;
      }
      const atlasVersion = spriteAtlasVersion();
      if (atlasVersion !== lastSpriteVersion) {
        lastSpriteVersion = atlasVersion;
        baseDirty = true;
      }
      const renderRoom = sim.dungeon.rooms[sim.roomId];
      if (renderRoom.type === 'boss' && !renderRoom.cleared && introRoomKey !== sim.roomId) {
        introRoomKey = sim.roomId;
        bossIntroMs = 1100;
      }
      if (view.skipIntro) bossIntroMs = 0;
      if (baseDirty) {
        drawRoom(roomCtx, sim.roomGrid, sim.doorsOpen, performance.now(), sim.dungeon.rooms[sim.roomId].doors, sim.dungeon.rooms[sim.roomId].type, sim.floor);
        roomCtx.drawImage(decalCanvas, 0, 0);
        baseDirty = false;
      }
      arenaCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      arenaCtx.drawImage(roomCanvas, 0, 0);
      if (sim.trapdoorOpen && sim.roomId === sim.dungeon.bossId) {
        const pulse = 1 + Math.sin(now / 150) * 0.15;
        arenaCtx.fillStyle = PAL.INK;
        arenaCtx.fillRect(166, 120, 52, 42);
        arenaCtx.strokeStyle = PAL.GOLD;
        arenaCtx.lineWidth = 3;
        arenaCtx.strokeRect(168.5, 122.5, 47, 37);
        arenaCtx.globalAlpha = 0.45;
        arenaCtx.fillStyle = PAL.GOLD;
        arenaCtx.beginPath();
        arenaCtx.ellipse(192, 141, 19 * pulse, 12 * pulse, 0, 0, Math.PI * 2);
        arenaCtx.fill();
        arenaCtx.globalAlpha = 1;
      }
      drawSigils(arenaCtx, sim.sigils, now);
      drawTurrets(arenaCtx, sim.turrets, now);
      drawEnemies(arenaCtx, sim.enemies, now);
      drawPickups(arenaCtx, sim.pickups, sim.lures, now);
      drawScarf(arenaCtx, sim.scarf, x, y, sim.player.charms, sim.player.grazeFlashTicks);
      drawBullets(arenaCtx, sim.bullets, prevBulletX, prevBulletY, alpha, sim.tick);
      drawBullets(arenaCtx, sim.enemyBullets, prevEnemyBulletX, prevEnemyBulletY, alpha, sim.tick);
      const speed = Math.sqrt(sim.player.vx * sim.player.vx + sim.player.vy * sim.player.vy);
      drawCat(arenaCtx, x, y, angleFromQuantum(sim.player.aim), speed, sim.player.demonFaceTicks, now, sim.player.iframes);
      if (sim.player.slotTiers.some((tier) => tier === 3)) drawAwakenAura(arenaCtx, x, y, 16, now);
      if (sim.player.statuses.some((status) => status.id === 'nausea' && status.ticksLeft > 0)) {
        arenaCtx.fillStyle = PAL.BONE;
        arenaCtx.beginPath();
        arenaCtx.arc(x + 12, y - 18, 7, 0, Math.PI * 2);
        arenaCtx.fill();
        arenaCtx.fillStyle = PAL.INK;
        arenaCtx.font = '900 10px system-ui, sans-serif';
        arenaCtx.textAlign = 'center';
        arenaCtx.fillText('?', x + 12, y - 14);
      }
      if (sim.player.statuses.some((status) => status.id === 'frenzy' && status.ticksLeft > 0)) {
        arenaCtx.globalAlpha = 0.18 + Math.sin(now / 90) * 0.06;
        arenaCtx.strokeStyle = PAL.CRIMSON;
        arenaCtx.lineWidth = 8;
        arenaCtx.strokeRect(4, 4, ARENA_W - 8, ARENA_H - 8);
        arenaCtx.globalAlpha = 1;
      }
      for (let i = 0; i < 13; i += 1) {
        const drift = now / (2600 + i * 137);
        const px = (i * 47 + Math.sin(drift + i) * 18 + ARENA_W) % ARENA_W;
        const py = (i * 31 + Math.cos(drift * 0.7 + i) * 12 + ARENA_H) % ARENA_H;
        arenaCtx.globalAlpha = 0.11 + (i % 3) * 0.025;
        if (i % 2 === 0) arenaCtx.fillStyle = PAL.GOLD;
        else arenaCtx.fillStyle = PAL.DUSK;
        arenaCtx.fillRect(px, py, 1.5, 1.5);
      }
      arenaCtx.globalAlpha = 1;
      drawCandleGlows(arenaCtx, now);
      arenaCtx.drawImage(vignetteCanvas, 0, 0);
      if (sim.player.hp <= 2 && sim.phase === 'playing') {
        arenaCtx.globalAlpha = 0.16 + Math.sin(now / 170) * 0.07;
        arenaCtx.strokeStyle = PAL.CRIMSON;
        arenaCtx.lineWidth = 18;
        arenaCtx.strokeRect(6, 6, ARENA_W - 12, ARENA_H - 12);
        arenaCtx.globalAlpha = 1;
      }
      if (renderRoom.type === 'altar') {
        const ex = 192;
        const ey = 74;
        const dx = x - ex;
        const dy = y - ey;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        arenaCtx.fillStyle = PAL.DUSK;
        arenaCtx.fillRect(ex - 16, ey - 10, 32, 20);
        arenaCtx.fillStyle = PAL.BONE;
        arenaCtx.fillRect(ex - 10, ey - 5, 20, 10);
        arenaCtx.fillStyle = PAL.CRIMSON;
        arenaCtx.fillRect(ex - 2 + (dx / dist) * 4, ey - 2 + (dy / dist) * 3, 4, 4);
      }
      updateAndDrawFx(arenaCtx, fxState, dtMs);
      const room = sim.dungeon.rooms[sim.roomId];
      if (room.type === 'altar') drawCasinoMachine(arenaCtx, 12 * 16, 56, now);
      if ((room.type === 'altar' || room.type === 'treasure') && !room.rewardTaken) {
        arenaCtx.fillStyle = PAL.INK;
        arenaCtx.globalAlpha = 0.82;
        arenaCtx.fillRect(58, 238, 268, 36);
        arenaCtx.globalAlpha = 1;
        arenaCtx.strokeStyle = PAL.GOLD;
        arenaCtx.strokeRect(58.5, 238.5, 267, 35);
        arenaCtx.fillStyle = PAL.BONE;
        arenaCtx.font = '700 10px system-ui, sans-serif';
        arenaCtx.textAlign = 'center';
        if (room.type === 'altar') {
          arenaCtx.fillText('毛线祭：站两侧献祭得饰物/槽位；上方摇摇机按键互动开赌', 192, 252);
          arenaCtx.fillText('下注：1 小赌 · 2 梭哈 · 5 收手', 192, 266);
        } else {
          arenaCtx.fillText('宝箱房：靠近宝箱按 F / 点击互动领取', 192, 258);
        }
      }

      frameCtx.fillStyle = PAL.INK;
      frameCtx.fillRect(0, 0, FRAME_W, FRAME_H);
      let shakeX = 0;
      let shakeY = 0;
      if (shakeTicks > 0) {
        const amount = shakeTicks >= 4 ? 1.4 : 0.7;
        shakeX = Math.round(Math.sin(now / 17) * amount);
        shakeY = Math.round(Math.cos(now / 19) * amount);
        shakeTicks -= 1;
      }
      let transitionX = 0;
      let transitionY = 0;
      if (roomTransitionMs > 0) {
        roomTransitionMs = Math.max(0, roomTransitionMs - dtMs);
        const t = roomTransitionMs / 180;
        if (sim.player.y > ARENA_H * 0.62) transitionY = ARENA_H * t;
        else if (sim.player.y < ARENA_H * 0.38) transitionY = -ARENA_H * t;
        else if (sim.player.x > ARENA_W * 0.62) transitionX = ARENA_W * t;
        else transitionX = -ARENA_W * t;
      }
      frameCtx.drawImage(arenaCanvas, ARENA_X + shakeX + transitionX, ARENA_Y + shakeY + transitionY);
      if (sim.fallTransitionTicks > 0) {
        frameCtx.globalAlpha = Math.min(1, sim.fallTransitionTicks / 8);
        frameCtx.fillStyle = PAL.INK;
        frameCtx.fillRect(ARENA_X, 0, 384, FRAME_H);
        frameCtx.fillStyle = PAL.GOLD;
        frameCtx.font = '900 13px system-ui, sans-serif';
        frameCtx.textAlign = 'center';
        frameCtx.fillText('坠入圣洁洗护圣殿', ARENA_X + 192, 144);
        frameCtx.globalAlpha = 1;
      }
      if (bossIntroMs > 0) {
        bossIntroMs = Math.max(0, bossIntroMs - dtMs);
        const t = 1 - bossIntroMs / 1100;
        const bar = Math.min(34, t * 90);
        frameCtx.fillStyle = PAL.INK;
        frameCtx.fillRect(0, 0, FRAME_W, bar);
        frameCtx.fillRect(0, FRAME_H - bar, FRAME_W, bar);
        if (bossIntroMs < 900) {
          frameCtx.globalAlpha = Math.min(1, (900 - bossIntroMs) / 140);
          frameCtx.fillStyle = PAL.CRIMSON;
          frameCtx.fillRect(176, 96, 256, 78);
          frameCtx.strokeStyle = PAL.GOLD;
          frameCtx.lineWidth = 3;
          frameCtx.strokeRect(180.5, 100.5, 247, 69);
          frameCtx.fillStyle = PAL.GOLD;
          frameCtx.font = '900 12px system-ui, sans-serif';
          frameCtx.textAlign = 'center';
          frameCtx.fillText(sim.floor === 2 ? '圣洁洗护圣殿终裁者' : '秘社禁忌造物', 304, 121);
          frameCtx.fillStyle = PAL.BONE;
          frameCtx.font = '900 18px system-ui, sans-serif';
          frameCtx.fillText(sim.floor === 2 ? '咔嚓圣手' : '暴食吸尘兽', 304, 146);
          frameCtx.fillStyle = PAL.DUSK;
          frameCtx.fillRect(214, 112, 32, 32);
          frameCtx.fillStyle = PAL.CRIMSON;
          frameCtx.fillRect(226, 122, 8, 8);
          frameCtx.globalAlpha = 1;
        }
      }
      drawFrameUi(frameCtx, sim, view, now);
    },
    reset(sim: SimulationState): void {
      capturePrevious(sim);
      clearFx(fxState);
      decalCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      baseDirty = true;
      lastRoomId = sim.roomId;
      roomTransitionMs = 0;
      bossIntroMs = 0;
      introRoomKey = -1;
    },
    setParticlesEnabled(enabled: boolean): void {
      fxState.enabled = enabled;
      if (!enabled) clearFx(fxState);
    },
    fxState,
  };

  resize();
  window.addEventListener('resize', resize);
  return renderer;
}
