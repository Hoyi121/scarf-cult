import {
  BASE_SHOT,
  DEMON_FACE_FIRE_TICKS,
  MAX_GENERATION,
  PIPELINE_TABLE_CAP,
} from '../../data/tuning';
import { releaseBullet, spawnBullet, type SpawnSpec } from '../bullets/pool';
import type { BulletEntity, BulletPool } from '../bullets/types';
import { moveBulletWithWalls } from '../bullets/motion';
import { circleHitsSolid, type TileGrid } from '../collision/tiles';
import { angleFromQuantum, cosApprox, normalizeAngle, sinApprox, HALF_PI, atan2Approx } from '../math/trig';
import { CHARM_DEFS, compilePipeline } from '../pipeline/compile';
import { draftForSegment, segmentHas, type BulletDraft } from '../pipeline/draft';
import type { ScarfPipeline, CharmId, CompiledSegment } from '../pipeline/types';
import { moveCircleAxisSeparated, movePlayer } from '../player/move';
import { releaseEnemy, spawnEnemy } from '../enemies/pool';
import type { EnemyEntity, EnemyPool, LureState, PickupState } from '../enemies/types';
import { deriveStats } from '../player/stats';
import type { PlayerState } from '../player/types';
import type { RngStreams } from '../rng/types';
import type { SigilState } from '../sigils';
import type { DungeonGraph } from '../dungeon/types';
import { buildRoomGrid, entryPosition, setDoorsOpen, tileDoorDirection } from '../dungeon/rooms';
import { oppositeDir } from '../dungeon/generate';
import { distancePointToSegmentSq, stepScarfSim, type ScarfSimState } from '../scarf';
import { addSigil } from '../sigils';
import { clearEvents, EV_DEATH, EV_DOOR, EV_EXPIRE, EV_FIRE, EV_GRAZE, EV_HIT, EV_WALL, pushEvent, type SimEventBuffer } from './events';
import { SIM_DT, type FixedDt, type Generation, type InputFrame, type Tick } from './types';

type MutableSpawnSpec = { -readonly [K in keyof SpawnSpec]: SpawnSpec[K] };

export interface StepSimulationState {
  tick: Tick;
  readonly rng: RngStreams;
  hitstop: number;
  hitstopCooldown: number;
  phase: 'playing' | 'dead' | 'victory';
  player: PlayerState;
  pipeline: ScarfPipeline;
  pipelines: (ScarfPipeline | null)[];
  bullets: BulletPool;
  enemyBullets: BulletPool;
  enemies: EnemyPool;
  events: SimEventBuffer;
  dungeon: DungeonGraph;
  roomId: number;
  waveIndex: number;
  waveDelay: number;
  doorsOpen: boolean;
  lures: LureState[];
  pickups: PickupState[];
  items: { can: number; catnip: number };
  boss: import('../enemies/types').BossState | null;
  sigils: SigilState[];
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number; grazes: number };
  readonly roomGrid: TileGrid;
  readonly scarf: ScarfSimState;
  nextEntityId: number;
  readonly scratchFireSpec: MutableSpawnSpec;
}

function snapCardinal(angle: number): number {
  return normalizeAngle(Math.round(angle / HALF_PI) * HALF_PI);
}

function validateInput(input: InputFrame): void {
  if (!Number.isInteger(input.moveX) || input.moveX < -127 || input.moveX > 127) throw new Error('input.moveX must be int -127..127');
  if (!Number.isInteger(input.moveY) || input.moveY < -127 || input.moveY > 127) throw new Error('input.moveY must be int -127..127');
  if (!Number.isInteger(input.aim) || input.aim < 0 || input.aim > 1023) throw new Error('input.aim must be int 0..1023');
}

function pipelineFor(sim: StepSimulationState, b: BulletEntity): ScarfPipeline {
  const pipeline = sim.pipelines[b.pipelineId];
  if (pipeline === null || pipeline === undefined) throw new Error(`missing pipeline ${b.pipelineId}`);
  return pipeline;
}

function segmentFor(sim: StepSimulationState, b: BulletEntity): CompiledSegment {
  const segment = pipelineFor(sim, b).segments[b.segment];
  if (segment === undefined) throw new Error(`missing segment ${b.segment}`);
  return segment;
}

function configureTravelState(sim: StepSimulationState, b: BulletEntity): void {
  const segment = segmentFor(sim, b);
  b.charmState[0] = segmentHas(segment, 'orbit_whisker') ? 1 : 0;
  b.charmState[1] = segmentHas(segment, 'return_spool') ? 1 : 0;
  b.charmState[2] = b.x;
  b.charmState[3] = b.y;
  b.charmState[4] = b.originAngle;
  b.charmState[5] = 0;
}

function ballisticVz(lifeTicks: number): number {
  return (BASE_SHOT.gravity * lifeTicks * lifeTicks * 0.5 - BASE_SHOT.z) / Math.max(1, lifeTicks);
}

function fillSpawnSpec(
  sim: StepSimulationState,
  spec: MutableSpawnSpec,
  draft: BulletDraft,
  generation: Generation,
  pipelineId: number,
  segment: number,
  x: number,
  y: number,
  angle: number,
  inheritX: number,
  inheritY: number,
): void {
  const life = Math.max(1, Math.round(draft.lifetimeSec * 60));
  spec.id = sim.nextEntityId;
  sim.nextEntityId += 1;
  spec.owner = 'player';
  spec.generation = generation;
  spec.pipelineId = pipelineId;
  spec.segment = segment;
  spec.x = x;
  spec.y = y;
  spec.vx = cosApprox(angle) * (draft.speedPxSec / 60) + inheritX * BASE_SHOT.inheritVelocity;
  spec.vy = sinApprox(angle) * (draft.speedPxSec / 60) + inheritY * BASE_SHOT.inheritVelocity;
  spec.z = BASE_SHOT.z;
  spec.vz = ballisticVz(life);
  spec.originAngle = angle;
  spec.radius = draft.radius;
  spec.damage = draft.damage;
  spec.life = life;
  spec.pierce = draft.pierce;
  spec.knockback = draft.knockback;
  spec.tick = sim.tick;
}

