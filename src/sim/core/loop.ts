import {
  BASE_SHOT,
  DEMON_FACE_FIRE_TICKS,
} from '../../data/tuning';
import { releaseBullet, spawnBullet, type SpawnSpec } from '../bullets/pool';
import type { BulletPool } from '../bullets/types';
import { moveBulletWithWalls } from '../bullets/motion';
import type { TileGrid } from '../collision/tiles';
import { angleFromQuantum, cosApprox, normalizeAngle, sinApprox, HALF_PI } from '../math/trig';
import type { ScarfPipeline, CharmId } from '../pipeline/types';
import { movePlayer } from '../player/move';
import { releaseEnemy } from '../enemies/pool';
import { deriveStats } from '../player/stats';
import type { PlayerState } from '../player/types';
import type { RngStreams } from '../rng/types';
import type { EnemyPool } from '../enemies/types';
import { clearEvents, EV_DEATH, EV_EXPIRE, EV_FIRE, EV_HIT, EV_WALL, pushEvent, type SimEventBuffer } from './events';
import { SIM_DT, type FixedDt, type InputFrame, type Tick } from './types';

type MutableSpawnSpec = { -readonly [K in keyof SpawnSpec]: SpawnSpec[K] };

export interface StepSimulationState {
  tick: Tick;
  readonly rng: RngStreams;
  hitstop: number;
  hitstopCooldown: number;
  player: PlayerState;
  pipeline: ScarfPipeline;
  pipelines: (ScarfPipeline | null)[];
  bullets: BulletPool;
  enemyBullets: BulletPool;
  enemies: EnemyPool;
  events: SimEventBuffer;
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number };
  readonly roomGrid: TileGrid;
  nextEntityId: number;
  readonly scratchFireSpec: MutableSpawnSpec;
}

function snapCardinal(angle: number): number {
  return normalizeAngle(Math.round(angle / HALF_PI) * HALF_PI);
}

const TERMINAL_HIT_WALL: readonly string[] = ['hit', 'wall', 'absorbed'];
const TERMINAL_EXPIRE: readonly string[] = ['expire', 'return'];

function processTerminated(sim: StepSimulationState, reasons: readonly string[]): void {
  const pool = sim.bullets;
  let index = pool.liveHead;
  while (index >= 0) {
    const b = pool.items[index];
    const next = b.nextLive;
    if (b.ending !== null) {
      let matches = false;
      for (let i = 0; i < reasons.length; i += 1) {
        if (reasons[i] === b.ending) matches = true;
      }
      if (matches) {
        const pipeline = sim.pipelines[b.pipelineId];
        if (pipeline !== null && pipeline !== undefined) pipeline.refCount -= 1;
        releaseBullet(pool, b);
      }
    }
    index = next;
  }
}

export function applyPipelineToState(sim: Pick<StepSimulationState, 'player'>, slots: readonly (CharmId | null)[]): void {
  if (slots.length !== sim.player.charms.length) throw new Error('pipeline slots must have length 6');
  for (let i = 0; i < slots.length; i += 1) {
    if (slots[i] !== null) throw new Error('NOT IMPLEMENTED M2');
  }
}

function validateInput(input: InputFrame): void {
  if (!Number.isInteger(input.moveX) || input.moveX < -127 || input.moveX > 127) throw new Error('input.moveX must be int -127..127');
  if (!Number.isInteger(input.moveY) || input.moveY < -127 || input.moveY > 127) throw new Error('input.moveY must be int -127..127');
  if (!Number.isInteger(input.aim) || input.aim < 0 || input.aim > 1023) throw new Error('input.aim must be int 0..1023');
}

