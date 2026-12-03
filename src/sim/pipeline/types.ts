import type { SfxId } from '../../data/sfx.data';
import type { BulletEntity, EndReason } from '../bullets/types';
import type { EntityId, Tick } from '../core/types';
import type { RngView } from '../rng/types';

export type CharmId =
  | 'TWIN' | 'HEAVY' | 'SWIFT' | 'YARN'
  | 'HOMING' | 'WAVE' | 'BOOMERANG'
  | 'PIERCE' | 'BOUNCE' | 'HEX'
  | 'SPLIT' | 'ECHO';

export interface ShotSpec {
  angle: number;
  speed: number;
  radius: number;
  damage: number;
  life: number;
}

export interface ShotBuffer {
  count: number;
  readonly specs: ShotSpec[];
  readonly capacity: 16;
  dropped: number;
}

export interface HitOutcome {
  damage: number;
  reflect: boolean;
  terminate: boolean;
}

export interface CommandSink {
  spawnChildren(parent: Readonly<BulletEntity>, angleOffsets: readonly number[], damageMul: number, at: 'current' | 'origin'): void;
  applyStatus(target: EntityId, status: 'hex', ticks: number): void;
  sfx(id: SfxId): void;
}

export interface WorldView {
  readonly playerX: number;
  readonly playerY: number;
  readonly playerAim: number;
  nearestEnemy(x: number, y: number, maxDist: number): EntityId;
  enemyPos(id: EntityId): { readonly x: number; readonly y: number } | null;
}

export interface CharmCtx {
  readonly tick: Tick;
  readonly slot: number;
  readonly world: WorldView;
  readonly rng: RngView;
}

export interface CharmModifier {
  readonly id: CharmId;
  readonly kind: 'fire' | 'travel' | 'hit' | 'spawner';
  onFire?(ctx: CharmCtx, shots: ShotBuffer): void;
  onTravel?(ctx: CharmCtx, b: Readonly<BulletEntity>, vel: { x: number; y: number }, state: Float64Array): void;
  onHit?(ctx: CharmCtx, b: Readonly<BulletEntity>, target: EntityId, out: HitOutcome, state: Float64Array): void;
  onExpire?(ctx: CharmCtx, b: Readonly<BulletEntity>, reason: EndReason, cmd: CommandSink): void;
}

export interface CompiledSegment {
  readonly index: number;
  readonly charms: readonly CharmModifier[];
  readonly slots: readonly number[];
  readonly spawner: CharmModifier | null;
}

export interface ScarfPipeline {
  readonly id: number;
  readonly slots: readonly (CharmId | null)[];
  readonly segments: readonly CompiledSegment[];
  refCount: number;
}

export type CharmRegistry = Readonly<Record<CharmId, CharmModifier>>;
export type CompilePipeline = (slots: readonly (CharmId | null)[], openSlots: number, registry: CharmRegistry) => ScarfPipeline;
