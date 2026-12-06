import { PAL } from '../data/palette';
import { ARENA_H, ARENA_X, FRAME_H, FRAME_W, HP_PER_HEART, MAX_SLOTS, SIDEBAR_W } from '../data/tuning';
import type { SimulationState } from '../sim/index';
import type { CharmId } from '../sim/pipeline/types';
import { ZONES } from '../platform/canvas-controls';
import { drawCat } from './cat';
import { drawSprite, hasSprite } from './spriteLoader';
import { fillTextCached } from './text-cache';
import { STARTER_CLASSES } from '../data/classes';
import { CHARM_DEFS } from '../sim/pipeline/compile';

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
  titleSubtitle?: string;
  controlsHint?: string;
  skipIntro?: boolean;
  starterClassIndex?: number;
  codexOpen?: boolean;
  codexIds?: readonly string[];
  achievementText?: string;
  hideDebug?: boolean;
}

function iconForCharm(id: CharmId): string {
  const icons: Record<string, string> = {
    cracked_bell: '铃', ricochet_claw: '爪', hairball_sac: '球', soul_collar: '魂',
    twin_button: '双', blood_fang: '牙', heavy_yarn: '重', needle_pin: '针',
    return_spool: '回', orbit_whisker: '星', catnip_ember: '火', pentagram_stamp: '阵',
    mirror_yarn: '镜', gravity_knot: '引', static_fur: '电', mimic_stitch: '替', bone_dice: '骰', yarn_leech: '汲',
  };
  return icons[id] ?? '?';
}


function drawCharmIcon(ctx: CanvasRenderingContext2D, charm: CharmId, x: number, y: number, size: number): boolean {
  const sprite = `charm_${charm}`;
  if (!hasSprite(sprite)) return false;
  return drawSprite(ctx, sprite, x, y, { width: size, height: size });
}

