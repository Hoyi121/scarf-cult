import { PAL } from '../data/palette';
import { ARENA_H, ARENA_X, FRAME_H, FRAME_W, HP_PER_HEART, MAX_SLOTS, SIDEBAR_W } from '../data/tuning';
import type { SimulationState } from '../sim/index';
import type { CharmId } from '../sim/pipeline/types';
import { ZONES } from '../platform/canvas-controls';

export interface FrameUiState {
  mode: 'title' | 'game' | 'dead' | 'victory';
  moveActive: boolean;
  moveKnobX: number;
  moveKnobY: number;
  fireDir: number;
  selectedSlot: number;
  muted: boolean;
  showcaseOpen: boolean;
  portraitMood: 'normal' | 'demon' | 'scared' | 'frenzy';
  statsText: string;
  resultText: string;
}

function iconForCharm(id: CharmId): string {
  const icons: Record<string, string> = {
    cracked_bell: '铃', ricochet_claw: '爪', hairball_sac: '球', soul_collar: '魂',
    twin_button: '双', blood_fang: '牙', heavy_yarn: '重', needle_pin: '针',
    return_spool: '回', orbit_whisker: '星', catnip_ember: '火', pentagram_stamp: '阵',
  };
  return icons[id] ?? '?';
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, fill: 'full' | 'half' | 'empty'): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1.28, 1.28);
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-10, 0, -7, -8, 0, -4);
  ctx.bezierCurveTo(7, -8, 10, 0, 0, 7);
  ctx.closePath();
  if (fill === 'empty') ctx.fillStyle = PAL.DUSK;
  else ctx.fillStyle = PAL.CRIMSON;
  ctx.fill();
  ctx.stroke();
  if (fill === 'half') {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(0, -8, 10, 15);
  }
  ctx.restore();
}

function catPawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.strokeStyle = PAL.CRIMSON;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PAL.CRIMSON;
  ctx.beginPath();
  ctx.arc(x, y + r * 0.22, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  for (let i = -1; i <= 1; i += 1) {
    ctx.beginPath();
    ctx.arc(x + i * r * 0.32, y - r * 0.18 - Math.abs(i) * r * 0.08, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
}

function portrait(ctx: CanvasRenderingContext2D, mood: FrameUiState['portraitMood'], timeMs: number): void {
  const x = 56;
  const y = 42;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(-30, -30, 60, 60);
  ctx.strokeStyle = PAL.GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(-29, -29, 58, 58);
  ctx.fillStyle = PAL.BONE;
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, -5);
  ctx.lineTo(-27, -25);
  ctx.lineTo(-8, -15);
  ctx.moveTo(18, -5);
  ctx.lineTo(27, -25);
  ctx.lineTo(8, -15);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 0, 20, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const blink = mood === 'normal' && Math.floor(timeMs / 1800) % 4 === 3 && Math.floor(timeMs / 120) % 2 === 0;
  const shake = mood === 'frenzy' ? Math.sin(timeMs / 28) * 1.3 : 0;
  if (mood === 'demon') ctx.fillStyle = PAL.CRIMSON;
  else if (mood === 'scared') ctx.fillStyle = PAL.BONE;
  else ctx.fillStyle = PAL.INK;
  if (blink) {
    ctx.strokeStyle = PAL.INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-10, -2);
    ctx.lineTo(-4, -2);
    ctx.moveTo(4, -2);
    ctx.lineTo(10, -2);
    ctx.stroke();
  } else {
    ctx.fillRect(-10 + shake, -5, 6, mood === 'scared' ? 8 : 6);
    ctx.fillRect(4 - shake, -5, 6, mood === 'scared' ? 8 : 6);
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(-8 + shake, -4, 1, 1);
    ctx.fillRect(6 - shake, -4, 1, 1);
  }
  if (mood === 'demon') catPawStar(ctx, 0, -15, 5);
  if (mood === 'scared') {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(-3, 8, 6, 7);
  } else {
    ctx.strokeStyle = PAL.INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-3, 8);
    ctx.quadraticCurveTo(0, 10, 3, 8);
    ctx.stroke();
  }
  ctx.strokeStyle = PAL.INK;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(side * 12, 3);
    ctx.lineTo(side * 25, -1);
    ctx.moveTo(side * 12, 7);
    ctx.lineTo(side * 25, 9);
  }
  ctx.stroke();
  ctx.restore();
}