function nearestEnemy(sim: StepSimulationState, x: number, y: number): EnemyEntity | null {
  let best: EnemyEntity | null = null;
  let bestD2 = Infinity;
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = enemy;
    }
    index = enemy.nextLive;
  }
  return best;
}

function spawnTriggerChildren(sim: StepSimulationState, parent: BulletEntity, mode: 'hit' | 'wall' | 'expire' | 'kill'): void {
  if (parent.generation >= MAX_GENERATION) {
    sim.counters.generationBlocked += 1;
    return;
  }
  const pipeline = pipelineFor(sim, parent);
  const segment = pipeline.segments[parent.segment];
  const triggerId = segment.triggerId;
  if (triggerId === null) return;
  if (triggerId === 'cracked_bell' && mode !== 'hit' && mode !== 'kill') return;
  if (triggerId === 'ricochet_claw' && mode !== 'hit' && mode !== 'kill' && mode !== 'wall') return;
  if (triggerId === 'hairball_sac' && mode !== 'expire') return;
  if (triggerId === 'soul_collar' && mode !== 'kill') return;

  const next = pipeline.segments[parent.segment + 1];
  if (next === undefined) return;
  const draft = draftForSegment(next);
  const params = charmParams(triggerId);
  const count = Math.max(1, Math.round(numberParam(params, 'spawnCount', 1)));
  const copies = Math.max(1, Math.round(draft.count));
  const damageScale = numberParam(params, 'damageScale', 1);
  const speedScale = numberParam(params, 'speedScale', 1);
  const childDraft: BulletDraft = { ...draft, damage: draft.damage * damageScale, speedPxSec: draft.speedPxSec * speedScale };
  const childGeneration = (parent.generation + 1) as Generation;
  const copySpread = draft.spreadDeg * Math.PI / 180;

  for (let i = 0; i < count; i += 1) {
    let baseAngle = parent.originAngle;
    if (triggerId === 'cracked_bell') {
      const spread = numberParam(params, 'spreadDeg', 60) * Math.PI / 180;
      baseAngle = parent.originAngle + (i - (count - 1) / 2) * (spread / Math.max(1, count - 1));
    } else if (triggerId === 'hairball_sac') {
      baseAngle = parent.originAngle + (i / count) * Math.PI * 2;
    } else if (triggerId === 'ricochet_claw') {
      if (mode === 'wall') {
        const nx = parent.wallNormalX;
        const ny = parent.wallNormalY;
        const dot = parent.vx * nx + parent.vy * ny;
        baseAngle = atan2Approx(parent.vy - 2 * dot * ny, parent.vx - 2 * dot * nx);
      } else {
        baseAngle = atan2Approx(-parent.vy, -parent.vx);
      }
    } else if (triggerId === 'soul_collar') {
      const target = nearestEnemy(sim, parent.x, parent.y);
      const base = target === null ? parent.originAngle : atan2Approx(target.y - parent.y, target.x - parent.x);
      baseAngle = base + (i - (count - 1) / 2) * 0.22;
    }

    for (let copy = 0; copy < copies; copy += 1) {
      const copyOffset = copies > 1 ? (copy - (copies - 1) / 2) * (copySpread / Math.max(1, copies - 1)) : 0;
      const angle = baseAngle + copyOffset;
      const offset = triggerId === 'ricochet_claw' && mode === 'wall' ? parent.radius + 2 : 0;
      const x = parent.x + parent.wallNormalX * offset;
      const y = parent.y + parent.wallNormalY * offset;
      fillSpawnSpec(sim, sim.scratchFireSpec, childDraft, childGeneration, parent.pipelineId, parent.segment + 1, x, y, angle, 0, 0);
      const child = spawnBullet(sim.bullets, sim.scratchFireSpec);
      if (child === null) {
        sim.counters.droppedSpawns += 1;
        continue;
      }
      pipeline.refCount += 1;
      configureTravelState(sim, child);
      if (mode === 'hit' || mode === 'kill') {
        child.ignoreId = parent.lastHitId;
        child.ignoreUntil = (sim.tick + 8) as typeof sim.tick;
      }
      if (triggerId === 'soul_collar') child.charmState[5] = numberParam(params, 'homingStrength', 4.5);
    }
  }
}

function charmParams(id: CharmId): Readonly<Record<string, number | string | boolean>> {
  return CHARM_DEFS[id].params;
}
function numberParam(params: Readonly<Record<string, number | string | boolean>>, key: string, fallback: number): number {
  const value = params[key];
  return typeof value === 'number' ? value : fallback;
}

function addHitId(b: BulletEntity, id: number): void {
  const slot = b.hitCursor % b.hitIds.length;
  b.hitIds[slot] = id;
  b.hitCursor += 1;
}

function hasHitId(b: BulletEntity, id: number): boolean {
  for (let i = 0; i < b.hitIds.length; i += 1) if (b.hitIds[i] === id) return true;
  return false;
}

function processExpiredBullet(sim: StepSimulationState, b: BulletEntity): void {
  const segment = segmentFor(sim, b);
  spawnTriggerChildren(sim, b, 'expire');
  if (segmentHas(segment, 'pentagram_stamp')) {
    const params = charmParams('pentagram_stamp');
    addSigil(
      sim.sigils,
      b.x,
      b.y,
      numberParam(params, 'sigilRadiusPx', 42),
      Math.round(numberParam(params, 'durationSec', 2.2) * 60),
      Math.round(numberParam(params, 'tickIntervalSec', 0.4) * 60),
      numberParam(params, 'tickDamage', 6),
      Math.round(numberParam(params, 'maxActiveSigils', 12)),
    );
  }
}

function processTerminated(sim: StepSimulationState): void {
  let index = sim.bullets.liveHead;
  while (index >= 0) {
    const b = sim.bullets.items[index];
    const next = b.nextLive;
    if (b.ending !== null) releasePlayerBullet(sim, b);
    index = next;
  }
}

