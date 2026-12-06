import { SfxPlayer } from '../audio/sfx';
import { PAL } from '../data/palette';
import { createInputController } from './input';
import { createFixedLoop } from './loop';
import { dailySeed, randomSeed } from './seed';
import { isPausedForEnvironment, isPortraitViewport } from './visibility';
import { createRenderer } from '../render/canvas';
import { applyPipeline, createSim, hash, SIM_DT, snapshot, step, type InputFrame } from '../sim/index';
import { releaseEnemy, spawnEnemy } from '../sim/enemies/pool';
import type { CharmId } from '../sim/pipeline/types';
import { createTitleOverlay, type SeedChoice } from '../ui/title';
import { createSidebars } from '../ui/sidebars';
import { createShowcaseBar } from '../ui/showcase';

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
  enemyBullets(): number;
  maxLiveBullets(): number;
  sigils(): number;
  enemies(): number;
  grazeChargeTicks(): number;
  charms(): readonly (CharmId | null)[];
  setPipeline(slots: readonly CharmId[]): void;
  resetTargets(): void;
  killPlayer(): void;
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

  function paddedSlots(slots: readonly CharmId[]): (CharmId | null)[] {
    const padded: (CharmId | null)[] = [null, null, null, null, null, null];
    for (let i = 0; i < slots.length && i < 6; i += 1) padded[i] = slots[i];
    return padded;
  }

  let targetsEnabled = true;
  function removeTargetDummies(): void {
    const remove: number[] = [];
    let index = sim.enemies.liveHead;
    while (index >= 0) {
      const enemy = sim.enemies.items[index];
      if (enemy.kind !== 'candle') remove.push(index);
      index = enemy.nextLive;
    }
    for (const poolIndex of remove) releaseEnemy(sim.enemies, sim.enemies.items[poolIndex]);
  }
  function spawnTargetDummies(): void {
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_turret', x: 320, y: 72, hp: 60, radius: 9, tick: sim.tick });
    sim.nextEntityId += 1;
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'gray_rat', x: 88, y: 224, hp: 40, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
  }
  function resetTargetDummies(): void {
    removeTargetDummies();
    targetsEnabled = true;
    spawnTargetDummies();
  }

  const showcase = createShowcaseBar(root, {
    applyPreset(slots: readonly CharmId[]): void {
      applyPipeline(sim, paddedSlots(slots));
    },
    resetTargets(): void {
      resetTargetDummies();
    },
    toggleTargets(): void {
      if (targetsEnabled) removeTargetDummies();
      else spawnTargetDummies();
      targetsEnabled = !targetsEnabled;
    },
    clearScarf(): void {
      applyPipeline(sim, [null, null, null, null, null, null]);
    },
    randomizeScarf(): void {
      const all: CharmId[] = ['cracked_bell', 'ricochet_claw', 'hairball_sac', 'soul_collar', 'twin_button', 'blood_fang', 'heavy_yarn', 'needle_pin', 'return_spool', 'orbit_whisker', 'catnip_ember', 'pentagram_stamp'];
      const slots: CharmId[] = [];
      while (slots.length < 4) {
        const pick = all[Math.floor(Math.random() * all.length)];
        if (!slots.includes(pick)) slots.push(pick);
      }
      applyPipeline(sim, paddedSlots(slots));
    },
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'F9') {
      event.preventDefault();
      showcase.toggle();
    }
  });

  function startGame(choice: SeedChoice): void {
    seed = choice === 'daily' ? dailySeed() : randomSeed();
    sim = createSim({ mode: 'run', startCharms: [] }, seed);
    targetsEnabled = true;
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
      if (sim.phase === 'dead' && !title.visible()) title.show();
      const arenaWidth = rect.width;
      const sideWidth = Math.max(0, (window.innerWidth - arenaWidth) / 2);
      sidebars.resize(sideWidth, sideWidth);
      sidebars.setSlots(sim.player.charms, sim.player.openSlots);
      sidebars.setPortraitMood(sim.player.iframes > 45 ? 'scared' : sim.player.demonFaceTicks > 0 ? 'demon' : 'normal');
      sidebars.setGrazeCharge(sim.player.grazeChargeTicks > 0);
      showcase.setStats(dtMs > 0 ? 1000 / dtMs : 60, sim.bullets.liveCount, sim.enemyBullets.liveCount);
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
      enemyBullets(): number {
        return sim.enemyBullets.liveCount;
      },
      maxLiveBullets(): number {
        return sim.counters.maxLiveBullets;
      },
      sigils(): number {
        return sim.sigils.length;
      },
      enemies(): number {
        return sim.enemies.liveCount;
      },
      grazeChargeTicks(): number {
        return sim.player.grazeChargeTicks;
      },
      charms(): readonly (CharmId | null)[] {
        return Array.from(sim.player.charms);
      },
      setPipeline(slots: readonly CharmId[]): void {
        applyPipeline(sim, paddedSlots(slots));
      },
      resetTargets(): void {
        resetTargetDummies();
      },
      killPlayer(): void {
        sim.player.hp = 0;
        sim.phase = 'dead';
      },
      muted(): boolean {
        return sfx.isMuted();
      },
    };
  }
}
