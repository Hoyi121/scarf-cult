import { SfxPlayer } from '../audio/sfx';
import { PAL } from '../data/palette';
import { createInputController } from './input';
import { createFixedLoop } from './loop';
import { dailySeed, randomSeed } from './seed';
import { isPausedForEnvironment, isPortraitViewport } from './visibility';
import { createRenderer } from '../render/canvas';
import { createSim, hash, SIM_DT, snapshot, step, type InputFrame } from '../sim/index';
import { createTitleOverlay, type SeedChoice } from '../ui/title';
import { createSidebars } from '../ui/sidebars';

interface ScarfTestApi {
  readyMs(): number;
  tick(): number;
  input(): InputFrame;
  start(choice: SeedChoice): void;
  seed(): number;
  runReplay(seed: number, inputs: InputFrame[], includeSnapshots?: boolean): { finalHash: number; checkpoints: number[]; ticks: number; snapshots?: unknown[] };
  setParticlesEnabled(enabled: boolean): void;
  player(): { x: number; y: number; aim: number; demonFaceTicks: number };
  liveBullets(): number;
  muted(): boolean;
}

declare global {
  interface Window {
    __SCARF_READY_MS__?: number;
    __SCARF_TEST__?: ScarfTestApi;
  }
}

function installBaseStyles(): void {
  const style = document.createElement('style');
  style.textContent = `
    html, body, #app {
      margin: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${PAL.INK};
      touch-action: none;
      overscroll-behavior: none;
      user-select: none;
      -webkit-user-select: none;
    }
    * { box-sizing: border-box; }
  `;
  document.head.append(style);
}

function createOrientationOverlay(): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.dataset.testid = 'orientation-overlay';
  overlay.textContent = '请旋转到横屏';
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.zIndex = '15';
  overlay.style.display = 'none';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.background = PAL.INK;
  overlay.style.color = PAL.BONE;
  overlay.style.font = '700 22px system-ui, sans-serif';
  overlay.style.touchAction = 'none';
  document.body.append(overlay);
  return overlay;
}

function createMuteButton(sfx: SfxPlayer): HTMLButtonElement {
  const button = document.createElement('button');
  button.dataset.testid = 'mute-toggle';
  button.type = 'button';
  button.style.position = 'fixed';
  button.style.right = 'max(10px, env(safe-area-inset-right))';
  button.style.top = 'max(10px, env(safe-area-inset-top))';
  button.style.zIndex = '30';
  button.style.border = `1px solid ${PAL.BONE}`;
  button.style.background = PAL.DUSK;
  button.style.color = PAL.BONE;
  button.style.font = '700 12px system-ui, sans-serif';
  button.style.padding = '6px 8px';
  const update = (): void => {
    button.textContent = sfx.isMuted() ? '开声' : '静音';
  };
  button.addEventListener('click', () => {
    sfx.unlock();
    sfx.setMuted(!sfx.isMuted());
    update();
  });
  update();
  document.body.append(button);
  return button;
}

export function startApp(): void {
  installBaseStyles();
  const root = document.getElementById('app');
  if (!root) throw new Error('missing #app');

  const renderer = createRenderer(root);
  const sidebars = createSidebars(root);
  const input = createInputController(sidebars.controls);
  const sfx = new SfxPlayer();
  createMuteButton(sfx);
  const orientationOverlay = createOrientationOverlay();

  let seed = dailySeed();
  let sim = createSim({ mode: 'run', startCharms: [] }, seed);
  let started = false;
  renderer.reset(sim);

  function startGame(choice: SeedChoice): void {
    seed = choice === 'daily' ? dailySeed() : randomSeed();
    sim = createSim({ mode: 'run', startCharms: [] }, seed);
    renderer.reset(sim);
    started = true;
    sfx.unlock();
    title.hide();
  }

  const title = createTitleOverlay(startGame);
  document.body.append(title.element);

  const loop = createFixedLoop({
    step(): void {
      if (!started) return;
      renderer.capturePrevious(sim);
      const frame = input.poll();
      step(sim, frame, SIM_DT);
      input.endTick();
      renderer.consumeEvents(sim);
      sfx.consumeEvents(sim.events);
    },
    render(alpha: number, dtMs: number): void {
      const rect = renderer.worldCanvas.getBoundingClientRect();
      input.setPlayerScreenPosition(rect.left + sim.player.x * renderer.scale, rect.top + sim.player.y * renderer.scale);
      renderer.render(sim, alpha, dtMs, input.sticks);
      const arenaWidth = rect.width;
      const sideWidth = Math.max(0, (window.innerWidth - arenaWidth) / 2);
      sidebars.resize(sideWidth, sideWidth);
      sidebars.setSlots(sim.player.charms, sim.player.openSlots);
      sidebars.setPortraitMood(sim.player.iframes > 45 ? 'scared' : sim.player.demonFaceTicks > 0 ? 'demon' : 'normal');
      orientationOverlay.style.display = isPortraitViewport() ? 'flex' : 'none';
      if (window.__SCARF_READY_MS__ === undefined) {
        window.__SCARF_READY_MS__ = performance.now();
      }
    },
    isPaused(): boolean {
      return !started || isPausedForEnvironment();
    },
  });
  loop.start();

  if (new URLSearchParams(window.location.search).has('test')) {
    window.__SCARF_TEST__ = {
      readyMs(): number {
        return window.__SCARF_READY_MS__ ?? -1;
      },
      tick(): number {
        return sim.tick;
      },
      input(): InputFrame {
        return input.snapshot();
      },
      start(choice: SeedChoice): void {
        startGame(choice);
      },
      seed(): number {
        return seed;
      },
      runReplay(replaySeed: number, inputs: InputFrame[], includeSnapshots = false): { finalHash: number; checkpoints: number[]; ticks: number; snapshots?: unknown[] } {
        const replaySim = createSim({ mode: 'run', startCharms: [] }, replaySeed);
        const checkpoints: number[] = [];
        const snapshots: unknown[] = [];
        for (let i = 0; i < inputs.length; i += 1) {
          step(replaySim, inputs[i], SIM_DT);
          if ((i + 1) % 60 === 0) {
            checkpoints.push(hash(replaySim));
            if (includeSnapshots) snapshots.push(snapshot(replaySim));
          }
        }
        const result: { finalHash: number; checkpoints: number[]; ticks: number; snapshots?: unknown[] } = { finalHash: hash(replaySim), checkpoints, ticks: inputs.length };
        if (includeSnapshots) result.snapshots = snapshots;
        return result;
      },
      setParticlesEnabled(enabled: boolean): void {
        renderer.setParticlesEnabled(enabled);
      },
      player(): { x: number; y: number; aim: number; demonFaceTicks: number } {
        return {
          x: sim.player.x,
          y: sim.player.y,
          aim: sim.player.aim,
          demonFaceTicks: sim.player.demonFaceTicks,
        };
      },
      liveBullets(): number {
        return sim.bullets.liveCount;
      },
      muted(): boolean {
        return sfx.isMuted();
      },
    };
  }
}
