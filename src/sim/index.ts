import {
  ENEMY_BULLET_CAP,
  ENEMY_CAP,
  PIPELINE_TABLE_CAP,
  PLAYER_BULLET_CAP,
  START_SLOTS,
  TILE,
  HP_PER_HEART,
} from '../data/tuning';
import { createBulletPool, type SpawnSpec } from './bullets/pool';
import type { BulletPool } from './bullets/types';
import type { TileGrid } from './collision/tiles';
import { createEventBuffer, type SimEventBuffer } from './core/events';
import { applyPipelineToState, stepSimulation } from './core/loop';
import type { FixedDt, InputFrame, Tick } from './core/types';
import type { DungeonGraph } from './dungeon/types';
import { generateDungeon } from './dungeon/generate';
import { buildRoomGrid, setDoorsOpen } from './dungeon/rooms';
import type { EnemyPool, LureState, PickupState, BossState, TurretState } from './enemies/types';
import { createEmptyEnemyPool } from './enemies/types';
import { compileEmptyPipeline } from './pipeline/compile';
import { createCasinoState, createDraftState, type CasinoState, type DraftState } from './pipeline/gacha';
import type { CharmId, ScarfPipeline } from './pipeline/types';
import { createPlayer } from './player/stats';
import { STARTER_CLASSES, type StarterClassId } from '../data/classes';
import type { PlayerState } from './player/types';
import type { RngStreams } from './rng/types';
import { createRngStreams } from './rng/streams';
import { createScarfSim, type ScarfSimState } from './scarf';
import type { SigilState } from './sigils';
import { hashSim } from './state/hash';
import { snapshotSim, type SimSnapshot } from './state/snapshot';

export interface SimConfig {
  readonly mode: 'run' | 'lab';
  readonly startCharms: readonly CharmId[];
  readonly labRoom?: string;
  readonly starterClass?: StarterClassId;
  readonly loopCount?: number;
}

export const DEFAULT_START_CHARMS: readonly CharmId[] = ['cracked_bell', 'orbit_whisker'];

type MutableSpawnSpec = { -readonly [K in keyof SpawnSpec]: SpawnSpec[K] };

export interface SimulationState {
  tick: Tick;
  readonly seed: number;
  readonly rng: RngStreams;
  phase: 'playing' | 'dead' | 'victory';
  hitstop: number;
  hitstopCooldown: number;
  player: PlayerState;
  pipeline: ScarfPipeline;
  pipelines: (ScarfPipeline | null)[];
  bullets: BulletPool;
  enemyBullets: BulletPool;
  enemies: EnemyPool;
  dungeon: DungeonGraph;
  loopCount: number;
  floor: number;
  fallTransitionTicks: number;
  trapdoorOpen: boolean;
  trapdoorArmed: boolean;
  roomId: number;
  waveIndex: number;
  waveDelay: number;
  doorsOpen: boolean;
  lures: LureState[];
  pickups: PickupState[];
  items: { can: number; catnip: number };
  sigils: SigilState[];
  turrets: TurretState[];
  boss: BossState | null;
  events: SimEventBuffer;
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number; grazes: number; leechKills: number; leechBossHits: number; star2Merges: number; star3Merges: number };
  draft: DraftState;
  casino: CasinoState;
  currentRoomElite: boolean;
  awakenTicks: number;
  awakenCharm: CharmId | null;
  readonly roomGrid: TileGrid;
  readonly scarf: ScarfSimState;
  nextEntityId: number;
  readonly scratchFireSpec: MutableSpawnSpec;
}

function createM1Dungeon(seed: number): DungeonGraph {
  return generateDungeon(seed);
}

