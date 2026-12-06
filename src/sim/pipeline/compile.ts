import charmsJson from '../../data/charms.json' with { type: 'json' };
import { MAX_SLOTS } from '../../data/tuning';
import type { CharmDefinition, CharmId, CompiledSegment, ScarfPipeline } from './types';

const definitions = charmsJson as unknown as readonly CharmDefinition[];
export const CHARM_DEFS: Readonly<Record<CharmId, CharmDefinition>> = Object.freeze(
  Object.fromEntries(definitions.map((def) => [def.id, def])) as Record<CharmId, CharmDefinition>,
);

function validateSlots(slots: readonly (CharmId | null)[]): void {
  if (slots.length !== MAX_SLOTS) throw new Error(`pipeline slots must have length ${MAX_SLOTS}`);
  for (let i = 0; i < slots.length; i += 1) {
    const id = slots[i];
    if (id !== null && CHARM_DEFS[id] === undefined) throw new Error(`unknown charm ${id}`);
  }
}

export function compilePipeline(id: number, slots: readonly (CharmId | null)[]): ScarfPipeline {
  validateSlots(slots);
  const segments: CompiledSegment[] = [];
  let start = 0;
  let segmentIndex = 0;
  for (let i = 0; i < slots.length; i += 1) {
    const charm = slots[i];
    if (charm === null || CHARM_DEFS[charm].role !== 'trigger') continue;
    const modifierSlots: number[] = [];
    const modifierIds: CharmId[] = [];
    for (let j = start; j < i; j += 1) {
      const mod = slots[j];
      if (mod !== null) {
        modifierSlots.push(j);
        modifierIds.push(mod);
      }
    }
    segments.push({ index: segmentIndex, startSlot: start, triggerSlot: i, triggerId: charm, modifierSlots, modifierIds });
    segmentIndex += 1;
    start = i + 1;
  }
  const modifierSlots: number[] = [];
  const modifierIds: CharmId[] = [];
  for (let j = start; j < slots.length; j += 1) {
    const mod = slots[j];
    if (mod !== null) {
      modifierSlots.push(j);
      modifierIds.push(mod);
    }
  }
  segments.push({ index: segmentIndex, startSlot: start, triggerSlot: -1, triggerId: null, modifierSlots, modifierIds });
  return { id, slots: Array.from(slots), segments, refCount: 0 };
}

export function compileEmptyPipeline(id: number, slots: readonly (CharmId | null)[]): ScarfPipeline {
  return compilePipeline(id, slots);
}