function swapOrCompile(sim: StepSimulationState, slots: readonly (CharmId | null)[]): boolean {
  let selected = -1;
  for (let offset = 1; offset <= PIPELINE_TABLE_CAP; offset += 1) {
    const id = (sim.pipeline.id + offset) % PIPELINE_TABLE_CAP;
    const existing = sim.pipelines[id];
    if (existing === null || existing === undefined || existing.refCount === 0) {
      selected = id;
      break;
    }
  }
  if (selected < 0) return false;
  const compiled = compilePipeline(selected, slots);
  sim.pipelines[selected] = compiled;
  sim.pipeline = compiled;
  return true;
}

export function applyPipelineToState(sim: StepSimulationState, slots: readonly (CharmId | null)[]): void {
  if (slots.length !== sim.player.charms.length) throw new Error('pipeline slots must have length 6');
  if (!swapOrCompile(sim, slots)) return;
  for (let i = 0; i < slots.length; i += 1) sim.player.charms[i] = slots[i];
}

function firePipeline(sim: StepSimulationState): boolean {
  const segment = sim.pipeline.segments[0];
  const draft = draftForSegment(segment);
  const grazeActive = sim.player.grazeChargeTicks > 0;
  if (grazeActive) draft.damage *= 1.25;
  const spread = draft.spreadDeg * Math.PI / 180;
  let fired = false;
  for (let i = 0; i < draft.count; i += 1) {
    const angle = sim.player.aim + (i - (draft.count - 1) / 2) * (draft.count > 1 ? spread / Math.max(1, draft.count - 1) : 0);
    fillSpawnSpec(sim, sim.scratchFireSpec, draft, 0, sim.pipeline.id, 0, sim.player.x, sim.player.y, angle, sim.player.vx, sim.player.vy);
    const spawned = spawnBullet(sim.bullets, sim.scratchFireSpec);
    if (spawned === null) {
      sim.counters.droppedSpawns += 1;
      continue;
    }
    sim.pipeline.refCount += 1;
    configureTravelState(sim, spawned);
    fired = true;
    pushEvent(sim.events, EV_FIRE, spawned.x, spawned.y, angle, Math.floor(sim.rng.fx.next() * 4294967295));
  }
  if (fired) {
    for (let n = 4; n < sim.scarf.x.length; n += 1) {
      sim.scarf.px[n] -= cosApprox(sim.player.aim) * (n - 2) * 0.55;
      sim.scarf.py[n] -= sinApprox(sim.player.aim) * (n - 2) * 0.55;
    }
    let cooldownSec = draft.cooldownSec;
    const stats = deriveStats(sim.player.base, sim.player.statuses);
    cooldownSec *= stats.fireInterval / sim.player.base.fireInterval;
    if (sim.player.grazeCooldownDiscount) cooldownSec *= 0.5;
    sim.player.fireCooldown = cooldownSec * 60;
    sim.player.grazeCooldownDiscount = false;
    sim.player.grazeChargeTicks = 0;
  }
  return fired;
}

function applyBurn(segment: CompiledSegment, enemy: EnemyEntity): void {
  if (!segmentHas(segment, 'catnip_ember')) return;
  const params = charmParams('catnip_ember');
  const wasBurning = enemy.burnTicks > 0;
  enemy.burnTicks = Math.max(enemy.burnTicks, Math.round(numberParam(params, 'burnDurationSec', 3) * 60));
  if (!wasBurning) enemy.burnTickTimer = Math.max(1, Math.round(numberParam(params, 'burnTickIntervalSec', 0.5) * 60));
  enemy.burnStacks = Math.min(Math.round(numberParam(params, 'maxStacks', 3)), enemy.burnStacks + 1);
  enemy.slowTicks = Math.max(enemy.slowTicks, enemy.burnTicks);
}

function hitEnemies(sim: StepSimulationState, b: BulletEntity): void {
  const bulletSegment = segmentFor(sim, b);
  const swept = !segmentHas(bulletSegment, 'orbit_whisker');
  let enemyIndex = sim.enemies.liveHead;
  while (enemyIndex >= 0) {
    const enemy = sim.enemies.items[enemyIndex];
    const nextEnemy = enemy.nextLive;
    const rr = b.radius + enemy.radius;
    const fromX = swept ? b.x - b.vx : b.x;
    const fromY = swept ? b.y - b.vy : b.y;
    const d2 = distancePointToSegmentSq(enemy.x, enemy.y, fromX, fromY, b.x, b.y);
    const ignored = enemy.id === b.ignoreId && sim.tick < b.ignoreUntil;
    if (d2 <= rr * rr && !ignored && !hasHitId(b, enemy.id)) {
      const segment = bulletSegment;
      if (enemy.kind === 'cone_knight') {
        const bs = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        const frontDot = (b.vx / bs) * enemy.aimX + (b.vy / bs) * enemy.aimY;
        if (frontDot < -0.42) {
          b.ending = 'wall';
          pushEvent(sim.events, EV_WALL, b.x, b.y, b.id, 2);
          return;
        }
      }
      b.lastHitId = enemy.id;
      enemy.hp -= b.damage;
      enemy.flashTicks = 6;
      applyBurn(segment, enemy);
      if (b.knockback !== 0) {
        const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        enemy.vx += (b.vx / speed) * (b.knockback / 60);
        enemy.vy += (b.vy / speed) * (b.knockback / 60);
      }
      pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, b.damage);
      let killed = false;
      if (enemy.hp <= 0) {
        killed = true;
        sim.hitstop = 2;
        killEnemy(sim, enemy);
      }
      spawnTriggerChildren(sim, b, killed ? 'kill' : 'hit');
      addHitId(b, enemy.id);
      if (b.pierce > 0) {
        b.pierce -= 1;
      } else {
        b.ending = 'hit';
      }
      return;
    }
    enemyIndex = nextEnemy;
  }
}

