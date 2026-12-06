import {
  BASE_SHOT,
  DEMON_FACE_FIRE_TICKS,
  MAX_GENERATION,
  PIPELINE_TABLE_CAP,
  FIRE_INTERVAL,
  FIRE_BUFFER_TICKS,
  PLAYER_HURT_OFFSET_Y,
  PLAYER_HURT_RADIUS,
  HP_PER_HEART,
} from '../../data/tuning';
import { releaseBullet, spawnBullet, type SpawnSpec } from '../bullets/pool';
import type { BulletEntity, BulletPool } from '../bullets/types';
import { moveBulletWithWalls } from '../bullets/motion';
import { circleHitsSolid, type TileGrid } from '../collision/tiles';
import { angleFromQuantum, cosApprox, normalizeAngle, sinApprox, HALF_PI, atan2Approx } from '../math/trig';
import { CHARM_DEFS, compilePipeline, tieredParams } from '../pipeline/compile';
import { draftForSegment, segmentHas, type BulletDraft } from '../pipeline/draft';
import type { ScarfPipeline, CharmId, CompiledSegment } from '../pipeline/types';
import { moveCircleAxisSeparated, movePlayer } from '../player/move';
import { releaseEnemy, spawnEnemy } from '../enemies/pool';
import type { EnemyEntity, EnemyPool, LureState, PickupState, TurretState } from '../enemies/types';
import { deriveStats } from '../player/stats';
import type { PlayerState } from '../player/types';
import type { RngStreams } from '../rng/types';
import type { SigilState } from '../sigils';
import type { DungeonGraph } from '../dungeon/types';
import { buildRoomGrid, entryPosition, setDoorsOpen, tileDoorDirection } from '../dungeon/rooms';
import { generateDungeon, oppositeDir } from '../dungeon/generate';
import { distancePointToSegmentSq, stepScarfSim, type ScarfSimState } from '../scarf';
import { cardFromId, createCasinoState, type CasinoState, cardId, rollDraftIds, type DraftState } from '../pipeline/gacha';
import { addSigil } from '../sigils';
import { clearEvents, EV_AWAKEN, EV_CASINO, EV_DEATH, EV_DOOR, EV_EXPIRE, EV_FIRE, EV_GRAZE, EV_HIT, EV_PLAYER_HIT, EV_WALL, pushEvent, type SimEventBuffer } from './events';
import { SIM_DT, type FixedDt, type Generation, type InputFrame, type Tick } from './types';

type MutableSpawnSpec = { -readonly [K in keyof SpawnSpec]: SpawnSpec[K] };

export interface StepSimulationState {
  tick: Tick;
  readonly seed: number;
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
  boss: import('../enemies/types').BossState | null;
  sigils: SigilState[];
  turrets: TurretState[];
  counters: { droppedSpawns: number; generationBlocked: number; maxLiveBullets: number; kills: number; grazes: number; leechKills: number; leechBossHits: number; star2Merges: number; star3Merges: number } ;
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
  if (triggerId === 'mirror_yarn' && mode !== 'hit' && mode !== 'kill') return;
  if (triggerId === 'static_fur' && mode !== 'hit' && mode !== 'kill') return;
  if (triggerId === 'mimic_stitch' && mode !== 'expire') return;

  const next = pipeline.segments[parent.segment + 1];
  if (next === undefined) return;
  const draft = draftForSegment(next, 0.6 + sim.rng.combat.next() * 1.5);
  const triggerTier = segment.triggerTier;
  const params = charmParams(triggerId, triggerTier);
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
    } else if (triggerId === 'mirror_yarn') {
      const reflected = atan2Approx(-parent.vy, -parent.vx);
      baseAngle = triggerTier >= 3 && numberParam(params, 'crossFire', 0) === 1 ? reflected + i * HALF_PI : reflected;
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
      if (triggerId === 'cracked_bell' && triggerTier >= 3) child.charmState[5] = numberParam(params, 'childHoming', 2.5);
      if (triggerId === 'ricochet_claw' && triggerTier >= 3 && mode === 'wall') child.charmState[5] = numberParam(params, 'childHoming', 3);
      child.charmState[6] = draft.crit;
      if (segmentHas(next, 'orbit_whisker') && modifierTier(next, 'orbit_whisker') >= 3 && numberParam(charmParams('orbit_whisker', 3), 'twinOrbit', 0) === 1) {
        sim.scratchFireSpec.id = sim.nextEntityId;
        sim.nextEntityId += 1;
        const twin = spawnBullet(sim.bullets, sim.scratchFireSpec);
        if (twin !== null) {
          pipeline.refCount += 1;
          configureTravelState(sim, twin);
          twin.charmState[0] = 2;
          twin.charmState[6] = draft.crit;
        }
      }
    }
  }
}

function charmParams(id: CharmId, tier: 1 | 2 | 3 = 1): Readonly<Record<string, number | string | boolean>> {
  return tieredParams(id, tier);
}

function modifierTier(segment: CompiledSegment, id: CharmId): 1 | 2 | 3 {
  const idx = segment.modifierIds.indexOf(id);
  if (idx < 0) return 1;
  return segment.modifierTiers[idx] ?? 1;
}

function aoeDamage(sim: StepSimulationState, x: number, y: number, radius: number, damage: number, excludeId: number): void {
  let enemyIndex = sim.enemies.liveHead;
  while (enemyIndex >= 0) {
    const enemy = sim.enemies.items[enemyIndex];
    const next = enemy.nextLive;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    if (enemy.id !== excludeId && enemy.alive && dx * dx + dy * dy <= radius * radius) {
      enemy.hp -= damage;
      enemy.flashTicks = Math.max(enemy.flashTicks, 4);
      pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, damage);
      if (enemy.hp <= 0) killEnemy(sim, enemy);
    }
    enemyIndex = next;
  }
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
  if (segment.triggerId === 'mimic_stitch') {
    const params = charmParams('mimic_stitch', segment.triggerTier);
    if (sim.turrets.length < Math.round(numberParam(params, 'maxActiveTurrets', 6)) && pipelineFor(sim, b).segments[b.segment + 1] !== undefined) {
      sim.turrets.push({
        x: b.x,
        y: b.y,
        ticksLeft: Math.round(numberParam(params, 'turretDurationSec', 1.8) * 60),
        fireTimer: 0,
        shots: 0,
        tier: segment.triggerTier,
        damageScale: numberParam(params, 'damageScale', 0.75),
        pipelineId: b.pipelineId,
        segment: b.segment + 1,
      });
    }
  }
  if (segment.triggerId !== 'mimic_stitch') spawnTriggerChildren(sim, b, 'expire');
  if (segment.triggerId === 'hairball_sac' && segment.triggerTier >= 3) {
    const params = charmParams('hairball_sac', 3);
    addSigil(
      sim.sigils,
      b.x,
      b.y,
      numberParam(params, 'tarRadius', 30),
      Math.round(numberParam(params, 'tarDurationSec', 1.6) * 60),
      30,
      numberParam(params, 'tarTickDamage', 3),
      12,
      1,
    );
  }
  if (segmentHas(segment, 'pentagram_stamp')) {
    const stampTier = modifierTier(segment, 'pentagram_stamp');
    const params = charmParams('pentagram_stamp', stampTier);
    addSigil(
      sim.sigils,
      b.x,
      b.y,
      numberParam(params, 'sigilRadiusPx', 42),
      Math.round(numberParam(params, 'durationSec', 2.2) * 60),
      Math.round(numberParam(params, 'tickIntervalSec', 0.4) * 60),
      numberParam(params, 'tickDamage', 6),
      Math.round(numberParam(params, 'maxActiveSigils', 12)),
      stampTier,
      numberParam(params, 'zapDamage', 0),
      Math.max(1, Math.round(numberParam(params, 'zapIntervalSec', 1) * 60)),
      Math.round(numberParam(params, 'slowInside', 0)),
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
  const compiled = compilePipeline(selected, slots, sim.player.slotTiers);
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
  const draft = draftForSegment(segment, 0.6 + sim.rng.combat.next() * 1.5);
  const grazeActive = sim.player.grazeChargeTicks > 0;
  if (grazeActive) draft.damage *= sim.player.grazeDamageMult;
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
    spawned.charmState[6] = draft.crit;
    if (segmentHas(segment, 'orbit_whisker') && modifierTier(segment, 'orbit_whisker') >= 3 && numberParam(charmParams('orbit_whisker', 3), 'twinOrbit', 0) === 1) {
      sim.scratchFireSpec.id = sim.nextEntityId;
      sim.nextEntityId += 1;
      const twin = spawnBullet(sim.bullets, sim.scratchFireSpec);
      if (twin !== null) {
        sim.pipeline.refCount += 1;
        configureTravelState(sim, twin);
        twin.charmState[0] = 2;
        twin.charmState[6] = draft.crit;
      }
    }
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
    cooldownSec *= stats.fireInterval / FIRE_INTERVAL;
    if (sim.player.grazeCooldownDiscount) cooldownSec *= 0.5;
    sim.player.fireCooldown = cooldownSec * 60;
    sim.player.grazeCooldownDiscount = false;
    sim.player.grazeChargeTicks = 0;
  }
  return fired;
}

