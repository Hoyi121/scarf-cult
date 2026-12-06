import { BASE_SHOT } from '../../data/tuning';
import { tieredParams } from './compile';
import type { CharmId, CompiledSegment } from './types';

export interface BulletDraft {
  count: number;
  damage: number;
  speedPxSec: number;
  radius: number;
  lifetimeSec: number;
  cooldownSec: number;
  pierce: number;
  knockback: number;
  spreadDeg: number;
  forceLifetimeSec: number;
  crit: number;
}

function num(value: number | string | boolean | undefined, fallback: number): number {
  return typeof value === 'number' ? value : fallback;
}

export function baseDraft(): BulletDraft {
  return {
    count: 1,
    damage: BASE_SHOT.damage,
    speedPxSec: 320,
    radius: BASE_SHOT.radius,
    lifetimeSec: 1.2,
    cooldownSec: 0.32,
    pierce: 0,
    knockback: 0,
    spreadDeg: 0,
    forceLifetimeSec: 0,
    crit: 0,
  };
}

export function applyOrderedModifier(draft: BulletDraft, id: CharmId, diceRoll = 1.2, tier: 1 | 2 | 3 = 1): void {
  const params = tieredParams(id, tier);
  switch (id) {
    case 'twin_button':
      draft.count *= Math.max(1, Math.round(num(params.countMult, 1)));
      draft.damage *= num(params.damageMult, 1);
      draft.spreadDeg = Math.max(draft.spreadDeg, num(params.spreadDeg, 0));
      break;
    case 'blood_fang':
      draft.damage += num(params.flatDamageAdd, 0);
      draft.knockback += num(params.knockbackAdd, 0);
      draft.lifetimeSec *= num(params.lifetimeMult, 1);
      break;
    case 'heavy_yarn':
      draft.radius *= num(params.radiusMult, 1);
      draft.damage *= num(params.damageMult, 1);
      draft.pierce += num(params.pierceAdd, 0);
      draft.speedPxSec *= num(params.speedMult, 1);
      break;
    case 'needle_pin':
      draft.speedPxSec *= num(params.speedMult, 1);
      draft.radius *= num(params.radiusMult, 1);
      draft.pierce += num(params.pierceAdd, 0);
      draft.damage *= num(params.damageMult, 1);
      break;
    case 'return_spool':
      draft.lifetimeSec += num(params.lifetimeAddSec, 0);
      break;
    case 'orbit_whisker':
      draft.lifetimeSec += num(params.lifetimeAddSec, 0);
      break;
    case 'gravity_knot':
      draft.speedPxSec *= num(params.speedMult, 1);
      break;
    case 'bone_dice': {
      const roll = Math.max(num(params.damageMin, 0.6), Math.min(num(params.damageMax, 2.1), diceRoll));
      draft.damage *= roll;
      if (roll >= num(params.critThreshold, 1.65)) {
        draft.damage += num(params.critFlatBonus, 3);
        draft.crit = 1;
      }
      const radiusT = (roll - num(params.damageMin, 0.6)) / Math.max(0.001, num(params.damageMax, 2.1) - num(params.damageMin, 0.6));
      draft.radius *= num(params.radiusMin, 0.85) + radiusT * (num(params.radiusMax, 1.45) - num(params.radiusMin, 0.85));
      break;
    }
    default:
      break;
  }
  draft.cooldownSec *= num(params.cooldownMult, 1);
}

export function draftForSegment(segment: CompiledSegment, diceRoll = 1.2): BulletDraft {
  const draft = baseDraft();
  for (let i = 0; i < segment.modifierIds.length; i += 1) applyOrderedModifier(draft, segment.modifierIds[i], diceRoll, segment.modifierTiers[i] ?? 1);
  if (segment.triggerId === 'hairball_sac') {
    draft.forceLifetimeSec = num(tieredParams('hairball_sac', segment.triggerTier).overrideLifetimeSec, draft.lifetimeSec);
    draft.lifetimeSec = draft.forceLifetimeSec;
  }
  if (segment.triggerId !== null) draft.cooldownSec *= num(tieredParams(segment.triggerId, segment.triggerTier).cooldownMult, 1);
  return draft;
}

export function segmentHas(segment: CompiledSegment, id: CharmId): boolean {
  return segment.modifierIds.includes(id);
}
