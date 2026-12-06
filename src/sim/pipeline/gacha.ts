import { CHARM_DEFS } from './compile';
import type { CharmId } from './types';

export type DraftCardKind = 'charm' | 'shield_pack' | 'catnip_pack';

export interface DraftCard {
  readonly kind: DraftCardKind;
  readonly charm: CharmId | null;
}

export interface DraftState {
  pendingTicks: number;
  open: boolean;
  elite: boolean;
  openTick: number;
  cards: (DraftCard | null)[];
  rerollCost: number;
  freePickUsed: boolean;
  lockedId: string | null;
  lockedIndex: number;
}

export function createDraftState(): DraftState {
  return {
    pendingTicks: 0,
    open: false,
    elite: false,
    openTick: 0,
    cards: [null, null, null],
    rerollCost: 3,
    freePickUsed: false,
    lockedId: null,
    lockedIndex: -1,
  };
}

export function cardId(card: DraftCard): string {
  return card.kind === 'charm' ? String(card.charm) : card.kind;
}

export function cardFromId(id: string): DraftCard {
  if (id === 'shield_pack' || id === 'catnip_pack') return { kind: id, charm: null };
  return { kind: 'charm', charm: id as CharmId };
}

export const SUPPLY_IDS = ['shield_pack', 'catnip_pack'] as const;

interface WeightedEntry {
  readonly id: string;
  readonly weight: number;
}

export function draftPool(ownedTiers: ReadonlyMap<string, number>): WeightedEntry[] {
  const entries: WeightedEntry[] = [];
  for (const id of Object.keys(CHARM_DEFS) as CharmId[]) {
    const tier = ownedTiers.get(id) ?? 0;
    if (tier >= 3) continue;
    entries.push({ id, weight: tier > 0 ? 2.2 : 1 });
  }
  for (const id of SUPPLY_IDS) entries.push({ id, weight: 0.6 });
  return entries;
}

export function rollDraftIds(
  rng: { next(): number },
  ownedTiers: ReadonlyMap<string, number>,
  lockedId: string | null,
  lockedIndex: number,
): string[] {
  const pool = draftPool(ownedTiers).map((entry) => ({ ...entry }));
  const result: (string | null)[] = [null, null, null];
  if (lockedId !== null && lockedIndex >= 0 && lockedIndex < 3) {
    result[lockedIndex] = lockedId;
    const idx = pool.findIndex((entry) => entry.id === lockedId);
    if (idx >= 0) pool.splice(idx, 1);
  }
  for (let slot = 0; slot < 3; slot += 1) {
    if (result[slot] !== null) continue;
    if (pool.length === 0) break;
    let total = 0;
    for (const entry of pool) total += entry.weight;
    let roll = rng.next() * total;
    let picked = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        picked = i;
        break;
      }
    }
    result[slot] = pool[picked].id;
    pool.splice(picked, 1);
  }
  return result.map((id) => id ?? 'shield_pack');
}

export function upgradeBadge(tier: number): 'star2' | 'star3' | null {
  if (tier === 1) return 'star2';
  if (tier === 2) return 'star3';
  return null;
}

export interface CasinoState {
  spinsUsed: number;
  cost: number;
  open: boolean;
  rollTicks: number;
  reels: number[];
  outcome: number;
  outcomeTicks: number;
  allIn: boolean;
  ratIds: number[];
  ratTimer: number;
  ratKills: number;
  bountyId: number;
}

export function createCasinoState(): CasinoState {
  return { spinsUsed: 0, cost: 5, open: false, rollTicks: 0, reels: [0, 0, 0], outcome: 0, outcomeTicks: 0, allIn: false, ratIds: [], ratTimer: 0, ratKills: 0, bountyId: -1 };
}
