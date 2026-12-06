import { PAL } from '../data/palette';
import { ARENA_H, ARENA_W, SCARF_NODES } from '../data/tuning';
import type { CharmId } from '../sim/pipeline/types';
import type { ScarfSimState } from '../sim/scarf';

export function drawScarf(
  ctx: CanvasRenderingContext2D,
  state: ScarfSimState,
  anchorX: number,
  anchorY: number,
  charms: readonly (CharmId | null)[],
  flashTicks: number,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, ARENA_W, ARENA_H);
  ctx.arc(anchorX, anchorY, 8, 0, Math.PI * 2);
  ctx.clip('evenodd');

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < SCARF_NODES; i += 1) {
    const t = i / (SCARF_NODES - 1);
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 4.8 - t * 2.4;
    ctx.beginPath();
    ctx.moveTo(state.x[i - 1], state.y[i - 1]);
    ctx.lineTo(state.x[i], state.y[i]);
    ctx.stroke();
    ctx.globalAlpha = 0.34;
    ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(state.x[i - 1], state.y[i - 1] - 1);
    ctx.lineTo(state.x[i], state.y[i] - 1);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.24;
  ctx.strokeStyle = PAL.CRIMSON;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(state.x[SCARF_NODES - 4], state.y[SCARF_NODES - 4]);
  for (let i = SCARF_NODES - 3; i < SCARF_NODES; i += 1) ctx.lineTo(state.x[i], state.y[i]);
  ctx.stroke();
  if (flashTicks > 0) {
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(state.x[0], state.y[0]);
    for (let i = 1; i < SCARF_NODES; i += 1) ctx.lineTo(state.x[i], state.y[i]);
    ctx.stroke();
    ctx.globalAlpha = 0.42;
    ctx.strokeStyle = PAL.BONE;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(state.x[0], state.y[0]);
    for (let i = 1; i < SCARF_NODES; i += 1) ctx.lineTo(state.x[i], state.y[i]);
    ctx.stroke();
  }
  ctx.restore();

  for (let slot = 0; slot < Math.min(6, charms.length); slot += 1) {
    const charm = charms[slot];
    if (charm === null) continue;
    const node = Math.min(SCARF_NODES - 1, 2 + slot);
    const x = state.x[node];
    const y = state.y[node];
    if (charm === 'cracked_bell' || charm === 'return_spool' || charm === 'needle_pin') ctx.fillStyle = PAL.GOLD;
    else if (charm === 'orbit_whisker' || charm === 'twin_button' || charm === 'ricochet_claw' || charm === 'blood_fang') ctx.fillStyle = PAL.BONE;
    else if (charm === 'soul_collar') ctx.fillStyle = PAL.INK;
    else if (charm === 'catnip_ember') ctx.fillStyle = PAL.DUSK;
    else ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2);
  }
  ctx.restore();
}