function applyBurn(segment: CompiledSegment, enemy: EnemyEntity): void {
  if (!segmentHas(segment, 'catnip_ember')) return;
  const params = charmParams('catnip_ember', modifierTier(segment, 'catnip_ember'));
  const wasBurning = enemy.burnTicks > 0;
  enemy.burnTicks = Math.max(enemy.burnTicks, Math.round(numberParam(params, 'burnDurationSec', 3) * 60));
  if (!wasBurning) enemy.burnTickTimer = Math.max(1, Math.round(numberParam(params, 'burnTickIntervalSec', 0.5) * 60));
  enemy.burnStacks = Math.min(Math.round(numberParam(params, 'maxStacks', 3)), enemy.burnStacks + 1);
  enemy.slowTicks = Math.max(enemy.slowTicks, enemy.burnTicks);
}

function applyStaticChain(sim: StepSimulationState, b: BulletEntity, source: EnemyEntity): void {
  const segment = segmentFor(sim, b);
  if (segment.triggerId !== 'static_fur') return;
  const params = charmParams('static_fur', segment.triggerTier);
  const radius = numberParam(params, 'chainRadiusPx', 76);
  const maxTargets = Math.max(1, Math.round(numberParam(params, 'chainCount', 2)));
  const damage = b.damage * numberParam(params, 'chainDamageRatio', 0.5);
  const targets: EnemyEntity[] = [];
  let index = sim.enemies.liveHead;
  while (index >= 0 && targets.length < maxTargets) {
    const enemy = sim.enemies.items[index];
    const dx = enemy.x - source.x;
    const dy = enemy.y - source.y;
    if (enemy !== source && enemy.alive && dx * dx + dy * dy <= radius * radius) targets.push(enemy);
    index = enemy.nextLive;
  }
  const paralyze = Math.round(numberParam(params, 'paralyzeTicks', 0));
  for (const enemy of targets) {
    enemy.hp -= damage;
    enemy.flashTicks = 5;
    if (paralyze > 0) {
      enemy.slowTicks = Math.max(enemy.slowTicks, paralyze);
      enemy.vx = 0;
      enemy.vy = 0;
    }
    pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, damage);
    if (enemy.hp <= 0) killEnemy(sim, enemy);
  }
}