function drawPickupIcon(ctx: CanvasRenderingContext2D, kind: 'heart' | 'shield' | 'coin' | 'can' | 'catnip', x: number, y: number, size: number, alpha = 1): boolean {
  const sprite = `pickup_${kind}`;
  if (!hasSprite(sprite)) return false;
  return drawSprite(ctx, sprite, x, y, { width: size, height: size, alpha });
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const tokens: string[] = [];
  let latin = '';
  for (const ch of text) {
    if (/[0-9A-Za-z.]/.test(ch)) {
      latin += ch;
    } else {
      if (latin !== '') { tokens.push(latin); latin = ''; }
      tokens.push(ch);
    }
  }
  if (latin !== '') tokens.push(latin);
  const lines: string[] = [];
  let line = '';
  let truncated = false;
  for (const token of tokens) {
    if (line === '' && token === ' ') continue;
    if (line !== '' && ctx.measureText(line + token).width > maxWidth) {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) { truncated = true; break; }
      if (token === ' ') continue;
    }
    line += token;
  }
  if (!truncated && line !== '') {
    if (lines.length >= maxLines) truncated = true;
    else lines.push(line);
  }
  if (truncated && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = ctx.measureText(`${last}…`).width <= maxWidth ? `${last}…` : `${last.slice(0, -1)}…`;
  }
  return lines;
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, fill: 'full' | 'half' | 'empty' | 'gold' | 'goldHalf'): void {
  ctx.save();
  ctx.translate(x, y);
  const gold = fill === 'gold' || fill === 'goldHalf';
  const empty = fill === 'empty';
  if (drawPickupIcon(ctx, gold ? 'shield' : 'heart', 0, 0, 18, empty ? 0.28 : 1)) {
    if (fill === 'half' || fill === 'goldHalf') {
      ctx.fillStyle = PAL.DUSK;
      ctx.globalAlpha = 0.82;
      ctx.fillRect(0, -9, 10, 18);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    return;
  }
  ctx.scale(1.28, 1.28);
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, 7);
  ctx.bezierCurveTo(-10, 0, -7, -8, 0, -4);
  ctx.bezierCurveTo(7, -8, 10, 0, 0, 7);
  ctx.closePath();
  if (fill === 'empty') ctx.fillStyle = PAL.DUSK;
  else if (fill === 'gold' || fill === 'goldHalf') ctx.fillStyle = PAL.GOLD;
  else ctx.fillStyle = PAL.CRIMSON;
  ctx.fill();
  ctx.stroke();
  if (fill === 'half' || fill === 'goldHalf') {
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


export function drawAwakenAura(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, timeMs: number): void {
  for (let i = 0; i < 6; i += 1) {
    const angle = timeMs / 900 * (i % 2 === 0 ? 1 : -1) + i * 1.047;
    const wobble = Math.sin(timeMs / 310 + i * 2.2) * 3;
    const px = cx + Math.cos(angle) * (radius + wobble);
    const py = cy + Math.sin(angle) * (radius + wobble) * 0.72;
    if (i % 2 === 0) ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.CRIMSON;
    ctx.globalAlpha = 0.5 + Math.sin(timeMs / 200 + i) * 0.25;
    ctx.fillRect(px - 1, py - 1, 2, 2);
  }
  ctx.globalAlpha = 1;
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
  const portraitSprite = mood === 'demon' ? 'portrait_demon' : mood === 'frenzy' ? 'portrait_frenzy' : mood === 'scared' ? 'portrait_scared' : 'portrait_normal';
  if (drawSprite(ctx, portraitSprite, 0, 0, { width: 52, height: 52 })) {
    ctx.restore();
    return;
  }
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
    if (room.type === 'altar') {
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(ox + room.gx * (cell + 1) + 2, oy + room.gy * (cell + 1) + 2, 1, 1);
    }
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
    const tier = sim.player.slotTiers[i];
    if (i === selected) ctx.strokeStyle = PAL.CRIMSON;
    else if (tier === 3) ctx.strokeStyle = PAL.CRIMSON;
    else if (tier === 2) ctx.strokeStyle = PAL.GOLD;
    else if (open) ctx.strokeStyle = PAL.BONE;
    else ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = i === selected ? 2 : 1;
    ctx.strokeRect(x + 0.5, y + 0.5, 31, 25);
    const charm = sim.player.charms[i];
    if (open && charm !== null) {
      if (!drawCharmIcon(ctx, charm, x + 16, y + 13, 20)) {
        ctx.fillStyle = PAL.BONE;
        fillTextCached(ctx,iconForCharm(charm), x + 16, y + 13);
      }
    } else if (!open) {
      ctx.fillStyle = PAL.GOLD;
      fillTextCached(ctx,'锁', x + 16, y + 13);
    }
    if (tier === 3) ctx.fillStyle = PAL.CRIMSON;
    else if (tier === 2) ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.BONE;
    for (let dot = 0; dot < tier; dot += 1) {
      ctx.beginPath();
      ctx.arc(x + 9 + dot * 7, y + 23, 1.3, 0, Math.PI * 2);
      ctx.fill();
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
    fillTextCached(ctx,label, ZONES.fireX + dx, ZONES.fireY + dy + 1);
  }

  ctx.font = '700 10px system-ui, sans-serif';
  for (const [x, label, count, kind] of [[ZONES.canX, '罐头', sim.items.can, 'can'], [ZONES.catnipX, '猫草', sim.items.catnip, 'catnip']] as const) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(x, ZONES.itemY, 34, 22);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(x + 0.5, ZONES.itemY + 0.5, 33, 21);
    if (!drawPickupIcon(ctx, kind, x + 9, ZONES.itemY + 11, 14)) {
      ctx.fillStyle = PAL.BONE;
      fillTextCached(ctx,label, x + 10, ZONES.itemY + 11);
    }
    ctx.fillStyle = PAL.BONE;
    ctx.font = '800 10px system-ui, sans-serif';
    fillTextCached(ctx,String(count), x + 25, ZONES.itemY + 11);
  }
}

function topBar(ctx: CanvasRenderingContext2D, view: FrameUiState): void {
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const buttons: readonly [{ x: number; y: number; w: number; h: number }, string][] = view.hideDebug === true
    ? [[ZONES.mute, view.muted ? '开声' : '静音']]
    : [[ZONES.mute, view.muted ? '开声' : '静音'], [ZONES.eye, '眼']];
  for (const [zone, label] of buttons) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.BONE;
    ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
    ctx.fillStyle = PAL.BONE;
    fillTextCached(ctx,label, zone.x + zone.w / 2, zone.y + zone.h / 2 + 0.5);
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

function victoryRescueArt(ctx: CanvasRenderingContext2D, timeMs: number): void {
  const cageX = 220;
  const cageY = 64;
  const cageW = 66;
  const cageH = 50;
  ctx.strokeStyle = PAL.GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(cageX, cageY, cageW, cageH);
  ctx.lineWidth = 1;
  for (let x = cageX + 10; x < cageX + cageW; x += 11) {
    ctx.beginPath();
    ctx.moveTo(x, cageY);
    ctx.lineTo(x, cageY + cageH);
    ctx.stroke();
  }
  ctx.fillStyle = PAL.BONE;
  ctx.fillRect(cageX + 25, cageY + 13, 16, 14);
  ctx.fillRect(cageX + 22, cageY + 27, 22, 17);
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(cageX + 29, cageY + 19, 2, 2);
  ctx.fillRect(cageX + 36, cageY + 19, 2, 2);
  ctx.fillStyle = PAL.CRIMSON;
  ctx.fillRect(cageX + 31, cageY + 25, 5, 2);
  ctx.fillStyle = PAL.GOLD;
  ctx.fillRect(cageX + 47, cageY + 34, 10, 9);
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(cageX + 48, cageY + 36, 8, 2);

  const catX = 344;
  const catY = 94 + Math.sin(timeMs / 260) * 1.5;
  ctx.strokeStyle = PAL.CRIMSON;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(catX - 7, catY + 1);
  for (let i = 1; i <= 8; i += 1) {
    ctx.lineTo(catX - 7 - i * 7, catY + 1 + Math.sin(timeMs / 150 + i * 0.8) * 5);
  }
  ctx.stroke();
  drawCat(ctx, catX, catY, Math.PI, 1.2, 0, timeMs, 0, 'lift');
}

function title(ctx: CanvasRenderingContext2D, view: FrameUiState, timeMs: number, sim: SimulationState): void {
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(0, 0, FRAME_W, FRAME_H);
  ctx.textAlign = 'center';
  const result = view.mode === 'victory' || view.mode === 'dead';
  if (!result) {
    ctx.fillStyle = PAL.CRIMSON;
    ctx.font = '900 32px system-ui, sans-serif';
    fillTextCached(ctx,view.titleSubtitle ?? 'SCARF.CULT', FRAME_W / 2, 58);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '700 16px system-ui, sans-serif';
    fillTextCached(ctx,'咒巾猫秘社', FRAME_W / 2, 84);
    const catY = 105 + Math.sin(timeMs / 300) * 2;
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(FRAME_W / 2 - 8, catY + 2);
    for (let i = 1; i <= 9; i += 1) {
      ctx.lineTo(FRAME_W / 2 - 8 - i * 8, catY + 2 + Math.sin(timeMs / 140 + i * 0.75) * 5);
    }
    ctx.stroke();
    drawCat(ctx, FRAME_W / 2, catY, 0, 1.2, 0, timeMs);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 10px system-ui, sans-serif';
    const selectedClass = view.starterClassIndex ?? 0;
    ctx.textAlign = 'center';
    for (let i = 0; i < STARTER_CLASSES.length; i += 1) {
      const zone = ZONES.classCards[i];
      const def = STARTER_CLASSES[i];
      if (i === selectedClass) ctx.fillStyle = PAL.DUSK;
      else ctx.fillStyle = PAL.INK;
      ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
      if (i === selectedClass) ctx.strokeStyle = PAL.GOLD;
      else ctx.strokeStyle = PAL.BONE;
      ctx.lineWidth = i === selectedClass ? 2 : 1;
      ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
      if (i === selectedClass) ctx.fillStyle = PAL.GOLD;
      else ctx.fillStyle = PAL.BONE;
      ctx.font = '800 12px system-ui, sans-serif';
      fillTextCached(ctx,def.name, zone.x + zone.w / 2, zone.y + 14);
      ctx.fillStyle = PAL.BONE;
      ctx.font = '600 8px system-ui, sans-serif';
      fillTextCached(ctx,def.short, zone.x + zone.w / 2, zone.y + 30);
    }
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(ZONES.codex.x, ZONES.codex.y, ZONES.codex.w, ZONES.codex.h);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(ZONES.codex.x + 0.5, ZONES.codex.y + 0.5, ZONES.codex.w - 1, ZONES.codex.h - 1);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '700 10px system-ui, sans-serif';
    fillTextCached(ctx,'图鉴', ZONES.codex.x + ZONES.codex.w / 2, ZONES.codex.y + 14);
  } else {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(144, 34, 320, 190);
    if (view.mode === 'victory') ctx.strokeStyle = PAL.GOLD;
    else ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 2;
    ctx.strokeRect(145, 35, 318, 188);
    if (view.mode === 'victory') victoryRescueArt(ctx, timeMs);
    else catPawStar(ctx, FRAME_W / 2, 82, 16);
    if (view.mode === 'victory') ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.CRIMSON;
    ctx.font = '800 14px system-ui, sans-serif';
    fillTextCached(ctx,view.mode === 'victory' ? '铲屎官获救：笼中猫饭终于开罐' : '小猫倒下：毛线祭还差一点点', FRAME_W / 2, 52);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 10px system-ui, sans-serif';
    fillTextCached(ctx,`种子 ${sim.seed} · 用时 ${(sim.tick / 60).toFixed(1)}s · 擦弹 ${sim.counters.grazes} · ★★x${sim.counters.star2Merges} ★★★x${sim.counters.star3Merges}`, FRAME_W / 2, 126);
    fillTextCached(ctx,`围巾 ${sim.player.charms.map((c) => c === null ? '空' : iconForCharm(c)).join(' ')}`, FRAME_W / 2, 141);
    if (view.mode === 'victory') {
      ctx.font = '600 9px system-ui, sans-serif';
      fillTextCached(ctx,'铲屎官：先别庆祝，我好像被饿小了一圈。', FRAME_W / 2, 156);
      fillTextCached(ctx,'猫：救援成功，但你仍欠我三十罐。', FRAME_W / 2, 169);
    } else {
      ctx.font = '600 9px system-ui, sans-serif';
      fillTextCached(ctx,'秘社把毛线团收走了，只留下一个空罐头。', FRAME_W / 2, 160);
    }
  }
  const randomLabel = result ? '再来一局' : '开始解救铲屎官';
  const dailyLabel = result ? '挑战今日种子' : '每日种子挑战';
  for (const [zone, label] of [[ZONES.random, randomLabel], [ZONES.daily, dailyLabel]] as const) {
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.BONE;
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x + 1, zone.y + 1, zone.w - 2, zone.h - 2);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '700 13px system-ui, sans-serif';
    fillTextCached(ctx,label, zone.x + zone.w / 2, zone.y + 17);
  }
  if (view.mode === 'victory') {
    const zone = ZONES.loopPlus;
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(zone.x + 1, zone.y + 1, zone.w - 2, zone.h - 2);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '700 12px system-ui, sans-serif';
    fillTextCached(ctx,'开启二周目轮回', zone.x + zone.w / 2, zone.y + 17);
  }
  if (!result) {
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '600 10px system-ui, sans-serif';
    fillTextCached(ctx,view.controlsHint ?? 'WASD 移动 · 方向键射击 · 触屏两侧祭坛操作', FRAME_W / 2, 228);
    ctx.fillStyle = PAL.BONE;
    ctx.font = '500 8px system-ui, sans-serif';
    fillTextCached(ctx,'抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。', FRAME_W / 2, 278);
  }
  if (!result && view.codexOpen === true) {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(124, 28, 360, 226);
    ctx.strokeStyle = PAL.GOLD;
    ctx.lineWidth = 2;
    ctx.strokeRect(125, 29, 358, 224);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '800 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    fillTextCached(ctx,'秘社饰物图鉴', 304, 46);
    const ids = Object.keys(CHARM_DEFS) as CharmId[];
    const unlocked = new Set(view.codexIds ?? []);
    for (let i = 0; i < ids.length; i += 1) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 140 + col * 112;
      const y = 60 + row * 31;
      const id = ids[i];
      const open = unlocked.has(id);
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(x, y, 104, 26);
      if (open) ctx.strokeStyle = PAL.BONE;
      else ctx.strokeStyle = PAL.DUSK;
      ctx.strokeRect(x + 0.5, y + 0.5, 103, 25);
      if (open) ctx.fillStyle = PAL.GOLD;
      else ctx.fillStyle = PAL.BONE;
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.textAlign = 'left';
      const drewIcon = open && drawCharmIcon(ctx, id, x + 11, y + 11, 15);
      fillTextCached(ctx,open ? `${drewIcon ? '' : `${iconForCharm(id)} `}${CHARM_DEFS[id].name}` : '???', x + (drewIcon ? 22 : 5), y + 11);
      ctx.fillStyle = PAL.BONE;
      ctx.font = '500 7px system-ui, sans-serif';
      const desc = open ? CHARM_DEFS[id].description : '未发现的神秘织物';
      fillTextCached(ctx,desc.slice(0, 15), x + 5, y + 21);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 8px system-ui, sans-serif';
    fillTextCached(ctx,'再次点击图鉴关闭 · 对局中拾取后永久解锁', 304, 246);
  }
}


function draftModal(ctx: CanvasRenderingContext2D, sim: SimulationState, timeMs: number): void {
  const d = sim.draft;
  ctx.save();
  ctx.globalAlpha = 0.66;
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(ARENA_X, 0, 384, FRAME_H);
  ctx.globalAlpha = 1;
  const tiers = new Map<string, number>();
  for (let i = 0; i < sim.player.charms.length; i += 1) {
    const charm = sim.player.charms[i];
    if (charm !== null) tiers.set(charm, sim.player.slotTiers[i]);
  }
  const age = sim.tick - d.openTick;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < ZONES.draftCards.length; i += 1) {
    const zone = ZONES.draftCards[i];
    const card = d.cards[i];
    if (card === null || card === undefined) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
      ctx.globalAlpha = 1;
      continue;
    }
    const slide = age < 10 ? (10 - age) * 6 : 0;
    const cy = zone.y + slide;
    let borderRare = false;
    let borderGold = false;
    if (card.kind === 'charm' && card.charm !== null) {
      const rarity = CHARM_DEFS[card.charm].rarity;
      borderRare = rarity === 'rare';
      borderGold = rarity === 'uncommon';
    } else {
      borderGold = true;
    }
    const ownedTier = card.kind === 'charm' && card.charm !== null ? tiers.get(card.charm) ?? 0 : 0;
    const frameTier = card.kind === 'charm' && card.charm !== null ? Math.min(3, ownedTier + 1) : 1;
    const frameSprite = frameTier === 3 ? 'card_frame_3' : frameTier === 2 ? 'card_frame_2' : 'card_frame_1';
    const drewCardFrame = drawSprite(ctx, frameSprite, zone.x + zone.w / 2, cy + zone.h / 2, { width: zone.w, height: zone.h });
    if (!drewCardFrame) {
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(zone.x, cy, zone.w, zone.h);
      if (borderRare) ctx.strokeStyle = PAL.CRIMSON;
      else if (borderGold) ctx.strokeStyle = PAL.GOLD;
      else ctx.strokeStyle = PAL.BONE;
      ctx.lineWidth = 2;
      ctx.strokeRect(zone.x + 1, cy + 1, zone.w - 2, zone.h - 2);
    }
    if (age < 12) {
      ctx.globalAlpha = (12 - age) / 12;
      ctx.strokeStyle = PAL.GOLD;
      ctx.lineWidth = 3;
      ctx.strokeRect(zone.x - 1, cy - 1, zone.w + 2, zone.h + 2);
      ctx.globalAlpha = 1;
    }
    const isCharm = card.kind === 'charm' && card.charm !== null;
    const icon = isCharm ? iconForCharm(card.charm as CharmId) : card.kind === 'shield_pack' ? '护' : '草';
    const name = isCharm ? CHARM_DEFS[card.charm as CharmId].name : card.kind === 'shield_pack' ? '护心罐头' : '猫草狂欢包';
    const desc = isCharm ? CHARM_DEFS[card.charm as CharmId].description : card.kind === 'shield_pack' ? '毛线护心+1 与 罐头+1' : '猫草+2 狂欢补给';
    let drewIcon = false;
    if (isCharm) drewIcon = drawCharmIcon(ctx, card.charm as CharmId, zone.x + zone.w / 2, cy + 46, 28);
    else if (card.kind === 'shield_pack') {
      const shield = drawPickupIcon(ctx, 'shield', zone.x + zone.w / 2 - 9, cy + 46, 20);
      const can = drawPickupIcon(ctx, 'can', zone.x + zone.w / 2 + 10, cy + 46, 20);
      drewIcon = shield && can;
    } else drewIcon = drawPickupIcon(ctx, 'catnip', zone.x + zone.w / 2, cy + 46, 28);
    if (!drewIcon) {
      if (borderRare) ctx.fillStyle = PAL.CRIMSON;
      else if (borderGold) ctx.fillStyle = PAL.GOLD;
      else ctx.fillStyle = PAL.BONE;
      ctx.font = '900 22px system-ui, sans-serif';
      fillTextCached(ctx,icon, zone.x + zone.w / 2, cy + 46);
    }
    ctx.fillStyle = PAL.BONE;
    ctx.font = '800 10px system-ui, sans-serif';
    fillTextCached(ctx,name, zone.x + zone.w / 2, cy + 62);
    ctx.font = '600 8px system-ui, sans-serif';
    const tier = isCharm ? tiers.get(card.charm as string) ?? 0 : 0;
    const hasUpgradeHint = isCharm && (tier === 1 || tier === 2);
    if (hasUpgradeHint) {
      const flash = Math.floor(timeMs / 240) % 2 === 0;
      if (flash) ctx.fillStyle = PAL.GOLD; else ctx.fillStyle = PAL.CRIMSON;
      ctx.font = '800 8px system-ui, sans-serif';
      fillTextCached(ctx,tier === 1 ? '可升金 ★★!' : '可觉醒 ★★★!', zone.x + zone.w / 2, cy + 73);
    }
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 8px system-ui, sans-serif';
    const descLines = wrapTextLines(ctx, desc, Math.floor(zone.w * 62 / 90) - 4, hasUpgradeHint ? 2 : 3);
    for (let li = 0; li < descLines.length; li += 1) {
      fillTextCached(ctx,descLines[li], zone.x + zone.w / 2, cy + (hasUpgradeHint ? 83 : 78) + li * 8);
    }
    ctx.fillStyle = PAL.BONE;
    ctx.font = '700 9px system-ui, sans-serif';
    fillTextCached(ctx,`${i + 1}`, zone.x + 8, cy + 10);
    const lockX = zone.x + zone.w - ZONES.draftLockSize - 2;
    const lockY = cy + 2;
    const locked = d.lockedIndex === i;
    if (locked) ctx.fillStyle = PAL.GOLD; else ctx.fillStyle = PAL.INK;
    ctx.fillRect(lockX, lockY, ZONES.draftLockSize, ZONES.draftLockSize);
    if (locked) ctx.strokeStyle = PAL.CRIMSON; else ctx.strokeStyle = PAL.BONE;
    ctx.lineWidth = 1;
    ctx.strokeRect(lockX + 0.5, lockY + 0.5, ZONES.draftLockSize - 1, ZONES.draftLockSize - 1);
    if (locked) ctx.fillStyle = PAL.INK; else ctx.fillStyle = PAL.BONE;
    ctx.font = '700 8px system-ui, sans-serif';
    fillTextCached(ctx,'锁', lockX + ZONES.draftLockSize / 2, lockY + ZONES.draftLockSize / 2 + 0.5);
  }
  const affordable = sim.player.coins >= d.rerollCost;
  const buttons: readonly [{ x: number; y: number; w: number; h: number }, string, boolean][] = [
    [ZONES.draftReroll, `刷新${d.rerollCost}币 R`, affordable],
    [ZONES.draftSkip, d.freePickUsed ? '离开 Esc' : '放弃+3币 Esc', true],
  ];
  for (const [zone, label, enabled] of buttons) {
    if (enabled) ctx.fillStyle = PAL.DUSK; else ctx.fillStyle = PAL.INK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    if (enabled) ctx.strokeStyle = PAL.BONE; else ctx.strokeStyle = PAL.DUSK;
    ctx.lineWidth = 1;
    ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
    if (enabled) ctx.fillStyle = PAL.BONE; else ctx.fillStyle = PAL.DUSK;
    ctx.font = '700 9px system-ui, sans-serif';
    fillTextCached(ctx,label, zone.x + zone.w / 2, zone.y + zone.h / 2 + 0.5);
  }
  if (d.elite && d.freePickUsed) {
    const zone = ZONES.draftBuy;
    const canBuy = sim.player.coins >= 6;
    if (canBuy) ctx.fillStyle = PAL.DUSK; else ctx.fillStyle = PAL.INK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
    if (canBuy) ctx.fillStyle = PAL.GOLD; else ctx.fillStyle = PAL.DUSK;
    ctx.font = '700 9px system-ui, sans-serif';
    fillTextCached(ctx,'点卡加购第2张 6币', zone.x + zone.w / 2, zone.y + zone.h / 2 + 0.5);
  }
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '700 9px system-ui, sans-serif';
  fillTextCached(ctx,'秘社补给 · 1/2/3选牌 · Shift+数字锁定', 304, 218);
  ctx.restore();
}


