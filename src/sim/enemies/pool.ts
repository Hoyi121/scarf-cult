import type { Tick } from '../core/types';
import type { EnemyEntity, EnemyKind, EnemyPool } from './types';

export interface EnemySpawnSpec {
  readonly id: number;
  readonly kind: EnemyKind;
  readonly x: number;
  readonly y: number;
  readonly hp: number;
  readonly radius: number;
  readonly tick: Tick;
  readonly eliteAffix?: number;
  readonly spawnTicks?: number;
}

export function spawnEnemy(pool: EnemyPool, spec: EnemySpawnSpec): EnemyEntity | null {
  const index = pool.freeHead;
  if (index < 0) return null;
  const e = pool.items[index];
  pool.freeHead = e.nextFree;
  e.nextFree = -1;
  e.alive = true;
  e.id = spec.id;
  e.kind = spec.kind;
  e.x = spec.x;
  e.y = spec.y;
  e.vx = 0;
  e.vy = 0;
  e.hp = spec.hp;
  e.maxHp = spec.hp;
  e.radius = spec.radius;
  e.dying = false;
  e.spawnedAt = spec.tick;
  e.spawnTicks = spec.spawnTicks ?? 0;
  e.fireTimer = 0;
  e.flashTicks = 0;
  e.burnTicks = 0;
  e.burnTickTimer = 0;
  e.burnStacks = 0;
  e.slowTicks = 0;
  e.aiTicks = 0;
  e.aiState = 0;
  e.aimX = 0;
  e.aimY = 0;
  e.eliteAffix = spec.eliteAffix ?? 0;
  e.prevLive = pool.liveTail;
  e.nextLive = -1;
  if (pool.liveTail >= 0) pool.items[pool.liveTail].nextLive = index;
  if (pool.liveHead < 0) pool.liveHead = index;
  pool.liveTail = index;
  pool.liveCount += 1;
  return e;
}

export function releaseEnemy(pool: EnemyPool, e: EnemyEntity): void {
  if (!e.alive) return;
  e.alive = false;
  if (e.prevLive >= 0) pool.items[e.prevLive].nextLive = e.nextLive;
  else pool.liveHead = e.nextLive;
  if (e.nextLive >= 0) pool.items[e.nextLive].prevLive = e.prevLive;
  else pool.liveTail = e.prevLive;
  e.prevLive = -1;
  e.nextLive = -1;
  e.nextFree = pool.freeHead;
  pool.freeHead = e.poolIndex;
  pool.liveCount -= 1;
}