function minimap(ctx: CanvasRenderingContext2D, sim: SimulationState): void {
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(502, 24, 96, 40);
  ctx.strokeStyle = PAL.GOLD;
  ctx.strokeRect(502.5, 24.5, 95, 39);
  const cell = 5;
  let minGx = 99;
  let maxGx = -99;
  let minGy = 99;
  let maxGy = -99;
  for (const room of sim.dungeon.rooms) {
    minGx = Math.min(minGx, room.gx);
    maxGx = Math.max(maxGx, room.gx);
    minGy = Math.min(minGy, room.gy);
    maxGy = Math.max(maxGy, room.gy);
  }
  const mapW = (maxGx - minGx + 1) * (cell + 1);
  const mapH = (maxGy - minGy + 1) * (cell + 1);
  const ox = 502 + Math.floor((96 - mapW) / 2) - minGx * (cell + 1);
  const oy = 24 + Math.floor((40 - mapH) / 2) - minGy * (cell + 1);
  for (const room of sim.dungeon.rooms) {
    if (room.type === 'boss') ctx.fillStyle = PAL.CRIMSON;
    else if (room.type === 'altar') ctx.fillStyle = PAL.GOLD;
    else if (room.type === 'treasure') ctx.fillStyle = PAL.GOLD;
    else if (room.cleared || room.type === 'start') ctx.fillStyle = PAL.BONE;
    else ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(ox + room.gx * (cell + 1), oy + room.gy * (cell + 1), cell, cell);
    if (room.id === sim.roomId) {
      ctx.strokeStyle = PAL.CRIMSON;
      ctx.strokeRect(ox + room.gx * (cell + 1) - 1.5, oy + room.gy * (cell + 1) - 1.5, cell + 3, cell + 3);
    }
  }
}

function slots(ctx: CanvasRenderingContext2D, sim: SimulationState, selected: number): void {
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < MAX_SLOTS; i += 1) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = ZONES.slotX[col];
    const y = ZONES.slotY[row];
    const open = i < sim.player.openSlots;
    if (open) ctx.fillStyle = PAL.DUSK;
    else ctx.fillStyle = PAL.INK;
    ctx.fillRect(x, y, 32, 26);
    if (i === selected) ctx.strokeStyle = PAL.CRIMSON;
    else if (open) ctx.strokeStyle = PAL.BONE;
    else ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = i === selected ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, 31, 25);
    const charm = sim.player.charms[i];
    if (open && charm !== null) {
      ctx.fillStyle = PAL.BONE;
      ctx.fillText(iconForCharm(charm), x + 16, y + 13);
    } else if (!open) {
      ctx.fillStyle = PAL.GOLD;
      ctx.fillText('锁', x + 16, y + 13);
    }
  }
}

function controls(ctx: CanvasRenderingContext2D, sim: SimulationState, view: FrameUiState): void {
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = PAL.DUSK;
  ctx.beginPath();
  ctx.arc(ZONES.moveX, ZONES.moveY, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.BONE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ZONES.moveX, ZONES.moveY, 42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PAL.CRIMSON;
  ctx.beginPath();
  ctx.arc(ZONES.moveX + view.moveKnobX, ZONES.moveY + view.moveKnobY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.BONE;
  ctx.stroke();

  const dirs = [
    [0, -32, '▲', 3], [32, 0, '▶', 0], [0, 32, '▼', 1], [-32, 0, '◀', 2],
  ] as const;
  ctx.font = '900 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [dx, dy, label, index] of dirs) {
    const active = view.fireDir === index;
    if (active) ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(ZONES.fireX + dx - 14, ZONES.fireY + dy - 14, 28, 28);
    ctx.strokeStyle = PAL.BONE;
    ctx.strokeRect(ZONES.fireX + dx - 13.5, ZONES.fireY + dy - 13.5, 27, 27);
    if (active) ctx.fillStyle = PAL.INK;
    else ctx.fillStyle = PAL.BONE;
    ctx.fillText(label, ZONES.fireX + dx, ZONES.fireY + dy + 1);
  }

  ctx.font = '700 10px system-ui, sans-serif';
  for (const [x, label, count] of [[ZONES.canX, '罐头', sim.items.can], [ZONES.catnipX, '猫草', sim.items.catnip]] as const) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(x, ZONES.itemY, 34, 22);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(x + 0.5, ZONES.itemY + 0.5, 33, 21);
    ctx.fillStyle = PAL.BONE;
    ctx.fillText(`${label}${count}`, x + 17, ZONES.itemY + 11);
  }
}

function topBar(ctx: CanvasRenderingContext2D, view: FrameUiState): void {
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [zone, label] of [[ZONES.mute, view.muted ? '开声' : '静音'], [ZONES.eye, '眼']] as const) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.BONE;
    ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
    ctx.fillStyle = PAL.BONE;
    ctx.fillText(label, zone.x + zone.w / 2, zone.y + zone.h / 2 + 0.5);
  }
}