function grantYarnLeech(sim: StepSimulationState, bossHit: boolean): void {
  const slot = sim.player.charms.indexOf('yarn_leech');
  if (slot < 0) return;
  const tier = sim.player.slotTiers[slot];
  const params = charmParams('yarn_leech', tier);
  if (bossHit) sim.counters.leechBossHits += 1;
  else sim.counters.leechKills += 1;
  const bossNeed = Math.max(1, Math.round(numberParam(params, 'bossHitsPerHeal', 24)));
  const killNeed = Math.max(1, Math.round(numberParam(params, 'killsPerHeal', 8)));
  if (sim.counters.leechBossHits >= bossNeed || sim.counters.leechKills >= killNeed) {
    sim.counters.leechBossHits = 0;
    sim.counters.leechKills = 0;
    const heal = numberParam(params, 'healAmount', 1);
    if (tier >= 3 && numberParam(params, 'overhealToShield', 0) === 1 && sim.player.hp >= sim.player.maxHp) {
      gainShield(sim, heal * 2);
    } else {
      sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + heal);
    }
  }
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
      const damage = enemy.kind === 'grand_clipper' && enemy.aiState === 3 ? b.damage * 1.5 : b.damage;
      enemy.hp -= damage;
      enemy.flashTicks = 6;
      applyBurn(segment, enemy);
      const realEnemy = enemy.kind !== 'candle' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket'
        && enemy.kind !== 'grand_vacuum' && enemy.kind !== 'grand_clipper';
      if (b.knockback !== 0 || realEnemy) {
        const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
        const impulse = b.knockback !== 0 ? Math.max(0.14, b.knockback / 60) : 0.14;
        enemy.vx += (b.vx / speed) * impulse;
        enemy.vy += (b.vy / speed) * impulse;
      }
      pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, damage);
      applyStaticChain(sim, b, enemy);
      const fangTier = modifierTier(segment, 'blood_fang');
      if (fangTier >= 3 && segmentHas(segment, 'blood_fang')) {
        enemy.burnTicks = Math.max(enemy.burnTicks, Math.round(numberParam(charmParams('blood_fang', 3), 'bleedDurationSec', 2) * 60));
        enemy.burnStacks = Math.max(1, enemy.burnStacks);
        if (enemy.burnTickTimer <= 0) enemy.burnTickTimer = 30;
      }
      if (b.charmState[6] === 1 && segmentHas(segment, 'bone_dice') && modifierTier(segment, 'bone_dice') >= 3) {
        const diceParams = charmParams('bone_dice', 3);
        aoeDamage(sim, b.x, b.y, numberParam(diceParams, 'critExplosionRadius', 52), damage * numberParam(diceParams, 'critExplosionScale', 0.6), enemy.id);
      }
      if (enemy.kind === 'grand_vacuum' || enemy.kind === 'grand_clipper') grantYarnLeech(sim, true);
      let killed = false;
      if (enemy.hp <= 0) {
        killed = true;
        sim.hitstop = 2;
        killEnemy(sim, enemy);
        if (fangTier >= 3 && segmentHas(segment, 'blood_fang') && b.generation < MAX_GENERATION) {
          const orbDamage = damage * numberParam(charmParams('blood_fang', 3), 'orbDamageScale', 0.4);
          for (let orb = 0; orb < 2; orb += 1) {
            const spec = sim.scratchFireSpec;
            spec.id = sim.nextEntityId;
            sim.nextEntityId += 1;
            spec.owner = 'player';
            spec.generation = MAX_GENERATION;
            spec.pipelineId = b.pipelineId;
            spec.segment = b.segment;
            spec.x = enemy.x;
            spec.y = enemy.y;
            const orbAngle = orb === 0 ? 0 : Math.PI;
            spec.vx = cosApprox(orbAngle) * 2.2;
            spec.vy = sinApprox(orbAngle) * 2.2;
            spec.z = 0;
            spec.vz = 0;
            spec.originAngle = orbAngle;
            spec.radius = 3;
            spec.damage = orbDamage;
            spec.life = 90;
            spec.pierce = 0;
            spec.knockback = 0;
            spec.tick = sim.tick;
            const orbBullet = spawnBullet(sim.bullets, spec);
            if (orbBullet !== null) {
              const pipeline = pipelineFor(sim, b);
              pipeline.refCount += 1;
              orbBullet.charmState[5] = 5;
            }
          }
        }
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
  if (segmentHas(segment, 'gravity_knot')) {
    const gravTier = modifierTier(segment, 'gravity_knot');
    const params = charmParams('gravity_knot', gravTier);
    const radius = numberParam(params, 'pullRadiusPx', 68);
    const pull = numberParam(params, 'pullForce', 140) / 60;
    const crushRadius = numberParam(params, 'crushRadius', 0);
    const crushInterval = Math.max(1, Math.round(numberParam(params, 'crushIntervalTicks', 18)));
    let enemyIndex = sim.enemies.liveHead;
    while (enemyIndex >= 0) {
      const enemy = sim.enemies.items[enemyIndex];
      const nextEnemy = enemy.nextLive;
      const dx = b.x - enemy.x;
      const dy = b.y - enemy.y;
      const d2 = dx * dx + dy * dy;
      if (enemy.alive && d2 > 1 && d2 <= radius * radius) {
        const dist = Math.sqrt(d2);
        enemy.vx += (dx / dist) * pull;
        enemy.vy += (dy / dist) * pull;
      }
      if (gravTier >= 3 && crushRadius > 0 && enemy.alive && d2 <= crushRadius * crushRadius && sim.tick % crushInterval === 0) {
        enemy.hp -= numberParam(params, 'crushDamage', 2);
        enemy.flashTicks = Math.max(enemy.flashTicks, 3);
        if (enemy.hp <= 0) killEnemy(sim, enemy);
      }
      enemyIndex = nextEnemy;
    }
  }
  if (segmentHas(segment, 'return_spool')) {
    const spoolTier = modifierTier(segment, 'return_spool');
    const params = charmParams('return_spool', spoolTier);
    const turnTick = Math.round(numberParam(params, 'turnTimeSec', 0.35) * 60);
    if (b.elapsed >= turnTick && b.charmState[1] === 1) {
      b.charmState[1] = 2;
      b.vx = -b.vx;
      b.vy = -b.vy;
      b.hitIds.fill(0);
      b.hitCursor = 0;
      const returnMult = numberParam(params, 'returnDamageMult', 1);
      if (returnMult !== 1) b.damage *= returnMult;
    }
    if (b.charmState[1] === 2 || b.charmState[1] === 3) {
      const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      const dx = sim.player.x - b.x;
      const dy = sim.player.y - b.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const steer = Math.min(1, numberParam(params, 'returnAccel', 900) / 60 / speed);
      b.vx += ((dx / dist) * speed - b.vx) * steer;
      b.vy += ((dy / dist) * speed - b.vy) * steer;
      if (spoolTier >= 3 && b.charmState[1] === 2 && numberParam(params, 'grazeOnPass', 0) === 1) {
        for (let i = 0; i < sim.scarf.x.length - 1; i += 1) {
          const d2 = distancePointToSegmentSq(b.x, b.y, sim.scarf.x[i], sim.scarf.y[i], sim.scarf.x[i + 1], sim.scarf.y[i + 1]);
          if (d2 <= 20 * 20) {
            b.charmState[1] = 3;
            sim.player.grazeChargeTicks = Math.max(sim.player.grazeChargeTicks, 45);
            sim.player.grazeCooldownDiscount = true;
            break;
          }
        }
      }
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
    const orbitTier = modifierTier(segment, 'orbit_whisker');
    const params = charmParams('orbit_whisker', orbitTier);
    const radius = numberParam(params, 'orbitRadiusPx', 56);
    const angular = numberParam(params, 'angularVelRad', 6.5) / 60;
    b.charmState[4] = normalizeAngle(b.charmState[4] + (b.charmState[0] === 2 ? -angular : angular));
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
    const playerDy = b.y - (sim.player.y + PLAYER_HURT_OFFSET_Y);
    const playerR = b.radius + PLAYER_HURT_RADIUS;
    if (playerDx * playerDx + playerDy * playerDy <= playerR * playerR) {
      if (sim.player.iframes <= 0) {
        const shieldDamage = Math.min(sim.player.shield, b.damage);
        sim.player.shield -= shieldDamage;
        sim.player.hp -= b.damage - shieldDamage;
        sim.player.iframes = 60;
        sim.player.grazeFlashTicks = 0;
        pushEvent(sim.events, EV_PLAYER_HIT, sim.player.x, sim.player.y, sim.player.hp, b.damage);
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
          sim.player.coins += 1;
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
  if (enemy.eliteAffix === 2) {
    for (let i = 0; i < 2; i += 1) {
      spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: enemy.x + (i === 0 ? -12 : 12), y: enemy.y + 6, hp: 13, radius: 5, tick: sim.tick });
      sim.nextEntityId += 1;
    }
  } else if (enemy.eliteAffix === 3) {
    for (let i = 0; i < 4; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, Math.PI / 4 + i * HALF_PI, 0.55, 5, 260);
  }
  if (enemy.eliteAffix !== 0) {
    const roll = sim.rng.loot.next();
    sim.pickups.push({ x: enemy.x, y: enemy.y, kind: roll < 0.4 ? 'shield' : roll < 0.65 ? 'heart' : roll < 0.85 ? 'can' : 'catnip', charmIndex: -1 });
  }
  if ((enemy.kind === 'pot' || enemy.kind === 'yarn_basket') && sim.rng.loot.chance(0.18)) {
    const roll = sim.rng.loot.next();
    const kind = roll < 0.15 ? 'shield' : roll < 0.5 ? 'heart' : roll < 0.75 ? 'can' : 'catnip';
    sim.pickups.push({ x: enemy.x, y: enemy.y, kind, charmIndex: -1 });
  }
  const casinoState = sim.casino;
  if (casinoState.ratIds.includes(enemy.id)) {
    casinoState.ratKills += 1;
    sim.player.coins += 3;
    if (casinoState.ratKills >= 6) {
      gainShield(sim, HP_PER_HEART);
      casinoState.ratKills = -99;
    }
  }
  if (enemy.id === casinoState.bountyId) {
    casinoState.bountyId = -1;
    sim.player.coins += 6;
    const all = Object.keys(CHARM_DEFS) as CharmId[];
    grantCharmAtTier2(sim, all[Math.floor(sim.rng.casino.next() * all.length)]);
  }
  releaseEnemy(sim.enemies, enemy);
  sim.counters.kills += 1;
  sim.player.coins += enemy.eliteAffix > 0 ? 3 : 1;
  grantYarnLeech(sim, false);
  pushEvent(sim.events, EV_DEATH, enemy.x, enemy.y, enemy.id, enemy.kind === 'candle' ? 1 : 0);
}

export function debugKillEnemy(sim: StepSimulationState, enemy: EnemyEntity): void {
  killEnemy(sim, enemy);
}

export function shieldCapUnits(sim: StepSimulationState): number {
  return Math.max(0, 8 * HP_PER_HEART - sim.player.maxHp);
}

export function gainShield(sim: StepSimulationState, units: number): void {
  sim.player.shield = Math.min(shieldCapUnits(sim), sim.player.shield + units);
}

export function grantCharm(sim: StepSimulationState, charm: CharmId): boolean {
  for (let i = 0; i < sim.player.openSlots; i += 1) {
    if (sim.player.charms[i] === charm) {
      if (sim.player.slotTiers[i] < 3) {
        sim.player.slotTiers[i] = (sim.player.slotTiers[i] + 1) as 1 | 2 | 3;
        if (sim.player.slotTiers[i] === 2) sim.counters.star2Merges += 1;
        else sim.counters.star3Merges += 1;
        applyPipelineToState(sim, Array.from(sim.player.charms));
        if (sim.player.slotTiers[i] === 3) {
          sim.awakenTicks = 27;
          sim.awakenCharm = charm;
          sim.hitstop = Math.max(sim.hitstop, 2);
          pushEvent(sim.events, EV_AWAKEN, sim.player.x, sim.player.y, i, 3);
        }
      } else {
        sim.player.coins += 5;
      }
      return true;
    }
  }
  let slot = -1;
  for (let i = 0; i < sim.player.openSlots; i += 1) {
    if (sim.player.charms[i] === null) {
      slot = i;
      break;
    }
  }
  if (slot < 0) slot = Math.max(0, sim.player.openSlots - 1);
  const slots = Array.from(sim.player.charms);
  slots[slot] = charm;
  sim.player.slotTiers[slot] = 1;
  applyPipelineToState(sim, slots);
  return true;
}

function ownedCharmTiers(sim: StepSimulationState): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < sim.player.charms.length; i += 1) {
    const charm = sim.player.charms[i];
    if (charm !== null) map.set(charm, sim.player.slotTiers[i]);
  }
  return map;
}

