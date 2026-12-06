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
import { releaseEnemy } from '../enemies/pool';
import type { EnemyEntity, EnemyPool } from '../enemies/types';
import { deriveStats } from '../player/stats';
import type { PlayerState } from '../player/types';
import type { RngStreams } from '../rng/types';
import type { SigilState } from '../sigils';
import { distancePointToSegmentSq, stepScarfSim, type ScarfSimState } from '../scarf';
import { addSigil } from '../sigils';
import { clearEvents, EV_DEATH, EV_EXPIRE, EV_FIRE, EV_GRAZE, EV_HIT, EV_WALL, pushEvent, type SimEventBuffer } from './events';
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
  sigils: SigilState[];
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number };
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
    if (b.ending !== null) {
      const pipeline = sim.pipelines[b.pipelineId];
      if (pipeline !== null && pipeline !== undefined) pipeline.refCount -= 1;
      releaseBullet(sim.bullets, b);
    }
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
        releaseEnemy(sim.enemies, enemy);
        sim.counters.kills += 1;
        sim.hitstop = 2;
        pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, enemy.kind === 'candle' ? 1 : 0);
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

function updateEnemies(sim: StepSimulationState): void {
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    const enemy = sim.enemies.items[index];
    const next = enemy.nextLive;
    if (enemy.burnTicks > 0) {
      enemy.burnTicks -= 1;
      enemy.burnTickTimer -= 1;
      if (enemy.burnTickTimer <= 0) {
        enemy.hp -= numberParam(charmParams('catnip_ember'), 'burnTickDamage', 4) * Math.max(1, enemy.burnStacks);
        enemy.burnTickTimer = 30;
        enemy.flashTicks = Math.max(enemy.flashTicks, 3);
        if (enemy.hp <= 0) {
          releaseEnemy(sim.enemies, enemy);
          sim.counters.kills += 1;
          pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, 0);
        }
      }
      if (enemy.burnTicks === 0) {
        enemy.burnTickTimer = 0;
        enemy.burnStacks = 0;
      }
    }
    if (enemy.alive) {
      let moveX = enemy.vx;
      let moveY = enemy.vy;
      if (enemy.kind === 'gray_rat') {
        const dx = sim.player.x - enemy.x;
        const dy = sim.player.y - enemy.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const slowRatio = numberParam(charmParams('catnip_ember'), 'slowRatio', 0.25);
        const slow = enemy.slowTicks > 0 ? 1 - slowRatio : 1;
        moveX += (dx / dist) * 0.48 * slow;
        moveY += (dy / dist) * 0.48 * slow;
      } else if (enemy.kind === 'eye_turret') {
        enemy.fireTimer += 1;
        if (enemy.fireTimer >= 108) {
          enemy.fireTimer = 0;
          spawnEyeBullet(sim, enemy);
        }
      }
      moveCircleAxisSeparated(sim.roomGrid, enemy, moveX, moveY, enemy.radius);
      enemy.vx *= 0.82;
      enemy.vy *= 0.82;
      if (enemy.flashTicks > 0) enemy.flashTicks -= 1;
      if (enemy.slowTicks > 0) enemy.slowTicks -= 1;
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
            releaseEnemy(sim.enemies, enemy);
            sim.counters.kills += 1;
            pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, 0);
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
    const nextSlots = Array.from(sim.player.charms);
    const tmp = nextSlots[input.swapA];
    nextSlots[input.swapA] = nextSlots[input.swapB];
    nextSlots[input.swapB] = tmp;
    applyPipelineToState(sim, nextSlots);
  }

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

  if (sim.bullets.liveCount > sim.counters.maxLiveBullets) sim.counters.maxLiveBullets = sim.bullets.liveCount;
  sim.counters.droppedSpawns = sim.bullets.droppedSpawns;
  sim.tick = (sim.tick + 1) as Tick;
}
