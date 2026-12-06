import { MAX_SLOTS } from '../../data/tuning';
import type { Generation, Tick } from '../core/types';
import type { BulletEntity, BulletPool } from './types';

function createBullet(poolIndex: number): BulletEntity {
  return {
    poolIndex,
    alive: false,
    serial: 0,
    nextFree: poolIndex + 1,
    id: -1,
    owner: 'player',
    generation: 0,
    pipelineId: -1,
    segment: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    z: 0,
    vz: 0,
    originX: 0,
    originY: 0,
    originAngle: 0,
    radius: 0,
    damage: 0,
    life: 0,
    maxLife: 0,
    elapsed: 0,
    pierce: 0,
    knockback: 0,
    wallNormalX: 0,
    wallNormalY: 0,
    ending: null,
    grazed: false,
    lastHitId: 0,
    ignoreId: 0,
    ignoreUntil: 0 as Tick,
    hitIds: new Int32Array(MAX_SLOTS),
    hitCursor: 0,
    charmState: new Float64Array(MAX_SLOTS),
    spawnedAt: 0 as Tick,
    prevLive: -1,
    nextLive: -1,
  };
}

export function createBulletPool(capacity: number): BulletPool {
  const items: BulletEntity[] = [];
  for (let i = 0; i < capacity; i += 1) items.push(createBullet(i));
  items[capacity - 1].nextFree = -1;
  return {
    capacity,
    items,
    freeHead: capacity > 0 ? 0 : -1,
    liveCount: 0,
    droppedSpawns: 0,
    liveHead: -1,
    liveTail: -1,
  };
}

export interface SpawnSpec {
  readonly id: number;
  readonly owner: 'player' | 'enemy';
  readonly generation: Generation;
  readonly pipelineId: number;
  readonly segment: number;
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly z: number;
  readonly vz: number;
  readonly originAngle: number;
  readonly radius: number;
  readonly damage: number;
  readonly life: number;
  readonly pierce: number;
  readonly knockback: number;
  readonly tick: Tick;
}

export function spawnBullet(pool: BulletPool, spec: SpawnSpec): BulletEntity | null {
  const index = pool.freeHead;
  if (index < 0) {
    pool.droppedSpawns += 1;
    return null;
  }

  const b = pool.items[index];
  pool.freeHead = b.nextFree;
  b.nextFree = -1;
  b.alive = true;
  b.serial += 1;
  b.id = spec.id;
  b.owner = spec.owner;
  b.generation = spec.generation;
  b.pipelineId = spec.pipelineId;
  b.segment = spec.segment;
  b.x = spec.x;
  b.y = spec.y;
  b.vx = spec.vx;
  b.vy = spec.vy;
  b.z = spec.z;
  b.vz = spec.vz;
  b.originX = spec.x;
  b.originY = spec.y;
  b.originAngle = spec.originAngle;
  b.radius = spec.radius;
  b.damage = spec.damage;
  b.life = spec.life;
  b.maxLife = spec.life;
  b.elapsed = 0;
  b.pierce = spec.pierce;
  b.knockback = spec.knockback;
  b.wallNormalX = 0;
  b.wallNormalY = 0;
  b.ending = null;
  b.grazed = false;
  b.lastHitId = 0;
  b.ignoreId = 0;
  b.ignoreUntil = 0 as Tick;
  b.hitIds.fill(0);
  b.hitCursor = 0;
  b.charmState.fill(0);
  b.spawnedAt = spec.tick;

  b.prevLive = pool.liveTail;
  b.nextLive = -1;
  if (pool.liveTail >= 0) pool.items[pool.liveTail].nextLive = index;
  if (pool.liveHead < 0) pool.liveHead = index;
  pool.liveTail = index;
  pool.liveCount += 1;
  return b;
}

export function releaseBullet(pool: BulletPool, b: BulletEntity): void {
  if (!b.alive) return;
  b.alive = false;

  if (b.prevLive >= 0) pool.items[b.prevLive].nextLive = b.nextLive;
  else pool.liveHead = b.nextLive;
  if (b.nextLive >= 0) pool.items[b.nextLive].prevLive = b.prevLive;
  else pool.liveTail = b.prevLive;

  b.prevLive = -1;
  b.nextLive = -1;
  b.nextFree = pool.freeHead;
  pool.freeHead = b.poolIndex;
  pool.liveCount -= 1;
}
