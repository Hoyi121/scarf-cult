import { AIM_QUANTUM } from '../../data/tuning';
import { normalizeAngle, TWO_PI } from './trig';

export function clampInt(value: number, lo: number, hi: number): number {
  const v = Math.round(value);
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

export function quantizeAxis(value: number): number {
  return clampInt(value, -127, 127);
}

export function quantizeAngle(angle: number): number {
  const normalized = normalizeAngle(angle);
  return Math.round((normalized / TWO_PI) * AIM_QUANTUM) % AIM_QUANTUM;
}