function applyTravel(sim: StepSimulationState, b: BulletEntity): void {
  const segment = segmentFor(sim, b);
  if (segmentHas(segment, 'return_spool')) {
    const params = charmParams('return_spool');
    const turnTick = Math.round(numberParam(params, 'turnTimeSec', 0.35) * 60);
    if (b.elapsed >= turnTick && b.charmState[1] === 1) {
      b.charmState[1] = 2;
      b.vx = -b.vx;
      b.vy = -b.vy;
      b.hitIds.fill(0);
      b.hitCursor = 0;
    }
    if (b.charmState[1] === 2) {
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      const dx = sim.player.x - b.x;
      const dy = sim.player.y - b.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const steer = Math.min(1, numberParam(params, 'returnAccel', 900) / 60 / speed);
      b.vx += ((dx / dist) * speed - b.vx) * steer;
      b.vy += ((dy / dist) * speed - b.vy) * steer;
    }
  }
  if (b.charmState[5] > 0) {
    const target = nearestEnemy(sim, b.x, b.y);
    if (target !== null) {
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      const dx = target.x - b.x;
      const dy = target.y - b.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const steer = Math.min(1, b.charmState[5] / 60);
      b.vx += ((dx / dist) * speed - b.vx) * steer;
      b.vy += ((dy / dist) * speed - b.vy) * steer;
    }
  }
}

function moveBullet(sim: StepSimulationState, b: BulletEntity): void {
  const segment = segmentFor(sim, b);
  if (segmentHas(segment, 'orbit_whisker')) {
    const params = charmParams('orbit_whisker');
    const radius = numberParam(params, 'orbitRadiusPx', 56);
    const angular = numberParam(params, 'angularVelRad', 6.5) / 60;
    b.charmState[4] = normalizeAngle(b.charmState[4] + angular);
    const centerX = b.generation === 0 ? sim.player.x : b.charmState[2];
    const centerY = b.generation === 0 ? sim.player.y : b.charmState[3];
    const nx = centerX + cosApprox(b.charmState[4]) * radius;
    const ny = centerY + sinApprox(b.charmState[4]) * radius;
    b.vx = nx - b.x;
    b.vy = ny - b.y;
    b.x = nx;
    b.y = ny;
    if (circleHitsSolid(sim.roomGrid, b.x, b.y, b.radius)) b.ending = 'wall';
  } else {
    moveBulletWithWalls(b, sim.roomGrid);
  }
}

function spawnEyeBullet(sim: StepSimulationState, enemy: EnemyEntity): void {
  const angle = atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x);
  const spec = sim.scratchFireSpec;
  spec.id = sim.nextEntityId;
  sim.nextEntityId += 1;
  spec.owner = 'enemy';
  spec.generation = 0;
  spec.pipelineId = -1;
  spec.segment = 0;
  spec.x = enemy.x;
  spec.y = enemy.y;
  spec.vx = cosApprox(angle) * 1.35;
  spec.vy = sinApprox(angle) * 1.35;
  spec.z = 0;
  spec.vz = 0;
  spec.originAngle = angle;
  spec.radius = 6;
  spec.damage = 1;
  spec.life = 240;
  spec.pierce = 0;
  spec.knockback = 0;
  spec.tick = sim.tick;
  spawnBullet(sim.enemyBullets, spec);
}

function processEnemyBullet(sim: StepSimulationState, b: BulletEntity): void {
  moveBulletWithWalls(b, sim.roomGrid);
  if (b.ending === null) {
    const playerDx = b.x - sim.player.x;
    const playerDy = b.y - sim.player.y;
    const playerR = b.radius + 6;
    if (playerDx * playerDx + playerDy * playerDy <= playerR * playerR) {
      if (sim.player.iframes <= 0) {
        sim.player.hp -= b.damage;
        sim.player.iframes = 60;
        sim.player.grazeFlashTicks = 0;
        pushEvent(sim.events, EV_HIT, sim.player.x, sim.player.y, sim.player.hp, b.damage);
        if (sim.player.hp <= 0) {
          sim.player.hp = 0;
          sim.phase = 'dead';
        }
      }
      b.ending = 'hit';
    } else if (!b.grazed) {
      const grazeR = b.radius + 2;
      for (let i = 0; i < sim.scarf.x.length - 1; i += 1) {
        const d2 = distancePointToSegmentSq(b.x, b.y, sim.scarf.x[i], sim.scarf.y[i], sim.scarf.x[i + 1], sim.scarf.y[i + 1]);
        if (d2 <= grazeR * grazeR) {
          b.grazed = true;
          sim.counters.grazes += 1;
          sim.player.grazeChargeTicks = 90;
          sim.player.grazeFlashTicks = 12;
          sim.player.grazeCooldownDiscount = true;
          sim.hitstop = Math.max(sim.hitstop, 1);
          pushEvent(sim.events, EV_GRAZE, b.x, b.y, b.id, 1);
          break;
        }
      }
    }
  }

  if (b.ending === null) {
    b.life -= 1;
    if (b.life <= 0) b.ending = 'expire';
  }
}

function processEnemyBullets(sim: StepSimulationState): void {
  let index = sim.enemyBullets.liveHead;
  while (index >= 0) {
    const b = sim.enemyBullets.items[index];
    const next = b.nextLive;
    processEnemyBullet(sim, b);
    if (b.ending !== null) releaseBullet(sim.enemyBullets, b);
    index = next;
  }
}


function spawnEnemyShot(sim: StepSimulationState, x: number, y: number, angle: number, speed: number, radius: number, life = 240): void {
  const spec = sim.scratchFireSpec;
  spec.id = sim.nextEntityId;
  sim.nextEntityId += 1;
  spec.owner = 'enemy';
  spec.generation = 0;
  spec.pipelineId = -1;
  spec.segment = 0;
  spec.x = x;
  spec.y = y;
  spec.vx = cosApprox(angle) * speed;
  spec.vy = sinApprox(angle) * speed;
  spec.z = 0;
  spec.vz = 0;
  spec.originAngle = angle;
  spec.radius = radius;
  spec.damage = 1;
  spec.life = life;
  spec.pierce = 0;
  spec.knockback = 0;
  spec.tick = sim.tick;
  spawnBullet(sim.enemyBullets, spec);
}

function killEnemy(sim: StepSimulationState, enemy: EnemyEntity): void {
  if (enemy.kind === 'yarn_bomber') {
    for (let i = 0; i < 4; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, i * HALF_PI, 0.75, 5, 180);
  }
  if ((enemy.kind === 'pot' || enemy.kind === 'yarn_basket') && sim.rng.loot.chance(0.18)) {
    const roll = sim.rng.loot.next();
    const kind = roll < 0.45 ? 'heart' : roll < 0.72 ? 'can' : 'catnip';
    sim.pickups.push({ x: enemy.x, y: enemy.y, kind, charmIndex: -1 });
  }
  releaseEnemy(sim.enemies, enemy);
  sim.counters.kills += 1;
  pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, enemy.kind === 'candle' ? 1 : 0);
}

