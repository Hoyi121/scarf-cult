import { HITSTOP_COOLDOWN_TICKS, HITSTOP_TICKS } from '../data/tuning';
import { EV_HITSTOP, pushEvent } from './core/events';
import type { SimulationState } from './index';

export function debugHitstop(sim: SimulationState): void {
  sim.hitstop = HITSTOP_TICKS;
  sim.hitstopCooldown = HITSTOP_TICKS + HITSTOP_COOLDOWN_TICKS;
  pushEvent(sim.events, EV_HITSTOP, sim.tick, 0, 0, 0);
}