export function createSim(config: SimConfig, seed: number): SimulationState {
  const dungeon = createM1Dungeon(seed);
  const roomGrid: TileGrid = { width: 24, height: 18, cells: new Uint8Array(24 * 18) };
  buildRoomGrid(dungeon.rooms[dungeon.startId], roomGrid);
  setDoorsOpen(dungeon.rooms[dungeon.startId], roomGrid, true);
  const classDef = STARTER_CLASSES.find((entry) => entry.id === (config.starterClass ?? 'red_scarf')) ?? STARTER_CLASSES[0];
  const initialCharms = config.startCharms.length > 0 ? config.startCharms : classDef.startCharms;
  const startSlots: (CharmId | null)[] = [null, null, null, null, null, null];
  for (let i = 0; i < initialCharms.length; i += 1) startSlots[i] = initialCharms[i];
  const pipeline = compileEmptyPipeline(0, startSlots);
  const pipelines: (ScarfPipeline | null)[] = [];
  for (let i = 0; i < PIPELINE_TABLE_CAP; i += 1) pipelines.push(null);
  pipelines[0] = pipeline;
  const maxHp = classDef.hearts * HP_PER_HEART;

  const sim: SimulationState = {
    tick: 0 as Tick,
    seed,
    rng: createRngStreams(seed),
    phase: 'playing',
    hitstop: 0,
    hitstopCooldown: 0,
    player: (() => {
      const player = createPlayer(12 * TILE, 9 * TILE, START_SLOTS, maxHp);
      for (let i = 0; i < startSlots.length; i += 1) player.charms[i] = startSlots[i];
      (player.base as { fireInterval: number }).fireInterval *= classDef.fireIntervalMult;
      player.grazeDamageMult = classDef.grazeDamageMult;
      return player;
    })(),
    pipeline,
    pipelines,
    bullets: createBulletPool(PLAYER_BULLET_CAP),
    enemyBullets: createBulletPool(ENEMY_BULLET_CAP),
    enemies: createEmptyEnemyPool(ENEMY_CAP),
    dungeon,
    loopCount: Math.max(0, Math.floor(config.loopCount ?? 0)),
    floor: 1,
    fallTransitionTicks: 0,
    trapdoorOpen: false,
    trapdoorArmed: false,
    roomId: 0,
    waveIndex: 0,
    waveDelay: 0,
    doorsOpen: true,
    lures: [],
    pickups: [],
    items: { can: classDef.can, catnip: classDef.catnip },
    sigils: [],
    turrets: [],
    boss: null,
    events: createEventBuffer(),
    counters: { droppedSpawns: 0, generationBlocked: 0, maxLiveBullets: 0, kills: 0, grazes: 0, leechKills: 0, leechBossHits: 0, star2Merges: 0, star3Merges: 0 },
    casino: createCasinoState(),
    draft: createDraftState(),
    currentRoomElite: false,
    awakenTicks: 0,
    awakenCharm: null,
    roomGrid,
    scarf: createScarfSim(12 * TILE, 9 * TILE, 0),
    nextEntityId: 1,
    scratchFireSpec: {
      id: 0,
      owner: 'player',
      generation: 0,
      pipelineId: 0,
      segment: 0,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      z: 0,
      vz: 0,
      originAngle: 0,
      radius: 0,
      damage: 0,
      life: 0,
      pierce: 0,
      knockback: 0,
      tick: 0 as Tick,
    },
  };
  return sim;
}

export function applyPipeline(sim: SimulationState, slots: readonly (CharmId | null)[]): void {
  applyPipelineToState(sim, slots);
}

export function step(sim: SimulationState, input: InputFrame, dt: FixedDt): void {
  stepSimulation(sim, input, dt);
}

export function hash(sim: SimulationState): number {
  return hashSim(sim);
}

export function snapshot(sim: SimulationState): SimSnapshot {
  return snapshotSim(sim);
}

export type { InputFrame, Tick, FixedDt };
export { SIM_DT, inputFrame } from './core/types';
export { EV_FIRE, EV_WALL, EV_EXPIRE, EV_HITSTOP } from './core/events';