const CASINO_REEL_SPRITES = ['casino_reel_coin', 'casino_reel_rat', 'casino_reel_demon'] as const;

function casinoModal(ctx: CanvasRenderingContext2D, sim: SimulationState, timeMs: number): void {
  const c = sim.casino;
  if (!c.open && c.rollTicks === 0 && c.outcomeTicks === 0) return;
  const x = ZONES.casinoModal.x;
  const y = ZONES.casinoModal.y;
  const w = ZONES.casinoModal.w;
  const h = ZONES.casinoModal.h;
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = PAL.GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '800 13px system-ui, sans-serif';
  fillTextCached(ctx, '秘社赌坊 · 诅咒猫爪摇摇机', x + w / 2, y + 15);

  const machineSize = 88;
  const machineBottom = y + 106;
  const machineX = x + w / 2;
  const machineSprite = c.rollTicks > 0 ? 'casino_machine_pull' : 'casino_machine_idle';
  const drewMachine = drawSprite(ctx, machineSprite, machineX, machineBottom, { width: machineSize, height: machineSize });
  const reelAt = (i: number): number => {
    if (c.rollTicks > 0) {
      const stopAt = (3 - i) * 12;
      if (c.rollTicks > stopAt) return Math.floor(timeMs / 70 + i * 2) % 3;
    }
    return c.reels[i] % 3;
  };
  if (drewMachine) {
    const reelY = machineBottom - machineSize + machineSize * 35 / 64;
    const spacing = machineSize * 13.5 / 64;
    for (let i = 0; i < 3; i += 1) {
      const rx = machineX + (i - 1) * spacing;
      if (c.outcome === 1 && c.rollTicks === 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = PAL.GOLD;
        ctx.beginPath();
        ctx.arc(rx, reelY, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      drawSprite(ctx, CASINO_REEL_SPRITES[reelAt(i)], rx, reelY, { width: 18, height: 18 });
    }
  } else {
    for (let i = 0; i < 3; i += 1) {
      const rx = x + 60 + i * 90;
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(rx - 26, y + 28, 52, 44);
      ctx.strokeStyle = PAL.BONE;
      ctx.lineWidth = 1;
      ctx.strokeRect(rx - 25.5, y + 28.5, 51, 43);
      const fallbackSymbols = ['币', '鼠', '邪'] as const;
      if (c.outcome === 1 && c.rollTicks === 0) ctx.fillStyle = PAL.GOLD;
      else ctx.fillStyle = PAL.BONE;
      ctx.font = '800 24px system-ui, sans-serif';
      fillTextCached(ctx, c.rollTicks === 0 && c.outcome === 0 && c.outcomeTicks === 0 ? '？' : fallbackSymbols[reelAt(i)], rx, y + 51);
    }
  }

  if (c.rollTicks > 0) {
    ctx.fillStyle = PAL.BONE;
    ctx.font = '700 10px system-ui, sans-serif';
    fillTextCached(ctx, '滚轮停下中…按任意键加速', x + w / 2, y + 114);
  } else if (c.outcomeTicks > 0 && c.outcome !== 0) {
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '800 12px system-ui, sans-serif';
    const label = c.outcome === 1 ? '大吉 JACKPOT！' : c.outcome === 2 ? '发财金鼠潮！' : c.outcome === 3 ? '赏金贪婪精英！' : '秘社恶作剧！';
    fillTextCached(ctx, label, x + w / 2, y + 114);
  }
  const canBet = c.rollTicks === 0 && c.spinsUsed < 4;
  const betLabels = [`1 小赌${c.cost}币`, '2 梭哈1心', '5 收手'];
  for (let i = 0; i < 3; i += 1) {
    const zone = ZONES.casinoButtons[i];
    let enabled = true;
    if (i === 0) enabled = canBet && sim.player.coins >= c.cost;
    else if (i === 1) enabled = canBet && sim.player.hp > 2;
    if (enabled) ctx.fillStyle = PAL.DUSK; else ctx.fillStyle = PAL.INK;
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h);
    if (enabled) ctx.strokeStyle = PAL.GOLD; else ctx.strokeStyle = PAL.DUSK;
    ctx.lineWidth = 1;
    ctx.strokeRect(zone.x + 0.5, zone.y + 0.5, zone.w - 1, zone.h - 1);
    if (enabled) ctx.fillStyle = PAL.BONE; else ctx.fillStyle = PAL.DUSK;
    ctx.font = '700 9px system-ui, sans-serif';
    fillTextCached(ctx, betLabels[i], zone.x + zone.w / 2, zone.y + zone.h / 2 + 0.5);
  }
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '700 9px system-ui, sans-serif';
  fillTextCached(ctx, `猫币 ${sim.player.coins} · 本层剩余 ${4 - c.spinsUsed} 次 · 梭哈大吉翻倍`, x + w / 2, y + 152);
  ctx.fillStyle = PAL.BONE;
  ctx.font = '600 8px system-ui, sans-serif';
  const helpLines = ['大吉=升星+猫币雨 · 金鼠=8秒猎杀', '赏金=精英金卡 · 恶作剧=猫草雾'];
  for (let i = 0; i < helpLines.length; i += 1) {
    fillTextCached(ctx, helpLines[i], x + w / 2, y + 162 + i * 10);
  }
}

function awakenBanner(ctx: CanvasRenderingContext2D, sim: SimulationState): void {
  if (sim.awakenTicks <= 0 || sim.awakenCharm === null) return;
  const pulse = sim.awakenTicks % 6 < 3;
  ctx.save();
  ctx.globalAlpha = Math.min(1, sim.awakenTicks / 12) * 0.32;
  if (pulse) ctx.fillStyle = PAL.GOLD; else ctx.fillStyle = PAL.CRIMSON;
  ctx.fillRect(ARENA_X, 0, 384, FRAME_H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(154, 12, 300, 24);
  ctx.strokeStyle = PAL.CRIMSON;
  ctx.lineWidth = 2;
  ctx.strokeRect(155, 13, 298, 22);
  if (pulse) ctx.fillStyle = PAL.GOLD; else ctx.fillStyle = PAL.CRIMSON;
  ctx.font = '900 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fillTextCached(ctx,`★★★ 邪神觉醒：${CHARM_DEFS[sim.awakenCharm].name}`, 304, 25);
  ctx.restore();
}

export function drawFrameUi(ctx: CanvasRenderingContext2D, sim: SimulationState, view: FrameUiState, timeMs: number): void {
  sidebarBase(ctx);
  portrait(ctx, view.portraitMood, timeMs);
  if (sim.player.slotTiers.some((tier) => tier === 3)) drawAwakenAura(ctx, 56, 42, 30, timeMs);
  const hearts = Math.ceil(sim.player.maxHp / HP_PER_HEART);
  for (let i = 0; i < hearts; i += 1) {
    const hpInHeart = sim.player.hp - i * HP_PER_HEART;
    heart(ctx, 22 + i * 24, 88, hpInHeart >= 2 ? 'full' : hpInHeart === 1 ? 'half' : 'empty');
  }
  for (let i = 0; i < Math.ceil(sim.player.shield / HP_PER_HEART); i += 1) {
    const value = sim.player.shield - i * HP_PER_HEART;
    heart(ctx, 22 + (hearts + i) * 24, 88, value >= HP_PER_HEART ? 'gold' : 'goldHalf');
  }
  if (!drawPickupIcon(ctx, 'coin', 43, 160, 15)) {
    ctx.fillStyle = PAL.GOLD;
    ctx.beginPath();
    ctx.arc(43, 160, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PAL.INK;
    ctx.stroke();
  }
  ctx.fillStyle = PAL.BONE;
  ctx.font = '800 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(String(sim.player.coins), 51, 163);
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(ZONES.interact.x, ZONES.interact.y, ZONES.interact.w, ZONES.interact.h);
  ctx.strokeStyle = PAL.GOLD;
  ctx.strokeRect(ZONES.interact.x + 0.5, ZONES.interact.y + 0.5, ZONES.interact.w - 1, ZONES.interact.h - 1);
  ctx.fillStyle = PAL.BONE;
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fillTextCached(ctx,'互动 F', ZONES.interact.x + ZONES.interact.w / 2, ZONES.interact.y + ZONES.interact.h / 2 + 1);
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
  fillTextCached(ctx,view.statsText, SIDEBAR_W / 2, 282);
  ctx.fillStyle = PAL.GOLD;
  ctx.font = '800 9px system-ui, sans-serif';
  fillTextCached(ctx,`F${sim.floor}`, 100, 14);
  if (sim.loopCount > 0) {
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '900 10px system-ui, sans-serif';
    fillTextCached(ctx,`LOOP ${sim.loopCount + 1}`, 92, 29);
  }
  if (view.achievementText !== undefined && view.achievementText.length > 0) {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(174, 20, 260, 22);
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(174.5, 20.5, 259, 21);
    ctx.fillStyle = PAL.GOLD;
    ctx.font = '800 11px system-ui, sans-serif';
    fillTextCached(ctx,view.achievementText, 304, 35);
  }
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
    fillTextCached(ctx,`${sim.floor === 2 ? '咔嚓圣手' : '戴森之眼'} ${sim.boss.phase === 1 ? '一阶段' : '二阶段'}`, 304, 11);
  }
  if (sim.draft.open && view.mode === 'game') draftModal(ctx, sim, timeMs);
  awakenBanner(ctx, sim);
  casinoModal(ctx, sim, timeMs);
  if (view.mode !== 'game') title(ctx, view, timeMs, sim);
}

export function drawArenaFrameDecor(ctx: CanvasRenderingContext2D): void {
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(ARENA_X + 1, 1, 382, ARENA_H - 2);
}
