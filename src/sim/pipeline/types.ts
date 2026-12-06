export type CharmId =
  | 'cracked_bell'
  | 'ricochet_claw'
  | 'hairball_sac'
  | 'soul_collar'
  | 'twin_button'
  | 'blood_fang'
  | 'heavy_yarn'
  | 'needle_pin'
  | 'return_spool'
  | 'orbit_whisker'
  | 'catnip_ember'
  | 'pentagram_stamp'
  | 'mirror_yarn'
  | 'gravity_knot'
  | 'static_fur'
  | 'mimic_stitch'
  | 'bone_dice'
  | 'yarn_leech';

export type CharmRole = 'modifier' | 'trigger';
export type CharmHook = 'onFire' | 'onTravel' | 'onHit' | 'onExpire';

export interface CharmDefinition {
  readonly id: CharmId;
  readonly name: string;
  readonly role: CharmRole;
  readonly hook: CharmHook;
  readonly rarity: string;
  readonly description: string;
  readonly params: Readonly<Record<string, number | string | boolean>>;
  readonly star2?: Readonly<Record<string, number | string | boolean>>;
  readonly star3?: Readonly<Record<string, number | string | boolean>>;
}

export interface CompiledSegment {
  readonly index: number;
  readonly startSlot: number;
  readonly triggerSlot: number;
  readonly triggerId: CharmId | null;
  readonly triggerTier: 1 | 2 | 3;
  readonly modifierSlots: readonly number[];
  readonly modifierIds: readonly CharmId[];
  readonly modifierTiers: readonly (1 | 2 | 3)[];
}

export interface ScarfPipeline {
  readonly id: number;
  readonly slots: readonly (CharmId | null)[];
  readonly segments: readonly CompiledSegment[];
  refCount: number;
}
