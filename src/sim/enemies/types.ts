import type { EntityId, Tick } from '../core/types';

export interface EnemyEntity {
  readonly poolIndex: number;
  alive: boolean;
  id: EntityId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  dying: boolean;
  spawnedAt: Tick;
}

export interface EnemyPool {
  readonly capacity: number;
  readonly items: readonly EnemyEntity[];
  liveCount: number;
}

export interface LureState {
  x: number;
  y: number;
  ticksLeft: number;
}

export interface PickupState {
  x: number;
  y: number;
  kind: 'can' | 'catnip' | 'charm';
  charmIndex: number;
}

export interface BossState {
  hp: number;
  phase: 1 | 2;
  invulnerableTicks: number;
}

export function createEmptyEnemyPool(capacity: number): EnemyPool {
  return { capacity, items: [], liveCount: 0 };
}
