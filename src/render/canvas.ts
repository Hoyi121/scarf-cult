import { PAL } from '../data/palette';
import { ARENA_H, ARENA_W, PLAYER_BULLET_CAP, ENEMY_BULLET_CAP } from '../data/tuning';
import { EV_DEATH, EV_EXPIRE, EV_FIRE, EV_HIT } from '../sim/core/events';
import type { SimulationState } from '../sim/index';
import type { StickVisualState } from '../ui/sticks';
import { drawSticks } from '../ui/sticks';
import { drawBullets } from './bullets';
import { drawCat } from './cat';
import { clearFx, consumeSimEvents, createFxState, updateAndDrawFx, type FxState } from './fx';
import { drawHud } from './hud';
import { drawEnemies, drawRoom, drawSigils } from './room';
import { drawScarf } from './scarf';

export interface Renderer {
  readonly container: HTMLDivElement;
  readonly worldCanvas: HTMLCanvasElement;
  readonly fxCanvas: HTMLCanvasElement;
  readonly hudCanvas: HTMLCanvasElement;
  readonly scale: number;
  resize(): void;
  capturePrevious(sim: SimulationState): void;
  consumeEvents(sim: SimulationState): void;
  render(sim: SimulationState, alpha: number, dtMs: number, sticks: StickVisualState): void;
  reset(sim: SimulationState): void;
  setParticlesEnabled(enabled: boolean): void;
  readonly fxState: FxState;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.position = 'absolute';
  canvas.style.left = '0';
  canvas.style.top = '0';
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

  const stage = document.createElement('div');
  stage.style.position = 'absolute';
  stage.style.width = `${ARENA_W}px`;
  stage.style.height = `${ARENA_H}px`;

  const worldCanvas = makeCanvas(ARENA_W, ARENA_H);
  worldCanvas.dataset.testid = 'world-canvas';
  const fxCanvas = makeCanvas(ARENA_W, ARENA_H);
  fxCanvas.dataset.testid = 'fx-canvas';
  const hudCanvas = makeCanvas(ARENA_W, ARENA_H);
  hudCanvas.dataset.testid = 'hud-canvas';
  stage.append(worldCanvas, fxCanvas, hudCanvas);
  container.append(stage);
  root.append(container);

  const worldCtx = worldCanvas.getContext('2d');
  const fxCtx = fxCanvas.getContext('2d');
  const hudCtx = hudCanvas.getContext('2d');
  if (!worldCtx || !fxCtx || !hudCtx) throw new Error('Canvas 2D unavailable');
  worldCtx.imageSmoothingEnabled = false;
  fxCtx.imageSmoothingEnabled = false;
  hudCtx.imageSmoothingEnabled = false;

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
  let roomRendered = false;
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
    const sx = window.innerWidth / ARENA_W;
    const sy = window.innerHeight / ARENA_H;
    scale = Math.min(sx, sy);
    const cssW = ARENA_W * scale;
    const cssH = ARENA_H * scale;
    stage.style.width = `${cssW}px`;
    stage.style.height = `${cssH}px`;
    stage.style.left = `${Math.floor((window.innerWidth - cssW) / 2)}px`;
    stage.style.top = `${Math.floor((window.innerHeight - cssH) / 2)}px`;
    for (const canvas of [worldCanvas, fxCanvas, hudCanvas]) {
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    }
  }

  const renderer: Renderer = {
    container,
    worldCanvas,
    fxCanvas,
    hudCanvas,
    get scale() {
      return scale;
    },
    resize,
    capturePrevious(sim: SimulationState): void {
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
    },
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
          shakeTicks = Math.max(shakeTicks, ev.type === EV_DEATH ? 4 : 2);
        } else if (ev.type === EV_EXPIRE && ev.d === 1) {
          decalCtx.globalAlpha = 0.35;
          decalCtx.fillStyle = PAL.CRIMSON;
          decalCtx.fillRect(Math.round(ev.a) - 2, Math.round(ev.b) - 1, 4, 2);
          decalCtx.globalAlpha = 1;
        }
      }
      consumeSimEvents(fxState, sim.events);
    },
    render(sim: SimulationState, alpha: number, dtMs: number, sticks: StickVisualState): void {
      const x = prevPlayer.x + (sim.player.x - prevPlayer.x) * alpha;
      const y = prevPlayer.y + (sim.player.y - prevPlayer.y) * alpha;
      worldCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      fxCtx.clearRect(0, 0, ARENA_W, ARENA_H);
      hudCtx.clearRect(0, 0, ARENA_W, ARENA_H);

      if (!roomRendered) {
        drawRoom(roomCtx, sim.roomGrid);
        roomRendered = true;
      }
      worldCtx.drawImage(roomCanvas, 0, 0);
      worldCtx.drawImage(decalCanvas, 0, 0);
      drawSigils(worldCtx, sim.sigils, performance.now());
      drawEnemies(worldCtx, sim.enemies, performance.now());
      drawScarf(worldCtx, sim.scarf, x, y, sim.player.charms, sim.player.grazeFlashTicks);
      drawBullets(worldCtx, sim.bullets, prevBulletX, prevBulletY, alpha, sim.tick);
      drawBullets(worldCtx, sim.enemyBullets, prevEnemyBulletX, prevEnemyBulletY, alpha, sim.tick);
      const speed = Math.sqrt(sim.player.vx * sim.player.vx + sim.player.vy * sim.player.vy);
      drawCat(worldCtx, x, y, sim.player.aim, speed, sim.player.demonFaceTicks, performance.now());
      if (shakeTicks > 0) {
        const amount = shakeTicks >= 4 ? 1.4 : 0.7;
        stage.style.transform = `translate(${Math.round(Math.sin(performance.now() / 17) * amount)}px, ${Math.round(Math.cos(performance.now() / 19) * amount)}px)`;
        shakeTicks -= 1;
      } else {
        stage.style.transform = '';
      }
      worldCtx.drawImage(vignetteCanvas, 0, 0);
      updateAndDrawFx(fxCtx, fxState, dtMs);
      drawHud(hudCtx, sim.player);
      const rect = stage.getBoundingClientRect();
      drawSticks(
        hudCtx,
        sticks,
        (clientX) => (clientX - rect.left) / scale,
        (clientY) => (clientY - rect.top) / scale,
      );
    },
    reset(sim: SimulationState): void {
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
      clearFx(fxState);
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