function hostileCount(sim: StepSimulationState): number {
  let count = 0;
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    if (enemy.kind !== 'candle' && enemy.kind !== 'eye_turret' && enemy.kind !== 'gray_rat' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket') count += 1;
    index = enemy.nextLive;
  }
  return count;
}

function spawnRoomEnemies(sim: StepSimulationState): void {
  const room = sim.dungeon.rooms[sim.roomId];
  if (room.type === 'boss' && !room.cleared) {
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'grand_vacuum', x: 192, y: 120, hp: 420, radius: 27, tick: sim.tick });
    sim.nextEntityId += 1;
    sim.boss = { hp: 420, maxHp: 420, phase: 1, invulnerableTicks: 0, attackTicks: 0, transformed: false };
    return;
  }
  if (room.type !== 'combat' || room.cleared) return;
  const depth = Math.max(1, room.depth);
  const kinds: (typeof sim.enemies.items[number]['kind'])[] = ['cult_rat', 'eye_acolyte', 'yarn_bomber', 'cone_knight', 'bell_preacher'];
  const positions: [number, number][] = [[6, 5], [18, 5], [6, 13], [18, 13], [12, 8]];
  const count = Math.min(5, 3 + Math.floor(depth / 2));
  for (let i = 0; i < count; i += 1) {
    const kind = kinds[(room.id + i + depth) % kinds.length];
    const hp = kind === 'cult_rat' ? 26 : kind === 'eye_acolyte' ? 38 : kind === 'yarn_bomber' ? 32 : kind === 'cone_knight' ? 55 : 44;
    const radius = kind === 'cone_knight' ? 9 : kind === 'cult_rat' ? 7 : 8;
    spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind,
      x: positions[i][0] * 16,
      y: positions[i][1] * 16,
      hp,
      radius,
      tick: sim.tick,
    });
    sim.nextEntityId += 1;
  }
  const propPositions: [number, number][] = [[4, 9], [20, 9]];
  for (let i = 0; i < propPositions.length; i += 1) {
    const kind = (room.id + i) % 2 === 0 ? 'pot' : 'yarn_basket';
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind, x: propPositions[i][0] * 16, y: propPositions[i][1] * 16, hp: 10, radius: 7, tick: sim.tick });
    sim.nextEntityId += 1;
  }
}

function releasePlayerBullet(sim: StepSimulationState, b: BulletEntity): void {
  const pipeline = sim.pipelines[b.pipelineId];
  if (pipeline !== null && pipeline !== undefined) pipeline.refCount -= 1;
  releaseBullet(sim.bullets, b);
}

function clearRoomBullets(sim: StepSimulationState): void {
  let index = sim.bullets.liveHead;
  while (index >= 0) {
    const b = sim.bullets.items[index];
    const next = b.nextLive;
    releasePlayerBullet(sim, b);
    index = next;
  }
  index = sim.enemyBullets.liveHead;
  while (index >= 0) {
    const b = sim.enemyBullets.items[index];
    const next = b.nextLive;
    releaseBullet(sim.enemyBullets, b);
    index = next;
  }
}

function clearRoomEntities(sim: StepSimulationState): void {
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    const next = enemy.nextLive;
    releaseEnemy(sim.enemies, enemy);
    index = next;
  }
  sim.enemyBullets.liveHead = -1;
  sim.enemyBullets.liveTail = -1;
  sim.enemyBullets.liveCount = 0;
  sim.pickups.length = 0;
  sim.lures.length = 0;
  sim.sigils.length = 0;
  sim.boss = null;
}

function enterRoom(sim: StepSimulationState, roomId: number, enteredThrough: 'N' | 'E' | 'S' | 'W' | null): void {
  clearRoomBullets(sim);
  clearRoomEntities(sim);
  sim.roomId = roomId;
  const room = sim.dungeon.rooms[roomId];
  buildRoomGrid(room, sim.roomGrid);
  sim.doorsOpen = room.type !== 'combat' || room.cleared;
  setDoorsOpen(room, sim.roomGrid, sim.doorsOpen);
  if (enteredThrough !== null) {
    const pos = entryPosition(oppositeDir(enteredThrough));
    sim.player.x = pos.x;
    sim.player.y = pos.y;
    sim.player.vx = 0;
    sim.player.vy = 0;
  }
  spawnRoomEnemies(sim);
}

function dropRoomReward(sim: StepSimulationState): void {
  if (!sim.rng.loot.chance(0.45)) return;
  const roll = sim.rng.loot.next();
  const kind = roll < 0.4 ? 'heart' : roll < 0.7 ? 'can' : 'catnip';
  sim.pickups.push({ x: 12 * 16, y: 9 * 16, kind, charmIndex: -1 });
}

