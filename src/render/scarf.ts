import { PAL } from '../data/palette';
import { ARENA_H, ARENA_W, SCARF_NODES } from '../data/tuning';

export interface ScarfState {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly px: Float64Array;
  readonly py: Float64Array;
  initialized: boolean;
}

export function createScarfState(): ScarfState {
  return {
    x: new Float64Array(SCARF_NODES),
    y: new Float64Array(SCARF_NODES),
    px: new Float64Array(SCARF_NODES),
    py: new Float64Array(SCARF_NODES),
    initialized: false,
  };
}

export function resetScarf(state: ScarfState, x: number, y: number, aim: number): void {
  const backX = -Math.cos(aim);
  const backY = -Math.sin(aim);
  for (let i = 0; i < SCARF_NODES; i += 1) {
    state.x[i] = x + backX * (i + 1) * 3.5;
    state.y[i] = y + backY * (i + 1) * 3.5 + 2;
    state.px[i] = state.x[i];
    state.py[i] = state.y[i];
  }
  state.initialized = true;
}

export function updateAndDrawScarf(
  ctx: CanvasRenderingContext2D,
  state: ScarfState,
  anchorX: number,
  anchorY: number,
  aim: number,
  dtMs: number,
): void {
  if (!state.initialized) resetScarf(state, anchorX, anchorY, aim);
  const dt = Math.min(2.5, Math.max(0.25, dtMs / 16.6667));
  const neckX = anchorX - Math.cos(aim) * 4.5;
  const neckY = anchorY - Math.sin(aim) * 4.5 + 1.5;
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
    state.x[i] = x + vx * dt;
    state.y[i] = y + vy * dt + 0.035 * dt;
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

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ARENA_W, ARENA_H);
  ctx.arc(anchorX, anchorY, 5.2, 0, Math.PI * 2);
  ctx.clip('evenodd');

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(state.x[0], state.y[0]);
  for (let i = 1; i < SCARF_NODES; i += 1) ctx.lineTo(state.x[i], state.y[i]);
  ctx.stroke();

  ctx.strokeStyle = PAL.CRIMSON;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(state.x[0], state.y[0]);
  for (let i = 1; i < SCARF_NODES; i += 1) ctx.lineTo(state.x[i], state.y[i]);
  ctx.stroke();
  ctx.restore();
}
