import { SCARF_NODES } from '../data/tuning';
import { cosApprox, sinApprox } from './math/trig';

export interface ScarfSimState {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
}

export function createScarfSim(x: number, y: number, aim: number): ScarfSimState {
  const state: ScarfSimState = {
    x: new Float64Array(SCARF_NODES),
    y: new Float64Array(SCARF_NODES),
    px: new Float64Array(SCARF_NODES),
    py: new Float64Array(SCARF_NODES),
  };
  resetScarfSim(state, x, y, aim);
  return state;
}

export function resetScarfSim(state: ScarfSimState, x: number, y: number, aim: number): void {
  const backX = -cosApprox(aim);
  const backY = -sinApprox(aim);
  for (let i = 0; i < SCARF_NODES; i += 1) {
    state.x[i] = x + backX * (i + 1) * 3.5;
    state.y[i] = y + backY * (i + 1) * 3.5 + 2;
    state.px[i] = state.x[i];
    state.py[i] = state.y[i];
  }
}

export function scarfNeck(x: number, y: number, aim: number): { x: number; y: number } {
  return { x: x - cosApprox(aim) * 4.5, y: y - sinApprox(aim) * 4.5 + 1.5 };
}

export function stepScarfSim(state: ScarfSimState, anchorX: number, anchorY: number, aim: number): void {
  const neckX = anchorX - cosApprox(aim) * 4.5;
  const neckY = anchorY - sinApprox(aim) * 4.5 + 1.5;
  state.x[0] = neckX;
  state.y[0] = neckY;
  state.px[0] = neckX;
  state.py[0] = neckY;

  for (let i = 1; i < SCARF_NODES; i += 1) {
    const x = state.x[i];
    const y = state.y[i];
    const vx = (x - state.px[i]) * 0.9;
    const vy = (y - state.py[i]) * 0.9;
    state.px[i] = x;
    state.py[i] = y;
    state.x[i] = x + vx;
    state.y[i] = y + vy + 0.035;
  }

  const segment = 4.2;
  for (let iteration = 0; iteration < 3; iteration += 1) {
    state.x[0] = neckX;
    state.y[0] = neckY;
    for (let i = 1; i < SCARF_NODES; i += 1) {
      const dx = state.x[i] - state.x[i - 1];
      const dy = state.y[i] - state.y[i - 1];
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      const diff = (dist - segment) / dist;
      if (i === 1) {
        state.x[i] -= dx * diff;
        state.y[i] -= dy * diff;
      } else {
        const half = diff * 0.5;
        state.x[i - 1] += dx * half;
        state.y[i - 1] += dy * half;
        state.x[i] -= dx * half;
        state.y[i] -= dy * half;
      }
    }
  }
}

export function distancePointToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  if (len2 === 0) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  let t = ((px - ax) * abx + (py - ay) * aby) / len2;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}