function processItemsAndInteract(sim: StepSimulationState, input: InputFrame): void {
  if (input.item === 1 && sim.items.can > 0 && sim.player.hp < sim.player.maxHp) {
    sim.items.can -= 1;
    sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 2);
    if (sim.rng.combat.next() < 0.35) {
      const equipped: number[] = [];
      for (let i = 0; i < sim.player.openSlots; i += 1) if (sim.player.charms[i] !== null) equipped.push(i);
      for (let i = equipped.length - 1; i > 0; i -= 1) {
        const j = Math.floor(sim.rng.combat.next() * (i + 1));
        const a = equipped[i];
        const b = equipped[j];
        const tmp = sim.player.charms[a];
        sim.player.charms[a] = sim.player.charms[b];
        sim.player.charms[b] = tmp;
      }
      applyPipelineToState(sim, sim.player.charms);
      sim.player.statuses.push({ id: 'nausea', ticksLeft: 90 });
    }
  } else if (input.item === 2 && sim.items.catnip > 0) {
    sim.items.catnip -= 1;
    let status = sim.player.statuses.find((entry) => entry.id === 'frenzy');
    if (status === undefined) {
      status = { id: 'frenzy', ticksLeft: 0 };
      sim.player.statuses.push(status);
    }
    status.ticksLeft = 480;
  } else if (input.item === 3 && sim.items.can > 0) {
    sim.items.can -= 1;
    sim.lures.push({ x: sim.player.x + cosApprox(sim.player.aim) * 96, y: sim.player.y + sinApprox(sim.player.aim) * 96, ticksLeft: 210 });
  }

  const room = sim.dungeon.rooms[sim.roomId];
  if (input.interact && !room.rewardTaken) {
    const dx = sim.player.x - 12 * 16;
    const dy = sim.player.y - 9 * 16;
    if (room.type === 'treasure' && dx * dx + dy * dy < 42 * 42) {
      const all: (typeof sim.player.charms[number])[] = ['cracked_bell', 'ricochet_claw', 'hairball_sac', 'soul_collar', 'twin_button', 'blood_fang', 'heavy_yarn', 'needle_pin', 'return_spool', 'orbit_whisker', 'catnip_ember', 'pentagram_stamp'];
      for (let tries = 0; tries < 12; tries += 1) {
        const charm = all[Math.floor(sim.rng.loot.next() * all.length)];
        for (let i = 0; i < sim.player.openSlots; i += 1) {
          if (sim.player.charms[i] === null) {
            const slots = Array.from(sim.player.charms);
            slots[i] = charm;
            applyPipelineToState(sim, slots);
            room.rewardTaken = true;
            tries = 12;
            break;
          }
        }
        if (room.rewardTaken) break;
      }
    } else if (room.type === 'altar' && dx * dx + dy * dy < 42 * 42 && sim.player.hp > 2) {
      sim.player.hp -= 2;
      if (sim.player.x < 12 * 16) {
        const rare = ['orbit_whisker', 'catnip_ember', 'pentagram_stamp'] as const;
        const charm = rare[Math.floor(sim.rng.loot.next() * rare.length)];
        for (let i = 0; i < sim.player.openSlots; i += 1) {
          if (sim.player.charms[i] === null) {
            const slots = Array.from(sim.player.charms);
            slots[i] = charm;
            applyPipelineToState(sim, slots);
            break;
          }
        }
      } else if (sim.player.openSlots < 6) {
        sim.player.openSlots += 1;
      }
      room.rewardTaken = true;
    }
  }
}

function updatePickupsAndLures(sim: StepSimulationState): void {
  for (let i = sim.lures.length - 1; i >= 0; i -= 1) {
    sim.lures[i].ticksLeft -= 1;
    if (sim.lures[i].ticksLeft <= 0) sim.lures.splice(i, 1);
  }
  for (let i = sim.pickups.length - 1; i >= 0; i -= 1) {
    const pickup = sim.pickups[i];
    const dx = pickup.x - sim.player.x;
    const dy = pickup.y - sim.player.y;
    if (dx * dx + dy * dy < 14 * 14) {
      if (pickup.kind === 'heart') sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 2);
      else if (pickup.kind === 'can') sim.items.can = Math.min(3, sim.items.can + 1);
      else if (pickup.kind === 'catnip') sim.items.catnip = Math.min(3, sim.items.catnip + 1);
      sim.pickups.splice(i, 1);
    }
  }
}

function updateRoomLogic(sim: StepSimulationState): void {
  const room = sim.dungeon.rooms[sim.roomId];
  if (room.type === 'boss' && !room.cleared && hostileCount(sim) === 0 && sim.tick > 30) {
    room.cleared = true;
    sim.boss = null;
    sim.phase = 'victory';
    return;
  }
  if (room.type === 'combat' && !room.cleared && hostileCount(sim) === 0 && sim.tick > 30) {
    room.cleared = true;
    sim.doorsOpen = true;
    setDoorsOpen(room, sim.roomGrid, true);
    pushEvent(sim.events, EV_DOOR, sim.player.x, sim.player.y, room.id, 1);
    dropRoomReward(sim);
  }
  if (!sim.doorsOpen) return;
  const dir = tileDoorDirection(sim.player.x, sim.player.y);
  if (dir === null) return;
  const next = room.doors[dir];
  if (next !== null && next !== sim.roomId) enterRoom(sim, next, dir);
}