function rollDraftCards(sim: StepSimulationState): void {
  const ids = rollDraftIds(sim.rng.draft, ownedCharmTiers(sim), sim.draft.lockedId, sim.draft.lockedIndex);
  for (let i = 0; i < 3; i += 1) sim.draft.cards[i] = cardFromId(ids[i]);
}

function openDraft(sim: StepSimulationState): void {
  sim.draft.open = true;
  sim.draft.openTick = sim.tick;
  sim.draft.rerollCost = 3;
  sim.draft.freePickUsed = false;
  rollDraftCards(sim);
}

function closeDraft(sim: StepSimulationState): void {
  sim.draft.open = false;
  sim.draft.cards[0] = null;
  sim.draft.cards[1] = null;
  sim.draft.cards[2] = null;
}

function applyDraftCard(sim: StepSimulationState, index: number): void {
  const card = sim.draft.cards[index];
  if (card === null || card === undefined) return;
  if (card.kind === 'charm' && card.charm !== null) grantCharm(sim, card.charm);
  else if (card.kind === 'shield_pack') {
    gainShield(sim, HP_PER_HEART);
    sim.items.can = Math.min(3, sim.items.can + 1);
  } else if (card.kind === 'catnip_pack') {
    sim.items.catnip = Math.min(3, sim.items.catnip + 2);
  }
}

function pickDraftCard(sim: StepSimulationState, index: number): void {
  const card = sim.draft.cards[index];
  if (card === null || card === undefined) return;
  if (!sim.draft.freePickUsed) {
    applyDraftCard(sim, index);
    sim.draft.freePickUsed = true;
    if (sim.draft.lockedIndex === index) {
      sim.draft.lockedId = null;
      sim.draft.lockedIndex = -1;
    }
    sim.draft.cards[index] = null;
    if (!sim.draft.elite) closeDraft(sim);
    return;
  }
  if (!sim.draft.elite || sim.player.coins < 6) return;
  sim.player.coins -= 6;
  applyDraftCard(sim, index);
  if (sim.draft.lockedIndex === index) {
    sim.draft.lockedId = null;
    sim.draft.lockedIndex = -1;
  }
  sim.draft.cards[index] = null;
  closeDraft(sim);
}

function rerollDraft(sim: StepSimulationState): void {
  if (sim.player.coins < sim.draft.rerollCost) return;
  sim.player.coins -= sim.draft.rerollCost;
  sim.draft.rerollCost += 2;
  rollDraftCards(sim);
}

function skipDraft(sim: StepSimulationState): void {
  if (!sim.draft.freePickUsed) sim.player.coins += 3;
  closeDraft(sim);
}

function toggleDraftLock(sim: StepSimulationState, index: number): void {
  if (sim.draft.lockedIndex === index) {
    sim.draft.lockedId = null;
    sim.draft.lockedIndex = -1;
    return;
  }
  const card = sim.draft.cards[index];
  if (card === null || card === undefined) return;
  sim.draft.lockedId = cardId(card);
  sim.draft.lockedIndex = index;
}

