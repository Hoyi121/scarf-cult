import type { CharmId } from '../sim/pipeline/types';

export type StarterClassId = 'red_scarf' | 'bell_priest' | 'catnip_mad';

export interface StarterClassDef {
  readonly id: StarterClassId;
  readonly name: string;
  readonly short: string;
  readonly hearts: number;
  readonly fireIntervalMult: number;
  readonly can: number;
  readonly catnip: number;
  readonly startCharms: readonly CharmId[];
  readonly grazeDamageMult: number;
}

export const STARTER_CLASSES: readonly StarterClassDef[] = [
  { id: 'red_scarf', name: '红巾野猫', short: '4心 · 射速+10% · 罐头猫草', hearts: 4, fireIntervalMult: 0.9, can: 1, catnip: 1, startCharms: [], grazeDamageMult: 1.25 },
  { id: 'bell_priest', name: '铃铛司铎', short: '3心 · 裂骨铃+弹墙爪', hearts: 3, fireIntervalMult: 1, can: 1, catnip: 1, startCharms: ['cracked_bell', 'ricochet_claw'], grazeDamageMult: 1.25 },
  { id: 'catnip_mad', name: '猫草疯子', short: '3心 · 回线轴+2猫草 · 擦弹+40%', hearts: 3, fireIntervalMult: 1, can: 0, catnip: 2, startCharms: ['return_spool'], grazeDamageMult: 1.75 },
];