function updateEnemies(sim: StepSimulationState): void {
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    const next = enemy.nextLive;
    if (!enemy.alive) {
      index = next;
      continue;
    }
    if (enemy.burnTicks > 0) {
      enemy.burnTicks -= 1;
      enemy.burnTickTimer -= 1;
      if (enemy.burnTickTimer <= 0) {
        enemy.hp -= numberParam(charmParams('catnip_ember'), 'burnTickDamage', 4) * Math.max(1, enemy.burnStacks);
        enemy.burnTickTimer = 30;
        enemy.flashTicks = Math.max(enemy.flashTicks, 3);
        if (enemy.hp <= 0) {
          killEnemy(sim, enemy);
          index = next;
          continue;
        }
      }
      if (enemy.burnTicks === 0) {
        enemy.burnTickTimer = 0;
        enemy.burnStacks = 0;
      }
    }

    let targetX = sim.player.x;
    let targetY = sim.player.y;
    for (const lure of sim.lures) {
      const dx = lure.x - enemy.x;
      const dy = lure.y - enemy.y;
      if (dx * dx + dy * dy < 120 * 120 && enemy.kind !== 'eye_acolyte' && enemy.kind !== 'bell_preacher') {
        targetX = lure.x;
        targetY = lure.y;
      }
    }
    const dx = targetX - enemy.x;
    const dy = targetY - enemy.y;
    const dist = Math.sqrt(dx * dx + dy * dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const slowRatio = numberParam(charmParams('catnip_ember'), 'slowRatio', 0.25);
    const slow = enemy.slowTicks > 0 ? 1 - slowRatio : 1;
    enemy.aiTicks += 1;
    enemy.aimX = ux;
    enemy.aimY = uy;
    let mx = enemy.vx;
    let my = enemy.vy;

    if (enemy.kind === 'gray_rat' || enemy.kind === 'cult_rat') {
      if (enemy.kind === 'cult_rat' && dist < 75 && enemy.aiState === 0) {
        enemy.aiState = 1;
        enemy.aiTicks = 0;
      }
      if (enemy.aiState === 1) {
        if (enemy.aiTicks >= 18) {
          enemy.aiState = 2;
          enemy.aiTicks = 0;
          enemy.vx = ux * 3.1;
          enemy.vy = uy * 3.1;
        }
      } else if (enemy.aiState === 2) {
        if (enemy.aiTicks > 12) {
          enemy.aiState = 0;
          enemy.aiTicks = 0;
          enemy.vx *= 0.2;
          enemy.vy *= 0.2;
        }
      } else {
        mx += ux * (enemy.kind === 'cult_rat' ? 0.78 : 0.48) * slow;
        my += uy * (enemy.kind === 'cult_rat' ? 0.78 : 0.48) * slow;
      }
    } else if (enemy.kind === 'eye_turret') {
      enemy.fireTimer += 1;
      if (enemy.fireTimer >= 108) {
        enemy.fireTimer = 0;
        spawnEyeBullet(sim, enemy);
      }
    } else if (enemy.kind === 'eye_acolyte') {
      mx += (-uy * 0.36 + (dist > 120 ? ux * 0.18 : dist < 80 ? -ux * 0.22 : 0)) * slow;
      my += (ux * 0.36 + (dist > 120 ? uy * 0.18 : dist < 80 ? -uy * 0.22 : 0)) * slow;
      enemy.fireTimer += 1;
      if (enemy.fireTimer >= 96) {
        enemy.aiState = 1;
        enemy.aiTicks = 0;
        enemy.fireTimer = 0;
      }
      if (enemy.aiState === 1 && enemy.aiTicks >= 33) {
        enemy.aiState = 0;
        spawnEnemyShot(sim, enemy.x, enemy.y, atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x), 0.9, 8, 300);
      }
    } else if (enemy.kind === 'yarn_bomber') {
      mx += ux * 0.34 * slow;
      my += uy * 0.34 * slow;
      if ((dist < 34 || enemy.hp < enemy.maxHp * 0.35) && enemy.aiState === 0) {
        enemy.aiState = 1;
        enemy.aiTicks = 0;
      }
      if (enemy.aiState === 1 && enemy.aiTicks >= 36) {
        enemy.hp = 0;
        killEnemy(sim, enemy);
        index = next;
        continue;
      }
    } else if (enemy.kind === 'cone_knight') {
      mx += ux * 0.32 * slow;
      my += uy * 0.32 * slow;
    } else if (enemy.kind === 'grand_vacuum') {
      if (sim.boss !== null) {
        sim.boss.hp = enemy.hp;
        sim.boss.attackTicks += 1;
        if (enemy.hp <= 210 && !sim.boss.transformed) {
          sim.boss.transformed = true;
          sim.boss.phase = 2;
          enemy.flashTicks = 36;
          for (let i = 0; i < 2; i += 1) {
            spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: enemy.x + (i === 0 ? -42 : 42), y: enemy.y + 28, hp: 26, radius: 7, tick: sim.tick });
            sim.nextEntityId += 1;
          }
        }
        if (sim.boss.phase === 1) {
          const t = sim.boss.attackTicks % 330;
          if (t < 36) {
            enemy.aiState = 1;
          } else if (t < 180) {
            enemy.aiState = 0;
            sim.player.vx += (enemy.x - sim.player.x) / 900;
            sim.player.vy += (enemy.y - sim.player.y) / 900;
            if (t % 34 === 0) spawnEnemyShot(sim, enemy.x + (t % 68 === 0 ? -34 : 34), enemy.y, atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x), 0.68, 7, 260);
          } else if (t < 260) {
            enemy.aiState = 0;
            if (t % 22 === 0) {
              const base = atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x);
              for (let i = -2; i <= 2; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, base + i * 0.18, 1.25, 4, 210);
            }
          } else if (t === 260) {
            enemy.aiState = 2;
            enemy.aiTicks = 0;
            enemy.vx = ux * 3.8;
            enemy.vy = uy * 3.8;
          } else if (t > 300) {
            enemy.vx = 0;
            enemy.vy = 0;
          }
        } else {
          if (enemy.aiState === 3 && enemy.aiTicks >= 54) {
            enemy.aiState = 0;
            enemy.aiTicks = 0;
          }
          if (sim.boss.attackTicks % 8 === 0) {
            const base = sim.boss.attackTicks * 0.055;
            spawnEnemyShot(sim, enemy.x, enemy.y, base, 0.92, 4, 330);
            spawnEnemyShot(sim, enemy.x, enemy.y, base + Math.PI, 0.92, 4, 330);
          }
          sim.player.vx += (enemy.x - sim.player.x) / 1300;
          sim.player.vy += (enemy.y - sim.player.y) / 1300;
        }
      }
    } else if (enemy.kind === 'bell_preacher') {
      if (enemy.aiTicks >= 192 && enemy.aiState === 0) {
        enemy.x = 4 * 16 + sim.rng.ai.next() * 16 * 16;
        enemy.y = 3 * 16 + sim.rng.ai.next() * 12 * 16;
        if (circleHitsSolid(sim.roomGrid, enemy.x, enemy.y, enemy.radius)) {
          enemy.x = 12 * 16;
          enemy.y = 9 * 16;
        }
        enemy.aiTicks = 0;
        enemy.aiState = 1;
      }
      if (enemy.aiState === 1) {
        if (enemy.aiTicks >= 45) {
          const base = atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x);
          for (let i = -1; i <= 1; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, base + i * 0.22, 1.35, 4, 220);
          enemy.aiState = 0;
          enemy.aiTicks = 0;
        }
      }
    }

    const beforeX = enemy.x;
    const beforeY = enemy.y;
    const chargeSpeed = enemy.kind === 'grand_vacuum' && enemy.aiState === 2 ? Math.sqrt(enemy.vx * enemy.vx + enemy.vy * enemy.vy) : 0;
    if (enemy.aiState !== 1 && enemy.aiState !== 2) moveCircleAxisSeparated(sim.roomGrid, enemy, mx, my, enemy.radius);
    else moveCircleAxisSeparated(sim.roomGrid, enemy, enemy.vx, enemy.vy, enemy.radius);
    if (enemy.kind === 'grand_vacuum' && enemy.aiState === 2 && chargeSpeed > 0) {
      const moved = Math.sqrt((enemy.x - beforeX) * (enemy.x - beforeX) + (enemy.y - beforeY) * (enemy.y - beforeY));
      if (moved < chargeSpeed * 0.45) {
        enemy.aiState = 3;
        enemy.aiTicks = 0;
        enemy.vx = 0;
        enemy.vy = 0;
        enemy.flashTicks = Math.max(enemy.flashTicks, 12);
      }
    }
    enemy.vx *= 0.82;
    enemy.vy *= 0.82;
    if (enemy.flashTicks > 0) enemy.flashTicks -= 1;
    if (enemy.slowTicks > 0) enemy.slowTicks -= 1;

    const pdx = enemy.x - sim.player.x;
    const pdy = enemy.y - sim.player.y;
    const rr = enemy.radius + 6;
    if (enemy.kind !== 'candle' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket' && pdx * pdx + pdy * pdy < rr * rr && sim.player.iframes <= 0) {
      sim.player.hp = Math.max(0, sim.player.hp - 1);
      sim.player.iframes = 60;
      pushEvent(sim.events, EV_HIT, sim.player.x, sim.player.y, sim.player.hp, 1);
      if (sim.player.hp <= 0) sim.phase = 'dead';
    }
    index = next;
  }
}