function updateDraft(sim: StepSimulationState, draftCmd: number): void {
  if (sim.draft.pendingTicks > 0) {
    sim.draft.pendingTicks -= 1;
    if (sim.draft.pendingTicks === 0 && !sim.draft.open) openDraft(sim);
  }
  if (!sim.draft.open || draftCmd <= 0) return;
  if (draftCmd >= 1 && draftCmd <= 3) pickDraftCard(sim, draftCmd - 1);
  else if (draftCmd === 4) rerollDraft(sim);
  else if (draftCmd === 5) skipDraft(sim);
  else if (draftCmd >= 6 && draftCmd <= 8) toggleDraftLock(sim, draftCmd - 6);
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
    const floor2 = sim.floor === 2;
    const kind = floor2 ? 'grand_clipper' : 'grand_vacuum';
    const hp = Math.round((floor2 ? 560 : 420) * (1 + 0.55 * sim.loopCount));
    spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind, x: 192, y: 120, hp, radius: floor2 ? 25 : 27, tick: sim.tick, spawnTicks: 27 });
    sim.nextEntityId += 1;
    sim.boss = { kind, hp, maxHp: hp, phase: 1, invulnerableTicks: 0, attackTicks: 0, transformed: false };
    return;
  }
  if (room.type !== 'combat' || room.cleared) return;
  const depth = Math.max(1, room.depth);
  const kinds: (typeof sim.enemies.items[number]['kind'])[] = ['cult_rat', 'eye_acolyte', 'yarn_bomber', 'cone_knight', 'bell_preacher'];
  const positions: [number, number][] = [[6, 5], [18, 5], [6, 13], [18, 13], [12, 8]];
  const doorCenters = (['N', 'E', 'S', 'W'] as const)
    .filter((dir) => room.doors[dir] !== null)
    .map((dir) => dir === 'N' ? [192, 0] : dir === 'E' ? [384, 144] : dir === 'S' ? [192, 288] : [0, 144]);
  const clearsDoors = (px: number, py: number): boolean =>
    doorCenters.every(([dx, dy]) => (px - dx) ** 2 + (py - dy) ** 2 >= 110 * 110);
  function safePosition(x: number, y: number): [number, number] {
    const valid = (px: number, py: number): boolean =>
      !circleHitsSolid(sim.roomGrid, px, py, 8)
      && clearsDoors(px, py);
    if (clearsDoors(x, y)) return [x, y];
    let bestX = x;
    let bestY = y;
    let bestDistance = Infinity;
    for (let ty = 1; ty < 17; ty += 1) {
      for (let tx = 1; tx < 23; tx += 1) {
        const px = tx * 16;
        const py = ty * 16;
        const distance = (px - x) ** 2 + (py - y) ** 2;
        if (distance < bestDistance && valid(px, py)) {
          bestX = px;
          bestY = py;
          bestDistance = distance;
        }
      }
    }
    if (Number.isFinite(bestDistance)) return [bestX, bestY];
    let farthest = -1;
    for (let ty = 1; ty < 17; ty += 1) {
      for (let tx = 1; tx < 23; tx += 1) {
        const px = tx * 16;
        const py = ty * 16;
        const distance = doorCenters.reduce((min, [dx, dy]) => Math.min(min, (px - dx) ** 2 + (py - dy) ** 2), Infinity);
        if (distance > farthest && !circleHitsSolid(sim.roomGrid, px, py, 8)) {
          bestX = px;
          bestY = py;
          farthest = distance;
        }
      }
    }
    return [bestX, bestY];
  }
  const count = Math.min(5, 3 + Math.floor(depth / 2));
  for (let i = 0; i < count; i += 1) {
    const kind = kinds[(room.id + i + depth) % kinds.length];
    let hp = kind === 'cult_rat' ? 26 : kind === 'eye_acolyte' ? 38 : kind === 'yarn_bomber' ? 32 : kind === 'cone_knight' ? 55 : 44;
    const radius = kind === 'cone_knight' ? 9 : kind === 'cult_rat' ? 7 : 8;
    const eliteSeed = (room.id * 5 + i * 3 + depth) % 7;
    const elite = sim.floor === 2
      ? (sim.loopCount > 0 ? true : (room.id + i) % 2 === 0)
      : (sim.loopCount > 0 ? eliteSeed < 2 : eliteSeed === 0);
    const eliteAffix = elite ? ((room.id + i) % 3) + 1 : 0;
    if (eliteAffix > 0) sim.currentRoomElite = true;
    hp *= 1 + 0.55 * sim.loopCount;
    if (elite) hp *= 1.6;
    const [spawnX, spawnY] = safePosition(positions[i][0] * 16, positions[i][1] * 16);
    spawnEnemy(sim.enemies, {
      id: sim.nextEntityId,
      kind,
      x: spawnX,
      y: spawnY,
      hp,
      radius,
      tick: sim.tick,
      eliteAffix,
      spawnTicks: 27,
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
  sim.turrets.length = 0;
  sim.boss = null;
}



function casinoMachineNear(sim: StepSimulationState): boolean {
  const mdx = sim.player.x - 12 * 16;
  const mdy = sim.player.y - 56;
  return mdx * mdx + mdy * mdy < 52 * 52;
}

const CASINO_REEL_TICKS = 51;
const CASINO_MAX_SPINS = 4;

export function casinoActive(sim: StepSimulationState): boolean {
  const c = sim.casino;
  return c.open || c.rollTicks > 0 || c.spinsUsed > 0 || c.ratTimer > 0 || c.bountyId >= 0;
}

function grantCharmAtTier2(sim: StepSimulationState, charm: CharmId): void {
  grantCharm(sim, charm);
  for (let i = 0; i < sim.player.openSlots; i += 1) {
    if (sim.player.charms[i] === charm && sim.player.slotTiers[i] < 2) {
      sim.player.slotTiers[i] = 2;
      sim.counters.star2Merges += 1;
      applyPipelineToState(sim, Array.from(sim.player.charms));
      break;
    }
  }
}

function resolveCasinoOutcome(sim: StepSimulationState): void {
  const c = sim.casino;
  const roll = sim.rng.casino.next();
  const jackpotWeight = c.allIn ? 0.3 : 0.15;
  let outcome: number;
  if (roll < jackpotWeight) outcome = 1;
  else if (roll < jackpotWeight + 0.29) outcome = 2;
  else if (roll < jackpotWeight + 0.58) outcome = 3;
  else outcome = 4;
  c.outcome = outcome;
  c.outcomeTicks = 150;
  const mx = 12 * 16;
  const my = 9 * 16;
  if (outcome === 1) {
    const owned: CharmId[] = [];
    for (let i = 0; i < sim.player.openSlots; i += 1) {
      const charm = sim.player.charms[i];
      if (charm !== null && sim.player.slotTiers[i] < 3) owned.push(charm);
    }
    if (owned.length > 0) {
      grantCharm(sim, owned[Math.floor(sim.rng.casino.next() * owned.length)]);
    } else {
      const all = Object.keys(CHARM_DEFS) as CharmId[];
      grantCharmAtTier2(sim, all[Math.floor(sim.rng.casino.next() * all.length)]);
    }
    for (let i = 0; i < 8; i += 1) {
      const angle = i / 8 * 6.283185307179586;
      sim.pickups.push({ x: mx + cosApprox(angle) * 34, y: my + sinApprox(angle) * 26, kind: 'coin', charmIndex: -1 });
    }
  } else if (outcome === 2) {
    c.ratIds = [];
    c.ratKills = 0;
    c.ratTimer = 480;
    for (let i = 0; i < 6; i += 1) {
      const angle = i / 6 * 6.283185307179586;
      const rat = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: mx + cosApprox(angle) * 60, y: my + sinApprox(angle) * 44, hp: 4, radius: 5, tick: sim.tick, spawnTicks: 20 });
      sim.nextEntityId += 1;
      if (rat !== null) c.ratIds.push(rat.id);
    }
  } else if (outcome === 3) {
    const elite = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'cult_rat', x: mx, y: my - 40, hp: 90, radius: 8, tick: sim.tick, spawnTicks: 30, eliteAffix: 1 });
    sim.nextEntityId += 1;
    if (elite !== null) c.bountyId = elite.id;
  } else {
    sim.pickups.push({ x: mx - 20, y: my + 18, kind: 'can', charmIndex: -1 });
    sim.pickups.push({ x: mx + 20, y: my + 18, kind: 'catnip', charmIndex: -1 });
    let status = sim.player.statuses.find((entry) => entry.id === 'slip');
    if (status === undefined) {
      status = { id: 'slip', ticksLeft: 0 };
      sim.player.statuses.push(status);
    }
    status.ticksLeft = 240;
  }
  sim.hitstop = Math.max(sim.hitstop, 2);
  pushEvent(sim.events, EV_CASINO, mx, my, outcome, c.allIn ? 1 : 0);
  c.allIn = false;
}

