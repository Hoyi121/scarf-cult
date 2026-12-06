import { SfxPlayer } from '../audio/sfx';
import { PAL } from '../data/palette';
import { ARENA_X } from '../data/tuning';
import { createCanvasControls } from './canvas-controls';
import { createInputController } from './input';
import { createFixedLoop } from './loop';
import { dailySeed, randomSeed } from './seed';
import { isPausedForEnvironment, isPortraitViewport } from './visibility';
import { createRenderer } from '../render/canvas';
import type { FrameUiState } from '../render/frame';
import { applyPipeline, createSim, hash, SIM_DT, snapshot, step, type InputFrame } from '../sim/index';
import { releaseEnemy, spawnEnemy } from '../sim/enemies/pool';
import { buildRoomGrid, setDoorsOpen } from '../sim/dungeon/rooms';
import { generateDungeon } from '../sim/dungeon/generate';
import { CHARM_DEFS } from '../sim/pipeline/compile';
import type { CharmId } from '../sim/pipeline/types';
import type { SeedChoice } from '../ui/title';
import { createShowcaseBar } from '../ui/showcase';
import { STARTER_CLASSES } from '../data/classes';
import { createWebStorage } from './storage';
import { completeRun, evaluateAchievements, loadMeta, noteCharms, saveMeta, ACHIEVEMENTS } from './progress';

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
  forceVictory(): void;
  summary(): { hp: number; maxHp: number; can: number; catnip: number; loopCount: number; floor: number; charms: readonly (CharmId | null)[] };
  meta(): unknown;
  openDraftNow(): void;
  addCoins(n: number): void;
  teleportCasino(): void;
  setAllTiers(tier: number): void;
  v3(): { coins: number; draftOpen: boolean; tier0: number; casinoOpen: boolean; casinoOutcome: number; spinsUsed: number; roomType: string; rollTicks: number; draftCards: readonly (string | null)[] };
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