function updateSigils(sim: StepSimulationState): void {
  for (let i = sim.sigils.length - 1; i >= 0; i -= 1) {
    const sigil = sim.sigils[i];
    sigil.ticksLeft -= 1;
    sigil.tickTimer -= 1;
    if (sigil.tickTimer <= 0) {
      sigil.tickTimer = 24;
      let enemyIndex = sim.enemies.liveHead;
      while (enemyIndex >= 0) {
        const enemy = sim.enemies.items[enemyIndex];
        const next = enemy.nextLive;
        const dx = enemy.x - sigil.x;
        const dy = enemy.y - sigil.y;
        if (dx * dx + dy * dy <= sigil.radius * sigil.radius) {
          enemy.hp -= sigil.tickDamage;
          enemy.flashTicks = 4;
          if (enemy.hp <= 0) {
            killEnemy(sim, enemy);
          }
        }
        enemyIndex = next;
      }
    }
    if (sigil.ticksLeft <= 0) sim.sigils.splice(i, 1);
  }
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
  if (sim.phase !== 'playing') {
    sim.tick = (sim.tick + 1) as Tick;
    return;
  }
  if (sim.hitstopCooldown > 0) sim.hitstopCooldown -= 1;

  if (input.swapA >= 0 && input.swapB >= 0) {
    if (input.swapA > 5 || input.swapB > 5) throw new Error('swap slots must be 0..5 or -1');
    if (input.swapA < sim.player.openSlots && input.swapB < sim.player.openSlots) {
      const nextSlots = Array.from(sim.player.charms);
      const tmp = nextSlots[input.swapA];
      nextSlots[input.swapA] = nextSlots[input.swapB];
      nextSlots[input.swapB] = tmp;
      applyPipelineToState(sim, nextSlots);
    }
  }

  processItemsAndInteract(sim, input);
  const stats = deriveStats(sim.player.base, sim.player.statuses);
  if (!input.autoAim) sim.player.aim = snapCardinal(angleFromQuantum(input.aim));
  movePlayer(sim.player, sim.roomGrid, input, stats);
  stepScarfSim(sim.scarf, sim.player.x, sim.player.y, sim.player.aim);

  let firedThisTick = false;
  if (sim.player.fireCooldown > 0) sim.player.fireCooldown -= 1;
  if (input.fire && sim.player.fireCooldown <= 0) {
    firedThisTick = firePipeline(sim);
    if (firedThisTick) sim.player.demonFaceTicks = Math.max(sim.player.demonFaceTicks, DEMON_FACE_FIRE_TICKS);
  }

  let bulletIndex = sim.bullets.liveHead;
  while (bulletIndex >= 0) {
    const b = sim.bullets.items[bulletIndex];
    const next = b.nextLive;
    b.elapsed += 1;
    applyTravel(sim, b);
    moveBullet(sim, b);

    if (b.ending === 'wall') {
      const segment = segmentFor(sim, b);
      if (segment.triggerId === 'ricochet_claw') spawnTriggerChildren(sim, b, 'wall');
      pushEvent(sim.events, EV_WALL, b.x, b.y, b.id, 0);
    }

    if (b.ending === null) {
      b.vz -= BASE_SHOT.gravity;
      b.z += b.vz;
      if (b.z <= 0) {
        b.z = 0;
        b.ending = 'expire';
        pushEvent(sim.events, EV_EXPIRE, b.x, b.y, b.id, 1);
      }
    }

    if (b.ending === null) hitEnemies(sim, b);

    if (b.ending === null) {
      b.life -= 1;
      if (b.life <= 0) {
        b.ending = 'expire';
        pushEvent(sim.events, EV_EXPIRE, b.x, b.y, b.id, 0);
      }
    }
    if (b.ending !== null && b.ending !== 'hit') processExpiredBullet(sim, b);
    bulletIndex = next;
  }
  processTerminated(sim);

  processEnemyBullets(sim);
  updateEnemies(sim);
  updateSigils(sim);

  for (let i = 0; i < sim.player.statuses.length; i += 1) {
    if (sim.player.statuses[i].ticksLeft > 0) sim.player.statuses[i].ticksLeft -= 1;
  }
  if (!firedThisTick && sim.player.demonFaceTicks > 0) sim.player.demonFaceTicks -= 1;
  if (sim.player.iframes > 0) sim.player.iframes -= 1;
  if (sim.player.grazeChargeTicks > 0) sim.player.grazeChargeTicks -= 1;
  if (sim.player.grazeFlashTicks > 0) sim.player.grazeFlashTicks -= 1;

  updatePickupsAndLures(sim);
  updateRoomLogic(sim);
  if (sim.bullets.liveCount > sim.counters.maxLiveBullets) sim.counters.maxLiveBullets = sim.bullets.liveCount;
  sim.counters.droppedSpawns = sim.bullets.droppedSpawns;
  sim.tick = (sim.tick + 1) as Tick;
}