function startCasinoRoll(sim: StepSimulationState, allIn: boolean): void {
  const c = sim.casino;
  c.spinsUsed += 1;
  c.allIn = allIn;
  c.rollTicks = CASINO_REEL_TICKS;
  c.outcome = 0;
  c.reels = [
    Math.floor(sim.rng.casino.next() * 4),
    Math.floor(sim.rng.casino.next() * 4),
    Math.floor(sim.rng.casino.next() * 4),
  ];
}

function updateCasino(sim: StepSimulationState, draftCmd: number): number {
  const c = sim.casino;
  const room = sim.dungeon.rooms[sim.roomId];
  if (c.outcomeTicks > 0) c.outcomeTicks -= 1;
  if (c.ratTimer > 0) {
    c.ratTimer -= 1;
    if (c.ratTimer === 0) c.ratIds = [];
  }
  if (room.type !== 'altar') {
    c.open = false;
    if (c.rollTicks > 0) {
      if (c.allIn) sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 2);
      else {
        sim.player.coins += c.cost - 3;
        c.cost -= 3;
      }
      c.spinsUsed = Math.max(0, c.spinsUsed - 1);
      c.allIn = false;
      c.rollTicks = 0;
    }
    return draftCmd;
  }
  if (c.rollTicks > 0) {
    if (draftCmd !== 0 && !sim.draft.open) c.rollTicks = Math.min(c.rollTicks, 5);
    c.rollTicks -= 1;
    if (c.rollTicks === 0) resolveCasinoOutcome(sim);
    return sim.draft.open ? draftCmd : 0;
  }
  const mdx2 = sim.player.x - 12 * 16;
  const mdy2 = sim.player.y - 56;
  const near = mdx2 * mdx2 + mdy2 * mdy2 < 60 * 60;
  if (!c.open) return draftCmd;
  if (!near) {
    c.open = false;
    return draftCmd;
  }
  if (sim.draft.open) return draftCmd;
  if (draftCmd === 1 && c.spinsUsed < CASINO_MAX_SPINS && sim.player.coins >= c.cost) {
    sim.player.coins -= c.cost;
    c.cost += 3;
    startCasinoRoll(sim, false);
  } else if (draftCmd === 2 && c.spinsUsed < CASINO_MAX_SPINS && sim.player.hp > 2) {
    sim.player.hp -= 2;
    startCasinoRoll(sim, true);
  } else if (draftCmd === 5) {
    c.open = false;
  }
  return 0;
}

function transitionToFloor2(sim: StepSimulationState): void {
  sim.casino = createCasinoState();
  sim.floor = 2;
  sim.dungeon = generateDungeon(sim.seed, 2);
  sim.fallTransitionTicks = 16;
  sim.trapdoorOpen = false;
  sim.trapdoorArmed = false;
  sim.player.x = 12 * 16;
  sim.player.y = 9 * 16;
  enterRoom(sim, sim.dungeon.startId, null);
}

function enterRoom(sim: StepSimulationState, roomId: number, enteredThrough: 'N' | 'E' | 'S' | 'W' | null): void {
  clearRoomBullets(sim);
  clearRoomEntities(sim);
  if (sim.draft.open) closeDraft(sim);
  sim.currentRoomElite = false;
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
        const tmpTier = sim.player.slotTiers[a];
        sim.player.slotTiers[a] = sim.player.slotTiers[b];
        sim.player.slotTiers[b] = tmpTier;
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
  if (input.interact && room.type === 'altar') {
    const cdx = sim.player.x - 12 * 16;
    const cdy = sim.player.y - 56;
    if (cdx * cdx + cdy * cdy < 52 * 52 && sim.casino.rollTicks === 0) sim.casino.open = true;
  }
  if (input.interact && !room.rewardTaken) {
    const dx = sim.player.x - 12 * 16;
    const dy = sim.player.y - 9 * 16;
    if (room.type === 'treasure' && dx * dx + dy * dy < 42 * 42) {
      const all = Object.keys(CHARM_DEFS) as CharmId[];
      const charm = all[Math.floor(sim.rng.loot.next() * all.length)];
      grantCharm(sim, charm);
      room.rewardTaken = true;
    } else if (room.type === 'altar' && dx * dx + dy * dy < 42 * 42 && sim.player.hp > 2 && !casinoMachineNear(sim)) {
      sim.player.hp -= 2;
      if (sim.player.x < 12 * 16) {
        const rare = ['orbit_whisker', 'catnip_ember', 'pentagram_stamp', 'mirror_yarn', 'mimic_stitch', 'bone_dice', 'yarn_leech'] as const;
        const charm = rare[Math.floor(sim.rng.loot.next() * rare.length)];
        grantCharm(sim, charm);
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
    const room = sim.dungeon.rooms[sim.roomId];
    if (room.type === 'combat' && room.cleared && dx * dx + dy * dy <= 180 * 180) pickup.magnetized = true;
    if (pickup.magnetized) {
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > 0) {
        const travel = Math.min(3, distance);
        pickup.x -= dx / distance * travel;
        pickup.y -= dy / distance * travel;
      }
    }
    if (dx * dx + dy * dy < 14 * 14) {
      if (pickup.kind === 'shield' && sim.player.shield >= shieldCapUnits(sim)) continue;
      if (pickup.kind === 'coin') sim.player.coins += 1;
      else if (pickup.kind === 'heart') sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 2);
      else if (pickup.kind === 'shield') gainShield(sim, HP_PER_HEART);
      else if (pickup.kind === 'can') sim.items.can = Math.min(3, sim.items.can + 1);
      else if (pickup.kind === 'catnip') sim.items.catnip = Math.min(3, sim.items.catnip + 1);
      else if (pickup.kind === 'charm') {
        const all = Object.keys(CHARM_DEFS) as CharmId[];
        const charm = all[Math.abs(pickup.charmIndex) % all.length];
        grantCharm(sim, charm);
      }
      sim.pickups.splice(i, 1);
    }
  }
}