export function stepSimulation(sim: StepSimulationState, input: InputFrame, dt: FixedDt): void {
  if (dt !== SIM_DT) throw new Error('dt must equal SIM_DT');
  validateInput(input);

  clearEvents(sim.events);
  if (sim.hitstop > 0) {
    sim.hitstop -= 1;
    sim.tick = (sim.tick + 1) as Tick;
    return;
  }
  if (sim.hitstopCooldown > 0) sim.hitstopCooldown -= 1;

  if (input.swapA >= 0 || input.swapB >= 0) {
    if (input.swapA < 0 || input.swapA > 5 || input.swapB < 0 || input.swapB > 5) throw new Error('swap slots must be 0..5 or -1');
    applyPipelineToState(sim, sim.player.charms);
  }

  const stats = deriveStats(sim.player.base, sim.player.statuses);
  if (!input.autoAim) sim.player.aim = snapCardinal(angleFromQuantum(input.aim));
  movePlayer(sim.player, sim.roomGrid, input, stats);

  // Step 3 (M2): enemy AI, lures and Boss movement are intentionally absent in M1.

  let firedThisTick = false;
  if (sim.player.fireCooldown > 0) sim.player.fireCooldown -= 1;
  if (input.fire && sim.player.fireCooldown <= 0) {
    const spec = sim.scratchFireSpec;
    spec.id = sim.nextEntityId;
    sim.nextEntityId += 1;
    spec.owner = 'player';
    spec.generation = 0;
    spec.pipelineId = sim.pipeline.id;
    spec.segment = 0;
    spec.x = sim.player.x;
    spec.y = sim.player.y;
    spec.vx = cosApprox(sim.player.aim) * BASE_SHOT.speed + sim.player.vx * BASE_SHOT.inheritVelocity;
    spec.vy = sinApprox(sim.player.aim) * BASE_SHOT.speed + sim.player.vy * BASE_SHOT.inheritVelocity;
    spec.z = BASE_SHOT.z;
    spec.vz = BASE_SHOT.vz;
    spec.originAngle = sim.player.aim;
    spec.radius = BASE_SHOT.radius;
    spec.damage = BASE_SHOT.damage;
    spec.life = BASE_SHOT.life;
    spec.tick = sim.tick;
    const spawned = spawnBullet(sim.bullets, spec);
    if (spawned !== null) {
      sim.pipeline.refCount += 1;
      sim.player.fireCooldown = stats.fireInterval;
      firedThisTick = true;
      sim.player.demonFaceTicks = Math.max(sim.player.demonFaceTicks, DEMON_FACE_FIRE_TICKS);
      pushEvent(sim.events, EV_FIRE, spawned.x, spawned.y, sim.player.aim, Math.floor(sim.rng.fx.next() * 4294967295));
    } else {
      sim.counters.droppedSpawns += 1;
    }
  }

  let bulletIndex = sim.bullets.liveHead;
  while (bulletIndex >= 0) {
    const b = sim.bullets.items[bulletIndex];
    const next = b.nextLive;
    moveBulletWithWalls(b, sim.roomGrid);
    if (b.ending === null) {
      b.vz -= BASE_SHOT.gravity;
      b.z += b.vz;
      if (b.z <= 0) {
        b.z = 0;
        b.ending = 'expire';
        pushEvent(sim.events, EV_EXPIRE, b.x, b.y, b.id, 1);
      }
    }
    if (b.ending === null) {
      let enemyIndex = sim.enemies.liveHead;
      while (enemyIndex >= 0) {
        const enemy = sim.enemies.items[enemyIndex];
        const dx = b.x - enemy.x;
        const dy = b.y - enemy.y;
        const rr = b.radius + enemy.radius;
        if (dx * dx + dy * dy <= rr * rr) {
          enemy.hp -= b.damage;
          enemy.flashTicks = 6;
          pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, b.damage);
          if (enemy.hp <= 0) {
            releaseEnemy(sim.enemies, enemy);
            sim.counters.kills += 1;
            sim.hitstop = 2;
            pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, enemy.kind === 'candle' ? 1 : 0);
          }
          b.ending = 'hit';
          break;
        }
        enemyIndex = enemy.nextLive;
      }
    }
    if (b.ending === 'wall') {
      pushEvent(sim.events, EV_WALL, b.x, b.y, b.id, 0);
    }
    bulletIndex = next;
  }

  // Step 6 (M2): dying enemies and furball splitting.
  processTerminated(sim, TERMINAL_HIT_WALL);
  // Step 8 (M2/M3): enemy bullets, contact damage and player death.

  bulletIndex = sim.bullets.liveHead;
  while (bulletIndex >= 0) {
    const b = sim.bullets.items[bulletIndex];
    const next = b.nextLive;
    if (b.ending === null) {
      b.life -= 1;
      if (b.life <= 0) {
        b.ending = 'expire';
        pushEvent(sim.events, EV_EXPIRE, b.x, b.y, b.id, 0);
      }
    }
    bulletIndex = next;
  }
  processTerminated(sim, TERMINAL_EXPIRE);

  for (let i = 0; i < sim.player.statuses.length; i += 1) {
    if (sim.player.statuses[i].ticksLeft > 0) sim.player.statuses[i].ticksLeft -= 1;
  }
  if (!firedThisTick && sim.player.demonFaceTicks > 0) sim.player.demonFaceTicks -= 1;
  if (sim.player.iframes > 0) sim.player.iframes -= 1;

  // Step 10 M1: a single start room has no waves, exits or room transitions.
  if (sim.bullets.liveCount > sim.counters.maxLiveBullets) sim.counters.maxLiveBullets = sim.bullets.liveCount;
  sim.counters.droppedSpawns = sim.bullets.droppedSpawns;
  sim.tick = (sim.tick + 1) as Tick;
}