function sidebarBase(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(0, 0, SIDEBAR_W, FRAME_H);
  ctx.fillRect(FRAME_W - SIDEBAR_W, 0, SIDEBAR_W, FRAME_H);
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(0, 0, SIDEBAR_W - 2, FRAME_H);
  ctx.fillRect(FRAME_W - SIDEBAR_W + 2, 0, SIDEBAR_W - 2, FRAME_H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.CRIMSON;
  ctx.fillRect(SIDEBAR_W - 2, 0, 2, FRAME_H);
  ctx.fillRect(FRAME_W - SIDEBAR_W, 0, 2, FRAME_H);
}

function title(ctx: CanvasRenderingContext2D, view: FrameUiState, timeMs: number, sim: SimulationState): void {
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(0, 0, FRAME_W, FRAME_H);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = PAL.CRIMSON;
  ctx.font = '900 34px system-ui, sans-serif';
  ctx.fillText('SCARF.CULT', FRAME_W / 2, 78);
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText('咒巾猫秘社', FRAME_W / 2, 103);
  ctx.fillStyle = PAL.BONE;
  ctx.font = '600 12px system-ui, sans-serif';
  if (view.mode === 'victory' || view.mode === 'dead') {
    if (view.mode === 'victory') ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.CRIMSON;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(view.mode === 'victory' ? '铲屎官获救：笼中猫饭终于开罐' : '小猫倒下：毛线祭还差一点点', FRAME_W / 2, 126);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.fillText(`种子 ${sim.seed} · 用时 ${(sim.tick / 60).toFixed(1)}s · 擦弹 ${sim.counters.grazes}`, FRAME_W / 2, 144);
    ctx.fillText(`围巾 ${sim.player.charms.map((c) => c === null ? '空' : iconForCharm(c)).join(' ')}`, FRAME_W / 2, 159);
  } else {
    ctx.fillText('开始解救铲屎官', FRAME_W / 2, 136);
    const bob = Math.sin(timeMs / 300) * 2;
    catPawStar(ctx, FRAME_W / 2, 154 + bob, 11);
  }
  for (const [zone, label] of [[ZONES.daily, '挑战今日种子'], [ZONES.random, '再来一局']] as const) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.BONE;
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x + 1, zone.y + 1, zone.w - 2, zone.h - 2);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(label, zone.x + zone.w / 2, zone.y + 17);
  }
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillText('WASD 移动 · 方向键射击 · 触屏两侧祭坛操作', FRAME_W / 2, 228);
}

export function drawFrameUi(ctx: CanvasRenderingContext2D, sim: SimulationState, view: FrameUiState, timeMs: number): void {
  sidebarBase(ctx);
  portrait(ctx, view.portraitMood, timeMs);
  const hearts = Math.ceil(sim.player.maxHp / HP_PER_HEART);
  for (let i = 0; i < hearts; i += 1) {
    const hpInHeart = sim.player.hp - i * HP_PER_HEART;
    heart(ctx, 22 + i * 24, 88, hpInHeart >= 2 ? 'full' : hpInHeart === 1 ? 'half' : 'empty');
  }
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(ZONES.interact.x, ZONES.interact.y, ZONES.interact.w, ZONES.interact.h);
  ctx.strokeStyle = PAL.GOLD;
  ctx.strokeRect(ZONES.interact.x + 0.5, ZONES.interact.y + 0.5, ZONES.interact.w - 1, ZONES.interact.h - 1);
  ctx.fillStyle = PAL.BONE;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('互动 F', ZONES.interact.x + ZONES.interact.w / 2, ZONES.interact.y + ZONES.interact.h / 2 + 1);
  topBar(ctx, view);
  minimap(ctx, sim);
  slots(ctx, sim, view.selectedSlot);
  controls(ctx, sim, view);
  if (sim.player.grazeChargeTicks > 0) {
    ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(503, 84, 90, 94);
  }
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '600 8px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(view.statsText, SIDEBAR_W / 2, 282);
  if (sim.boss !== null) {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(176, 5, 256, 10);
    ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(177, 6, Math.max(0, 254 * sim.boss.hp / sim.boss.maxHp), 8);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(176.5, 5.5, 255, 9);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '700 8px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`戴森之眼 ${sim.boss.phase === 1 ? '一阶段' : '二阶段'}`, 304, 11);
  }
  if (view.mode !== 'game') title(ctx, view, timeMs, sim);
}

export function drawArenaFrameDecor(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(ARENA_X + 1, 1, 382, ARENA_H - 2);
}