function updateRoomLogic(sim: StepSimulationState): void {
  const room = sim.dungeon.rooms[sim.roomId];
  if (room.type === 'boss' && !room.cleared && hostileCount(sim) === 0 && sim.tick > 30) {
    room.cleared = true;
    sim.boss = null;
    if (sim.floor === 1) {
      sim.trapdoorOpen = true;
      sim.trapdoorArmed = false;
      sim.doorsOpen = true;
      setDoorsOpen(room, sim.roomGrid, true);
      const charmCount = Object.keys(CHARM_DEFS).length;
      sim.pickups.push({ x: 12 * 16 - 28, y: 9 * 16, kind: 'charm', charmIndex: Math.floor(sim.rng.loot.next() * charmCount) });
      pushEvent(sim.events, EV_DOOR, sim.player.x, sim.player.y, room.id, 1);
    } else {
      sim.phase = 'victory';
    }
    return;
  }
  if (room.type === 'combat' && !room.cleared && hostileCount(sim) === 0 && sim.tick > 30) {
    room.cleared = true;
    sim.player.coins += 2;
    sim.doorsOpen = true;
    setDoorsOpen(room, sim.roomGrid, true);
    pushEvent(sim.events, EV_DOOR, sim.player.x, sim.player.y, room.id, 1);
    dropRoomReward(sim);
    sim.draft.pendingTicks = 21;
    sim.draft.elite = sim.currentRoomElite;
  }
  if (sim.trapdoorOpen && sim.floor === 1 && sim.roomId === sim.dungeon.bossId) {
    const dx = sim.player.x - 12 * 16;
    const dy = sim.player.y - 9 * 16;
    const d2 = dx * dx + dy * dy;
    if (d2 > 24 * 24) sim.trapdoorArmed = true;
    if (sim.trapdoorArmed && d2 < 20 * 20) {
      transitionToFloor2(sim);
      return;
    }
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
    const spawnProtected = enemy.spawnTicks > 0;
    if (spawnProtected) enemy.spawnTicks -= 1;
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
    enemy.aiTicks += enemy.eliteAffix === 1 ? 1.25 : 1;
    if (enemy.eliteAffix === 1) enemy.fireTimer += 0.25;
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
        if (!spawnProtected) spawnEyeBullet(sim, enemy);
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
        if (!spawnProtected) spawnEnemyShot(sim, enemy.x, enemy.y, atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x), 0.9, 8, 300);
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
            if (t % 34 === 0 && !spawnProtected) spawnEnemyShot(sim, enemy.x + (t % 68 === 0 ? -34 : 34), enemy.y, atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x), 0.68, 7, 260);
          } else if (t < 260) {
            enemy.aiState = 0;
            if (t % 22 === 0) {
              const base = atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x);
              if (!spawnProtected) for (let i = -2; i <= 2; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, base + i * 0.18, 1.25, 4, 210);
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
            if (!spawnProtected) {
              spawnEnemyShot(sim, enemy.x, enemy.y, base, 0.92, 4, 330);
              spawnEnemyShot(sim, enemy.x, enemy.y, base + Math.PI, 0.92, 4, 330);
            }
          }
          sim.player.vx += (enemy.x - sim.player.x) / 1300;
          sim.player.vy += (enemy.y - sim.player.y) / 1300;
        }
      }
    } else if (enemy.kind === 'grand_clipper') {
      if (sim.boss !== null) {
        sim.boss.hp = enemy.hp;
        sim.boss.attackTicks += 1;
        if (enemy.hp <= 280 && !sim.boss.transformed) {
          sim.boss.transformed = true;
          sim.boss.phase = 2;
          enemy.flashTicks = 42;
          enemy.aiState = 0;
          enemy.vx = 0;
          enemy.vy = 0;
        }
        if (sim.boss.phase === 1) {
          mx += ux * 0.2 * slow;
          my += uy * 0.2 * slow;
          const t = sim.boss.attackTicks % 360;
          if (t % 70 === 0) {
            if (!spawnProtected) for (let i = 0; i < 4; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, i * HALF_PI, 1.05, 5, 230);
          }
          if (t % 140 === 35) {
            if (!spawnProtected) for (let i = 0; i < 4; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, Math.PI / 4 + i * HALF_PI, 0.92, 5, 240);
          }
          if (t === 250) {
            enemy.aiState = 2;
            enemy.aiTicks = 0;
            enemy.vx = ux * 4.1;
            enemy.vy = uy * 4.1;
          }
          if (enemy.aiState === 2 && enemy.aiTicks >= 30) {
            enemy.aiState = 3;
            enemy.aiTicks = 0;
            enemy.vx = 0;
            enemy.vy = 0;
            enemy.flashTicks = Math.max(enemy.flashTicks, 51);
          }
          if (enemy.aiState === 3 && enemy.aiTicks >= 51) {
            enemy.aiState = 0;
            enemy.aiTicks = 0;
          }
        } else {
          mx += ux * 0.13 * slow;
          my += uy * 0.13 * slow;
          if (sim.boss.attackTicks % 24 === 0) {
            const base = atan2Approx(sim.player.y - enemy.y, sim.player.x - enemy.x);
            if (!spawnProtected) for (let i = -1; i <= 1; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, base + i * 0.28, 1.08, 4, 250);
          }
          const ult = sim.boss.attackTicks % 300;
          if (ult < 90 && ult % 10 === 0) {
            const base = sim.boss.attackTicks * 0.045;
            for (let lane = 0; lane < 12; lane += 1) {
              if (lane % 6 === 2 || lane % 6 === 3) continue;
              if (!spawnProtected) spawnEnemyShot(sim, enemy.x, enemy.y, base + lane * (Math.PI * 2 / 12), 0.78, 4, 330);
            }
          }
          if (sim.boss.attackTicks % 9 === 0) {
            const orbit = sim.boss.attackTicks * 0.07;
            if (!spawnProtected) spawnEnemyShot(sim, enemy.x + cosApprox(orbit) * 44, enemy.y + sinApprox(orbit) * 44, orbit + HALF_PI, 0.82, 4, 180);
          }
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
          if (!spawnProtected) for (let i = -1; i <= 1; i += 1) spawnEnemyShot(sim, enemy.x, enemy.y, base + i * 0.22, 1.35, 4, 220);
          enemy.aiState = 0;
          enemy.aiTicks = 0;
        }
      }
    }

    const beforeX = enemy.x;
    const beforeY = enemy.y;
    const chargeSpeed = (enemy.kind === 'grand_vacuum' || enemy.kind === 'grand_clipper') && enemy.aiState === 2 ? Math.sqrt(enemy.vx * enemy.vx + enemy.vy * enemy.vy) : 0;
    if (enemy.eliteAffix === 1) {
      mx *= 1.25;
      my *= 1.25;
    }
    if (enemy.aiState !== 1 && enemy.aiState !== 2) moveCircleAxisSeparated(sim.roomGrid, enemy, mx, my, enemy.radius);
    else moveCircleAxisSeparated(sim.roomGrid, enemy, enemy.vx, enemy.vy, enemy.radius);
    if ((enemy.kind === 'grand_vacuum' || enemy.kind === 'grand_clipper') && enemy.aiState === 2 && chargeSpeed > 0) {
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
    const pdy = enemy.y - (sim.player.y + PLAYER_HURT_OFFSET_Y);
    const rr = enemy.radius + PLAYER_HURT_RADIUS;
    if (!spawnProtected && enemy.kind !== 'candle' && enemy.kind !== 'pot' && enemy.kind !== 'yarn_basket' && pdx * pdx + pdy * pdy < rr * rr && sim.player.iframes <= 0) {
      if (sim.player.shield > 0) sim.player.shield -= 1;
      else sim.player.hp = Math.max(0, sim.player.hp - 1);
      sim.player.iframes = 60;
      pushEvent(sim.events, EV_PLAYER_HIT, sim.player.x, sim.player.y, sim.player.hp, 1);
      if (sim.player.hp <= 0) sim.phase = 'dead';
    }
    index = next;
  }
}

