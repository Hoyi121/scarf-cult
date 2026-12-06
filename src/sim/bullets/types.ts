import type { EntityId, Generation, Tick } from '../core/types';

export type EndReason = 'hit' | 'wall' | 'expire' | 'return' | 'absorbed' | 'cleanup';

export interface BulletEntity {
  readonly poolIndex: number;
  alive: boolean;
  serial: number;
  nextFree: number;
  id: EntityId;
  owner: 'player' | 'enemy';
  generation: Generation;
  pipelineId: number;
  segment: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  originX: number;
  originY: number;
  originAngle: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  elapsed: number;
  pierce: number;
  knockback: number;
  wallNormalX: number;
  wallNormalY: number;
  ending: EndReason | null;
  grazed: boolean;
  lastHitId: EntityId;
  ignoreId: EntityId;
  ignoreUntil: Tick;
  hitIds: Int32Array;
  hitCursor: number;
  charmState: Float64Array;
  spawnedAt: Tick;
  prevLive: number;
  nextLive: number;
}

export interface BulletPool {
  readonly capacity: number;
  readonly items: readonly BulletEntity[];
  freeHead: number;
  liveCount: number;
  droppedSpawns: number;
  liveHead: number;
  liveTail: number;
}
