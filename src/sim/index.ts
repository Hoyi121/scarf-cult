import startRoomJson from '../data/rooms/start_01.json' with { type: 'json' };
import {
  ENEMY_BULLET_CAP,
  ENEMY_CAP,
  PIPELINE_TABLE_CAP,
  PLAYER_BULLET_CAP,
  START_MAX_HP_HEARTS,
  START_SLOTS,
  TILE,
  HP_PER_HEART,
} from '../data/tuning';
import { createBulletPool, type SpawnSpec } from './bullets/pool';
import type { BulletPool } from './bullets/types';
import { tileGridFromRoom, type RoomTemplate, type TileGrid } from './collision/tiles';
import { createEventBuffer, type SimEventBuffer } from './core/events';
import { applyPipelineToState, stepSimulation } from './core/loop';
import type { FixedDt, InputFrame, Tick } from './core/types';
import type { DungeonGraph } from './dungeon/types';
import type { EnemyPool, LureState, PickupState, BossState } from './enemies/types';
import { createEmptyEnemyPool } from './enemies/types';
import { spawnEnemy } from './enemies/pool';
import { compileEmptyPipeline } from './pipeline/compile';
import type { CharmId, ScarfPipeline } from './pipeline/types';
import { createPlayer } from './player/stats';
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
  roomId: number;
  waveIndex: number;
  waveDelay: number;
  doorsOpen: boolean;
  lures: LureState[];
  pickups: PickupState[];
  items: { can: number; catnip: number };
  sigils: SigilState[];
  boss: BossState | null;
  events: SimEventBuffer;
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number };
  readonly roomGrid: TileGrid;
  readonly scarf: ScarfSimState;
  nextEntityId: number;
  readonly scratchFireSpec: MutableSpawnSpec;
}

function createM1Dungeon(seed: number): DungeonGraph {
  const cell = new Int16Array(9 * 8);
  cell.fill(-1);
  cell[4 + 4 * 9] = 0;
  return {
    seed,
    gridW: 9,
    gridH: 8,
    rooms: [{
      id: 0,
      gx: 4,
      gy: 4,
      type: 'start',
      doors: { N: null, E: null, S: null, W: null },
      depth: 0,
      isDeadEnd: true,
      templateId: 'start_01',
      entrySpawn: {
        N: { tx: 11, ty: 2, r: 2 },
        E: { tx: 21, ty: 9, r: 2 },
        S: { tx: 11, ty: 15, r: 2 },
        W: { tx: 2, ty: 9, r: 2 },
      },
      enemyMinDistFromEntry: 5,
      cleared: true,
      rewardTaken: false,
    }],
    cell,
    startId: 0,
    bossId: 0,
    attempts: 0,
  };
}

export function createSim(config: SimConfig, seed: number): SimulationState {
  const room = startRoomJson as unknown as RoomTemplate;
  const roomGrid = tileGridFromRoom(room);
  const startSlots: (CharmId | null)[] = [null, null, null, null, null, null];
  for (let i = 0; i < config.startCharms.length; i += 1) startSlots[i] = config.startCharms[i];
  const pipeline = compileEmptyPipeline(0, startSlots);
  const pipelines: (ScarfPipeline | null)[] = [];
  for (let i = 0; i < PIPELINE_TABLE_CAP; i += 1) pipelines.push(null);
  pipelines[0] = pipeline;
  const maxHp = START_MAX_HP_HEARTS * HP_PER_HEART;

  const sim: SimulationState = {
    tick: 0 as Tick,
    seed,
    rng: createRngStreams(seed),
    phase: 'playing',
    hitstop: 0,
    hitstopCooldown: 0,
    player: (() => { const player = createPlayer(12 * TILE, 9 * TILE, START_SLOTS, maxHp); for (let i = 0; i < startSlots.length; i += 1) player.charms[i] = startSlots[i]; return player; })(),
    pipeline,
    pipelines,
    bullets: createBulletPool(PLAYER_BULLET_CAP),
    enemyBullets: createBulletPool(ENEMY_BULLET_CAP),
    enemies: createEmptyEnemyPool(ENEMY_CAP),
    dungeon: createM1Dungeon(seed),
    roomId: 0,
    waveIndex: 0,
    waveDelay: 0,
    doorsOpen: true,
    lures: [],
    pickups: [],
    items: { can: 0, catnip: 0 },
    sigils: [],
    boss: null,
    events: createEventBuffer(),
    counters: { droppedSpawns: 0, generationBlocked: 0, maxLiveBullets: 0, kills: 0 },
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
  const candleTiles = [[5, 9], [19, 9], [12, 4], [12, 14]] as const;
  for (let i = 0; i < candleTiles.length; i += 1) {
    spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind: 'candle',
      x: candleTiles[i][0] * TILE + TILE / 2,
      y: candleTiles[i][1] * TILE + TILE / 2,
      hp: 20,
      radius: 6,
      tick: sim.tick,
    });
    sim.nextEntityId += 1;
  }
  spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_turret', x: 20 * TILE, y: 4.5 * TILE, hp: 60, radius: 9, tick: sim.tick });
  sim.nextEntityId += 1;
  spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'gray_rat', x: 5.5 * TILE, y: 14 * TILE, hp: 40, radius: 7, tick: sim.tick });
  sim.nextEntityId += 1;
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
