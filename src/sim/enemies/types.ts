import type { EntityId, Tick } from '../core/types';

export type EnemyKind = 'candle' | 'eye_turret' | 'gray_rat' | 'cult_rat' | 'eye_acolyte' | 'yarn_bomber' | 'cone_knight' | 'bell_preacher' | 'grand_vacuum' | 'grand_clipper' | 'pot' | 'yarn_basket';

export interface EnemyEntity {
  readonly poolIndex: number;
  alive: boolean;
  id: EntityId;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  dying: boolean;
  spawnedAt: Tick;
  spawnTicks: number;
  fireTimer: number;
  flashTicks: number;
  burnTicks: number;
  burnTickTimer: number;
  burnStacks: number;
  slowTicks: number;
  aiTicks: number;
  aiState: number;
  aimX: number;
  aimY: number;
  eliteAffix: number;
  nextFree: number;
  prevLive: number;
  nextLive: number;
}

export interface EnemyPool {
  readonly capacity: number;
  readonly items: readonly EnemyEntity[];
  liveCount: number;
  freeHead: number;
  liveHead: number;
  liveTail: number;
}

export interface LureState {
  x: number;
  y: number;
  ticksLeft: number;
}

export interface PickupState {
  x: number;
  y: number;
  kind: 'can' | 'catnip' | 'charm' | 'heart' | 'shield' | 'coin';
  charmIndex: number;
  magnetized?: boolean;
}

export interface TurretState {
  x: number;
  y: number;
  ticksLeft: number;
  fireTimer: number;
  shots: number;
  tier: 1 | 2 | 3;
  damageScale: number;
  pipelineId: number;
  segment: number;
}

export interface BossState {
  kind: 'grand_vacuum' | 'grand_clipper';
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  invulnerableTicks: number;
  attackTicks: number;
  transformed: boolean;
}

export function createEnemy(index: number): EnemyEntity {
  return {
    poolIndex: index,
    alive: false,
    id: -1,
    kind: 'candle',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    hp: 0,
    maxHp: 0,
    radius: 0,
    dying: false,
    spawnedAt: 0 as Tick,
    spawnTicks: 0,
    fireTimer: 0,
    flashTicks: 0,
    burnTicks: 0,
    burnTickTimer: 0,
    burnStacks: 0,
    slowTicks: 0,
    aiTicks: 0,
    aiState: 0,
    aimX: 0,
    aimY: 0,
    eliteAffix: 0,
    nextFree: index + 1,
    prevLive: -1,
    nextLive: -1,
  };
}

export function createEmptyEnemyPool(capacity: number): EnemyPool {
  const items: EnemyEntity[] = [];
  for (let i = 0; i < capacity; i += 1) items.push(createEnemy(i));
  if (capacity > 0) items[capacity - 1].nextFree = -1;
  return { capacity, items, liveCount: 0, freeHead: capacity > 0 ? 0 : -1, liveHead: -1, liveTail: -1 };
}
