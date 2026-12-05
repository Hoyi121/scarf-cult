import { PAL } from '../data/palette';
import { ARENA_H, ARENA_W, ARENA_X, ARENA_Y, ENEMY_BULLET_CAP, FRAME_H, FRAME_W, PLAYER_BULLET_CAP } from '../data/tuning';
import { EV_DEATH, EV_EXPIRE, EV_FIRE, EV_HIT } from '../sim/core/events';
import type { SimulationState } from '../sim/index';
import { drawBullets } from './bullets';
import { drawCat } from './cat';
import { drawFrameUi, type FrameUiState } from './frame';
import { clearFx, consumeSimEvents, createFxState, updateAndDrawFx, type FxState } from './fx';
import { drawEnemies, drawPickups, drawRoom, drawSigils } from './room';
import { drawScarf } from './scarf';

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
  let lastRoomId = -1;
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
        if (ev.type === EV_HIT || ev.type === EV_DEATH) {
          decalCtx.globalAlpha = 0.55;
          if (ev.type === EV_DEATH) decalCtx.fillStyle = PAL.CRIMSON;
          else decalCtx.fillStyle = PAL.GOLD;
          decalCtx.fillRect(Math.round(ev.a) - 2, Math.round(ev.b) - 1, 5, 3);
          decalCtx.fillRect(Math.round(ev.a) + 3, Math.round(ev.b) + 2, 2, 2);
          decalCtx.globalAlpha = 1;
          baseDirty = true;
          shakeTicks = Math.max(shakeTicks, ev.type === EV_DEATH ? 4 : 2);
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
        lastRoomId = sim.roomId;
      }
      if (baseDirty) {
        drawRoom(roomCtx, sim.roomGrid, sim.doorsOpen);
        roomCtx.drawImage(decalCanvas, 0, 0);
        baseDirty = false;
      }
      arenaCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      arenaCtx.drawImage(roomCanvas, 0, 0);
      drawSigils(arenaCtx, sim.sigils, now);
      drawEnemies(arenaCtx, sim.enemies, now);
      drawPickups(arenaCtx, sim.pickups, sim.lures, now);
      drawScarf(arenaCtx, sim.scarf, x, y, sim.player.charms, sim.player.grazeFlashTicks);
      drawBullets(arenaCtx, sim.bullets, prevBulletX, prevBulletY, alpha, sim.tick);
      drawBullets(arenaCtx, sim.enemyBullets, prevEnemyBulletX, prevEnemyBulletY, alpha, sim.tick);
      const speed = Math.sqrt(sim.player.vx * sim.player.vx + sim.player.vy * sim.player.vy);
      drawCat(arenaCtx, x, y, sim.player.aim, speed, sim.player.demonFaceTicks, now);
      arenaCtx.drawImage(vignetteCanvas, 0, 0);
      updateAndDrawFx(arenaCtx, fxState, dtMs);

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
      frameCtx.drawImage(arenaCanvas, ARENA_X + shakeX, ARENA_Y + shakeY);
      drawFrameUi(frameCtx, sim, view, now);
    },
    reset(sim: SimulationState): void {
      capturePrevious(sim);
      clearFx(fxState);
      decalCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      baseDirty = true;
      lastRoomId = sim.roomId;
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