export function startApp(): void {
  installBaseStyles();
  const root = document.getElementById('app');
  if (!root) throw new Error('missing #app');

  const renderer = createRenderer(root);
  const sfx = new SfxPlayer();
  const orientationOverlay = createOrientationOverlay();

  const storage = createWebStorage();
  const meta = loadMeta(storage);
  let seed = dailySeed();
  let selectedClassIndex = 0;
  let codexOpen = false;
  let sim = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[selectedClassIndex].id }, seed);
  let started = false;
  let runDailyKey: string | null = null;
  let runCompleted = false;
  let achievementText = '';
  let achievementMs = 0;
  renderer.reset(sim);

  function paddedSlots(slots: readonly CharmId[]): (CharmId | null)[] {
    const padded: (CharmId | null)[] = [null, null, null, null, null, null];
    for (let i = 0; i < slots.length && i < 6; i += 1) padded[i] = slots[i];
    return padded;
  }

  let targetsEnabled = false;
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

  function teleportToBoss(floor: 1 | 2): void {
    let index = sim.enemies.liveHead;
    while (index >= 0) {
      const next = sim.enemies.items[index].nextLive;
      releaseEnemy(sim.enemies, sim.enemies.items[index]);
      index = next;
    }
    if (sim.floor !== floor) {
      sim.floor = floor;
      sim.dungeon = generateDungeon(sim.seed, floor);
    }
    sim.trapdoorOpen = false;
    sim.roomId = sim.dungeon.bossId;
    const room = sim.dungeon.rooms[sim.roomId];
    room.cleared = false;
    buildRoomGrid(room, sim.roomGrid);
    sim.doorsOpen = true;
    setDoorsOpen(room, sim.roomGrid, true);
    sim.player.x = 192;
    sim.player.y = 220;
    const kind = floor === 2 ? 'grand_clipper' : 'grand_vacuum';
    const hp = Math.round((floor === 2 ? 560 : 420) * (1 + 0.55 * sim.loopCount));
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind, x: 192, y: 120, hp, radius: floor === 2 ? 25 : 27, tick: sim.tick });
    sim.nextEntityId += 1;
    sim.boss = { kind, hp, maxHp: hp, phase: 1, invulnerableTicks: 0, attackTicks: 0, transformed: false };
    renderer.reset(sim);
  }

  function teleportToCasino(): void {
    let index = sim.enemies.liveHead;
    while (index >= 0) {
      const next = sim.enemies.items[index].nextLive;
      releaseEnemy(sim.enemies, sim.enemies.items[index]);
      index = next;
    }
    const altar = sim.dungeon.rooms.find((room) => room.type === 'altar');
    if (altar === undefined) return;
    sim.roomId = altar.id;
    buildRoomGrid(altar, sim.roomGrid);
    sim.doorsOpen = true;
    setDoorsOpen(altar, sim.roomGrid, true);
    sim.player.x = 12 * 16;
    sim.player.y = 56 + 30;
    renderer.reset(sim);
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
      const all = Object.keys(CHARM_DEFS) as CharmId[];
      const slots: CharmId[] = [];
      while (slots.length < 4) {
        const pick = all[Math.floor(Math.random() * all.length)];
        if (!slots.includes(pick)) slots.push(pick);
      }
      applyPipeline(sim, paddedSlots(slots));
    },
    teleportBoss(): void {
      teleportToBoss(1);
    },
    teleportBoss2(): void {
      teleportToBoss(2);
    },
    fullPreset(): void {
      sim.player.openSlots = 6;
      applyPipeline(sim, ['cracked_bell', 'orbit_whisker', 'catnip_ember', 'twin_button', 'heavy_yarn', 'return_spool']);
    },
    addCoins(): void {
      sim.player.coins += 50;
    },
    openDraftNow(): void {
      if (!sim.draft.open) {
        sim.draft.pendingTicks = 1;
        sim.draft.elite = false;
      }
    },
    awakenFirst(): void {
      if (sim.player.charms[0] !== null) {
        sim.player.slotTiers[0] = 3;
        applyPipeline(sim, Array.from(sim.player.charms));
      }
    },
    teleportCasino(): void {
      teleportToCasino();
    },
    fullAwakenedPreset(): void {
      sim.player.openSlots = 6;
      applyPipeline(sim, ['cracked_bell', 'orbit_whisker', 'catnip_ember', 'twin_button', 'heavy_yarn', 'return_spool']);
      for (let i = 0; i < 6; i += 1) sim.player.slotTiers[i] = 3;
      applyPipeline(sim, Array.from(sim.player.charms));
    },
  });
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.key === 'F9') {
      event.preventDefault();
      showcase.toggle();
      return;
    }
    if (!started || sim.phase !== 'playing') {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        startGame('random');
      } else if (event.key.toLowerCase() === 'd') {
        event.preventDefault();
        startGame('daily');
      }
    }
  });

  function startGame(choice: SeedChoice): void {
    seed = choice === 'daily' ? dailySeed() : randomSeed();
    runDailyKey = choice === 'daily' ? String(seed) : null;
    sim = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[selectedClassIndex].id }, seed);
    targetsEnabled = true;
    runCompleted = false;
    codexOpen = false;
    noteCharms(meta, sim.player.charms);
    saveMeta(storage, meta);
    renderer.reset(sim);
    started = true;
    sfx.unlock();
  }

  function startLoopPlus(): void {
    if (sim.phase !== 'victory') return;
    const previous = sim;
    const next = createSim({ mode: 'run', startCharms: [], starterClass: STARTER_CLASSES[selectedClassIndex].id, loopCount: previous.loopCount + 1 }, seed);
    next.player.openSlots = previous.player.openSlots;
    next.player.maxHp = previous.player.maxHp;
    next.player.hp = previous.player.maxHp;
    next.items.can = previous.items.can;
    next.items.catnip = previous.items.catnip;
    for (let i = 0; i < 6; i += 1) next.player.slotTiers[i] = previous.player.slotTiers[i];
    applyPipeline(next, Array.from(previous.player.charms));
    sim = next;
    runDailyKey = null;
    targetsEnabled = false;
    runCompleted = false;
    codexOpen = false;
    renderer.reset(sim);
    started = true;
    sfx.unlock();
  }

  function updateProgress(): void {
    let dirty = noteCharms(meta, sim.player.charms);
    const unlocked = evaluateAchievements(meta, {
      grazes: meta.totalGrazes + sim.counters.grazes,
      floor: sim.floor,
      loopCount: sim.loopCount,
    });
    if (unlocked.length > 0) {
      const first = ACHIEVEMENTS.find((entry) => entry.id === unlocked[0]);
      achievementText = `成就解锁：${first?.name ?? unlocked[0]}`;
      achievementMs = 2200;
      dirty = true;
    }
    if (dirty) saveMeta(storage, meta);
  }

  const controls = createCanvasControls(renderer.worldCanvas, {
    titleVisible(): boolean {
      return !started || sim.phase !== 'playing';
    },
    draftVisible(): boolean {
      return started && sim.phase === 'playing' && sim.draft.open;
    },
    casinoVisible(): boolean {
      return started && sim.phase === 'playing' && (sim.casino.open || sim.casino.rollTicks > 0);
    },
    casinoRolling(): boolean {
      return started && sim.phase === 'playing' && sim.casino.rollTicks > 0;
    },
    start(choice: 'daily' | 'random'): void {
      startGame(choice);
    },
    selectClass(index: number): void {
      selectedClassIndex = Math.max(0, Math.min(STARTER_CLASSES.length - 1, index));
    },
    toggleCodex(): void {
      codexOpen = !codexOpen;
    },
    startLoopPlus(): void {
      startLoopPlus();
    },
    loopVisible(): boolean {
      return started && sim.phase === 'victory';
    },
    toggleMute(): void {
      sfx.unlock();
      sfx.setMuted(!sfx.isMuted());
    },
    toggleShowcase(): void {
      showcase.toggle();
    },
  });
  const input = createInputController(controls);

  const loop = createFixedLoop({
    step(): void {
      if (!started || sim.phase !== 'playing') return;
      renderer.capturePrevious(sim);
      const frame = input.poll();
      step(sim, frame, SIM_DT);
      input.endTick();
      renderer.consumeEvents(sim);
      sfx.consumeEvents(sim.events);
      updateProgress();
      if (!runCompleted && sim.phase !== 'playing') {
        completeRun(meta, {
          victory: sim.phase === 'victory',
          ticks: sim.tick,
          grazes: sim.counters.grazes,
          loopCount: sim.loopCount,
          dailyKey: runDailyKey,
        });
        saveMeta(storage, meta);
        runCompleted = true;
      }
    },
    render(alpha: number, dtMs: number): void {
      const rect = renderer.worldCanvas.getBoundingClientRect();
      input.setPlayerScreenPosition(rect.left + (ARENA_X + sim.player.x) * renderer.scale, rect.top + sim.player.y * renderer.scale);
      const frenzy = sim.player.statuses.some((status) => status.id === 'frenzy' && status.ticksLeft > 0);
      const room = sim.dungeon.rooms[sim.roomId];
      sfx.syncMusic(!started ? 'explore' : sim.boss !== null ? 'boss' : room.type === 'combat' && !room.cleared ? 'combat' : 'explore', sim.boss?.phase === 2);
      const view: FrameUiState = {
        mode: !started ? 'title' : sim.phase === 'dead' ? 'dead' : sim.phase === 'victory' ? 'victory' : 'game',
        moveActive: controls.moveActive,
        moveKnobX: controls.moveKnobX,
        moveKnobY: controls.moveKnobY,
        fireDir: controls.fireDir,
        selectedSlot: controls.selectedSlot,
        muted: sfx.isMuted(),
        showcaseOpen: showcase.visible(),
        portraitMood: frenzy ? 'frenzy' : sim.player.iframes > 45 ? 'scared' : sim.player.demonFaceTicks > 0 ? 'demon' : 'normal',
        statsText: `${Math.round(dtMs > 0 ? 1000 / dtMs : 60)}FPS ${sim.bullets.liveCount}+${sim.enemyBullets.liveCount}`,
        resultText: '',
        skipIntro: input.snapshot().fire || input.snapshot().interact,
        starterClassIndex: selectedClassIndex,
        codexOpen,
        codexIds: meta.codex,
        achievementText: achievementMs > 0 ? achievementText : '',
      };
      if (achievementMs > 0) achievementMs = Math.max(0, achievementMs - dtMs);
      renderer.render(sim, alpha, dtMs, view);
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
      forceVictory(): void {
        sim.phase = 'victory';
      },
      summary(): { hp: number; maxHp: number; can: number; catnip: number; loopCount: number; floor: number; charms: readonly (CharmId | null)[] } {
        return {
          hp: sim.player.hp,
          maxHp: sim.player.maxHp,
          can: sim.items.can,
          catnip: sim.items.catnip,
          loopCount: sim.loopCount,
          floor: sim.floor,
          charms: sim.player.charms,
        };
      },
      openDraftNow(): void {
        if (!sim.draft.open) {
          sim.draft.pendingTicks = 1;
          sim.draft.elite = false;
        }
      },
      addCoins(n: number): void {
        sim.player.coins += n;
      },
      teleportCasino(): void {
        teleportToCasino();
      },
      setAllTiers(tier: number): void {
        for (let i = 0; i < 6; i += 1) sim.player.slotTiers[i] = Math.max(1, Math.min(3, Math.round(tier))) as 1 | 2 | 3;
        applyPipeline(sim, Array.from(sim.player.charms));
      },
      v3(): { coins: number; draftOpen: boolean; tier0: number; casinoOpen: boolean; casinoOutcome: number; spinsUsed: number; roomType: string; rollTicks: number; draftCards: readonly (string | null)[] } {
        return {
          coins: sim.player.coins,
          draftOpen: sim.draft.open,
          tier0: sim.player.slotTiers[0],
          casinoOpen: sim.casino.open,
          casinoOutcome: sim.casino.outcome,
          spinsUsed: sim.casino.spinsUsed,
          roomType: sim.dungeon.rooms[sim.roomId].type,
          rollTicks: sim.casino.rollTicks,
          draftCards: sim.draft.cards.map((card) => (card === null ? null : card.kind === 'charm' ? card.charm : card.kind)),
        };
      },
      meta(): unknown {
        return JSON.parse(JSON.stringify(meta)) as unknown;
      },
      muted(): boolean {
        return sfx.isMuted();
      },
    };
  }
}