function updateTurrets(sim: StepSimulationState): void {
  for (let i = sim.turrets.length - 1; i >= 0; i -= 1) {
    const turret = sim.turrets[i];
    turret.ticksLeft -= 1;
    turret.fireTimer += 1;
    const pipeline = sim.pipelines[turret.pipelineId];
    const segment = pipeline?.segments[turret.segment];
    if (pipeline === null || pipeline === undefined || segment === undefined || turret.ticksLeft <= 0) {
      if (turret.ticksLeft <= 0) sim.turrets.splice(i, 1);
      continue;
    }
    const params = charmParams('mimic_stitch', turret.tier);
    const maxShots = Math.max(1, Math.round(numberParam(params, 'maxShots', 2)));
    if (turret.shots < maxShots && turret.fireTimer >= Math.max(1, Math.round(numberParam(params, 'fireIntervalSec', 0.7) * 60))) {
      turret.fireTimer = 0;
      const target = nearestEnemy(sim, turret.x, turret.y);
      if (target !== null) {
        const draft = draftForSegment(segment, 0.6 + sim.rng.combat.next() * 1.5);
        draft.damage *= turret.damageScale;
        const baseAngle = atan2Approx(target.y - turret.y, target.x - turret.x);
        const spread = draft.spreadDeg * Math.PI / 180;
        const shotsThisVolley = Math.min(draft.count, maxShots - turret.shots);
        const angleStep = draft.count > 1 ? spread / Math.max(1, draft.count - 1) : 0;
        const volleyCount = Math.max(1, Math.round(numberParam(params, 'volleyCount', 1)));
        for (let shot = 0; shot < shotsThisVolley; shot += 1) {
          const angle = baseAngle + (shot - (shotsThisVolley - 1) / 2) * angleStep;
          for (let volley = 0; volley < volleyCount; volley += 1) {
            const volleyAngle = angle + (volleyCount > 1 ? (volley - (volleyCount - 1) / 2) * 0.09 : 0);
            fillSpawnSpec(sim, sim.scratchFireSpec, draft, 1, turret.pipelineId, turret.segment, turret.x, turret.y, volleyAngle, 0, 0);
            const child = spawnBullet(sim.bullets, sim.scratchFireSpec);
            if (child !== null) {
              pipeline.refCount += 1;
              configureTravelState(sim, child);
              child.charmState[6] = draft.crit;
            }
          }
          turret.shots += 1;
        }
      }
    }
    if (turret.ticksLeft <= 0) sim.turrets.splice(i, 1);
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
          if (sigil.slowInside > 0) enemy.slowTicks = Math.max(enemy.slowTicks, 21);
          if (enemy.hp <= 0) {
            killEnemy(sim, enemy);
          }
        }
        enemyIndex = next;
      }
    }
    if (sigil.zapDamage > 0) {
      sigil.zapTimer -= 1;
      if (sigil.zapTimer <= 0) {
        sigil.zapTimer = sigil.zapInterval;
        let enemyIndex = sim.enemies.liveHead;
        while (enemyIndex >= 0) {
          const enemy = sim.enemies.items[enemyIndex];
          const next = enemy.nextLive;
          const dx = enemy.x - sigil.x;
          const dy = enemy.y - sigil.y;
          if (enemy.alive && dx * dx + dy * dy <= sigil.radius * sigil.radius) {
            enemy.hp -= sigil.zapDamage;
            enemy.flashTicks = 6;
            pushEvent(sim.events, EV_HIT, enemy.x, enemy.y, enemy.id, sigil.zapDamage);
            if (enemy.hp <= 0) killEnemy(sim, enemy);
          }
          enemyIndex = next;
        }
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

  if (input.firePressed && sim.player.fireCooldown > 0) {
    sim.player.firePressAim = !input.autoAim ? snapCardinal(angleFromQuantum(input.aim)) : sim.player.aim;
    sim.player.firePressTicks = FIRE_BUFFER_TICKS;
  }
  if (!input.fire && sim.player.firePressTicks > 0) {
    sim.player.fireBufferAim = sim.player.firePressAim;
    sim.player.fireBufferTicks = sim.player.firePressTicks;
    sim.player.firePressAim = 0;
    sim.player.firePressTicks = 0;
  }

  if (input.swapA >= 0 && input.swapB >= 0) {
    if (input.swapA > 5 || input.swapB > 5) throw new Error('swap slots must be 0..5 or -1');
    if (input.swapA < sim.player.openSlots && input.swapB < sim.player.openSlots) {
      const nextSlots = Array.from(sim.player.charms);
      const tmp = nextSlots[input.swapA];
      nextSlots[input.swapA] = nextSlots[input.swapB];
      nextSlots[input.swapB] = tmp;
      const tier = sim.player.slotTiers[input.swapA];
      sim.player.slotTiers[input.swapA] = sim.player.slotTiers[input.swapB];
      sim.player.slotTiers[input.swapB] = tier;
      applyPipelineToState(sim, nextSlots);
    }
  }

  const casinoLeftover = updateCasino(sim, input.draft ?? 0);
  updateDraft(sim, casinoLeftover);
  processItemsAndInteract(sim, input);
  const stats = deriveStats(sim.player.base, sim.player.statuses);
  if (!input.autoAim) sim.player.aim = snapCardinal(angleFromQuantum(input.aim));
  const slip = sim.player.statuses.find((entry) => entry.id === 'slip' && entry.ticksLeft > 0);
  if (slip !== undefined && (input.moveX !== 0 || input.moveY !== 0)) {
    const slideInput = { ...input, moveX: Math.max(-127, Math.min(127, Math.round(input.moveX * 1.45))), moveY: Math.max(-127, Math.min(127, Math.round(input.moveY * 1.45))) };
    movePlayer(sim.player, sim.roomGrid, slideInput, stats);
  } else {
    movePlayer(sim.player, sim.roomGrid, input, stats);
  }
  stepScarfSim(sim.scarf, sim.player.x, sim.player.y, sim.player.aim);

  let firedThisTick = false;
  if (sim.player.fireCooldown > 0) sim.player.fireCooldown -= 1;
  const bufferedFire = !input.fire && sim.player.fireBufferTicks > 0;
  if (bufferedFire) sim.player.aim = sim.player.fireBufferAim;
  if ((input.fire || bufferedFire) && sim.player.fireCooldown <= 0) {
    firedThisTick = firePipeline(sim);
    if (firedThisTick) {
      sim.player.fireBufferTicks = 0;
      sim.player.fireBufferAim = 0;
      sim.player.firePressTicks = 0;
      sim.player.firePressAim = 0;
      sim.player.demonFaceTicks = Math.max(sim.player.demonFaceTicks, DEMON_FACE_FIRE_TICKS);
    }
  }
  if (!firedThisTick && sim.player.fireBufferTicks > 0) {
    sim.player.fireBufferTicks -= 1;
    if (sim.player.fireBufferTicks === 0) sim.player.fireBufferAim = 0;
  } else if (!firedThisTick && sim.player.firePressTicks > 0) {
    sim.player.firePressTicks -= 1;
    if (sim.player.firePressTicks === 0) sim.player.firePressAim = 0;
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
      if (segmentHas(segment, 'heavy_yarn') && modifierTier(segment, 'heavy_yarn') >= 3) {
        const heavyParams = charmParams('heavy_yarn', 3);
        aoeDamage(sim, b.x, b.y, numberParam(heavyParams, 'shockRadius', 64), b.damage * numberParam(heavyParams, 'shockDamageScale', 0.5), -1);
      }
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
  updateTurrets(sim);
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
  if (sim.fallTransitionTicks > 0) sim.fallTransitionTicks -= 1;
  if (sim.awakenTicks > 0) {
    sim.awakenTicks -= 1;
    if (sim.awakenTicks === 0) sim.awakenCharm = null;
  }
  if (sim.bullets.liveCount > sim.counters.maxLiveBullets) sim.counters.maxLiveBullets = sim.bullets.liveCount;
  sim.counters.droppedSpawns = sim.bullets.droppedSpawns;
  sim.tick = (sim.tick + 1) as Tick;
}
