import { MAX_SLOTS } from '../../data/tuning';
import type { CharmId, CharmRegistry, CompiledSegment, ScarfPipeline } from './types';

export function compileEmptyPipeline(id: number, slots: readonly (CharmId | null)[]): ScarfPipeline {
  if (slots.length !== MAX_SLOTS) throw new Error(`pipeline slots must have length ${MAX_SLOTS}`);
  for (let i = 0; i < slots.length; i += 1) {
    if (slots[i] !== null) throw new Error('NOT IMPLEMENTED M2');
  }
  const segment: CompiledSegment = {
    index: 0,
    charms: [],
    slots: [],
    spawner: null,
  };
  return {
    id,
    slots: [null, null, null, null, null, null],
    segments: [segment],
    refCount: 0,
  };
}

export function compilePipeline(
  _slots: readonly (CharmId | null)[],
  _openSlots: number,
  _registry: CharmRegistry,
): never {
  throw new Error('NOT IMPLEMENTED M2');
}
