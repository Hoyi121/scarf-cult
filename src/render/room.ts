import { PAL } from '../data/palette';
import type { EnemyPool, TurretState } from '../sim/enemies/types';
import type { SigilState } from '../sim/sigils';
import { ARENA_H, ARENA_W, TILE } from '../data/tuning';
import type { Dir } from '../sim/dungeon/types';
import { isSolidTileCode, type TileGrid } from '../sim/collision/tiles';

export function drawRoom(ctx: CanvasRenderingContext2D, grid: TileGrid, doorsOpen = true, timeMs = 0, doors?: Readonly<Record<Dir, number | null>>, roomType = 'combat', floor = 1): void {
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(0, 0, ARENA_W, ARENA_H);
  if (floor === 2) {
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = PAL.GOLD;
    for (let ty = 1; ty < 17; ty += 1) {
      for (let tx = 1; tx < 23; tx += 1) {
        if ((tx + ty) % 2 === 0) ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      }
    }
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = PAL.GOLD;
    ctx.strokeRect(18.5, 18.5, ARENA_W - 37, ARENA_H - 37);
    ctx.globalAlpha = 1;
  }

  ctx.globalAlpha = 0.13;
  ctx.strokeStyle = PAL.INK;
  ctx.lineWidth = 1;
  for (let x = TILE; x < ARENA_W; x += TILE) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, TILE);
    ctx.lineTo(x + 0.5, ARENA_H - TILE);
    ctx.stroke();
  }
  for (let y = TILE; y < ARENA_H; y += TILE) {
    ctx.beginPath();
    ctx.moveTo(TILE, y + 0.5);
    ctx.lineTo(ARENA_W - TILE, y + 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.globalAlpha = 0.2;
  ctx.strokeStyle = PAL.INK;
  ctx.beginPath();
  ctx.arc(ARENA_W / 2, ARENA_H / 2, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(ARENA_W / 2, ARENA_H / 2 + 8, 12, 0, Math.PI * 2);
  for (const dx of [-15, 0, 15]) {
    ctx.moveTo(ARENA_W / 2 + dx + 5, ARENA_H / 2 - 10);
    ctx.arc(ARENA_W / 2 + dx, ARENA_H / 2 - 10, 5, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  for (let ty = 0; ty < grid.height; ty += 1) {
    for (let tx = 0; tx < grid.width; tx += 1) {
      const code = grid.cells[ty * grid.width + tx];
      if (!isSolidTileCode(code)) continue;
      const x = tx * TILE;
      const y = ty * TILE;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(x, y, TILE, TILE);
      ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(x + 1, y + 1, TILE - 2, 5);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = PAL.BONE;
      ctx.beginPath();
      ctx.moveTo(x, y + 8.5);
      ctx.lineTo(x + TILE, y + 8.5);
      ctx.moveTo(x + ((tx + ty) % 2 === 0 ? 5 : 11) + 0.5, y + 1);
      ctx.lineTo(x + ((tx + ty) % 2 === 0 ? 5 : 11) + 0.5, y + 8);
      ctx.stroke();
      ctx.globalAlpha = 1;
      if ((tx * 17 + ty * 31) % 13 === 0) {
        ctx.strokeStyle = PAL.DUSK;
        ctx.beginPath();
        ctx.moveTo(x + 4, y + 10);
        ctx.lineTo(x + 8, y + 13);
        ctx.lineTo(x + 11, y + 11);
        ctx.stroke();
      }
    }
  }

  for (let ty = 0; ty < grid.height; ty += 1) {
    for (let tx = 0; tx < grid.width; tx += 1) {
      const code = grid.cells[ty * grid.width + tx];
      const x = tx * TILE;
      const y = ty * TILE;
      if (code === 65) {
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(x - 4, y + 2, 24, 10);
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(x - 2, y, 20, 8);
        ctx.fillStyle = PAL.GOLD;
        ctx.fillRect(x + 5, y - 5, 6, 5);
      } else if (code === 67) {
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(x - 3, y - 1, 22, 18);
        ctx.fillStyle = PAL.GOLD;
        ctx.fillRect(x - 1, y + 1, 18, 14);
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(x + 6, y + 1, 4, 14);
      }
    }
  }

  for (const [x, y] of [[0, 0], [ARENA_W - TILE, 0], [0, ARENA_H - TILE], [ARENA_W - TILE, ARENA_H - TILE]] as const) {
    ctx.fillStyle = PAL.INK;
    ctx.fillRect(x - 1, y - 1, TILE + 2, TILE + 2);
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = PAL.GOLD;
    ctx.fillRect(x + 5, y + 5, TILE - 10, 2);
  }

  if (roomType === 'start') {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = PAL.BONE;
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('左侧移动 · 右侧射击', ARENA_W / 2, ARENA_H / 2 + 32);
    ctx.fillText('Q罐头 Shift+Q投掷 · E猫草 F互动', ARENA_W / 2, ARENA_H / 2 + 45);
    ctx.globalAlpha = 1;
  }

  const doorRects: [Dir, number, number, number, number][] = [['N', 11 * TILE, 0, 32, 8], ['S', 11 * TILE, ARENA_H - 8, 32, 8], ['W', 0, 8 * TILE, 8, 32], ['E', ARENA_W - 8, 8 * TILE, 8, 32]];
  for (const [dir, x, y, w, h] of doorRects) {
    if (doors !== undefined && doors[dir] === null) continue;
    if (doorsOpen) {
      ctx.globalAlpha = 0.35 + Math.sin(timeMs / 260) * 0.1;
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = PAL.CRIMSON;
      for (let i = 0; i < 4; i += 1) {
        if (w > h) ctx.fillRect(x + i * 8 + 2, y, 3, h);
        else ctx.fillRect(x, y + i * 8 + 2, w, 3);
      }
    }
  }
}

export function drawEnemies(ctx: CanvasRenderingContext2D, enemies: EnemyPool, timeMs: number): void {
  let index = enemies.liveHead;
  while (index >= 0) {
    const e = enemies.items[index];
    ctx.save();
    ctx.translate(Math.round(e.x), Math.round(e.y));
    if (e.spawnTicks > 0) ctx.globalAlpha = e.spawnTicks % 4 < 2 ? 0.35 : 0.8;
    const flash = e.flashTicks > 0;
    if (e.kind === 'candle') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 7, 7, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(-3, -3, 6, 10);
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-3, 5, 6, 2);
      const flicker = Math.sin(timeMs / 90 + e.poolIndex) > 0 ? 1 : 0;
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-1, -8 - flicker, 2, 5);
      ctx.fillRect(-2, -5 - flicker, 4, 2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-2, -9 - flicker, 4, 7);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(-1, -5 - flicker, 2, 3);
      ctx.restore();
    } else if (e.kind === 'eye_turret') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 8, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-8, -8, 16, 16);
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-7, -7, 14, 14);
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-7, -7, 3, 2);
      ctx.fillRect(4, -7, 3, 2);
      ctx.fillRect(-7, 5, 3, 2);
      ctx.fillRect(4, 5, 3, 2);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.BONE;
      ctx.fillRect(-1, -1, 2, 2);
    } else if (e.kind === 'grand_vacuum') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(0, 24, 31, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-24, -24, 48, 48);
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-19, -19, 38, 38);
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-16, -16, 32, 32);
      ctx.strokeStyle = PAL.GOLD;
      ctx.lineWidth = 2;
      ctx.strokeRect(-24, -24, 48, 48);
      ctx.strokeStyle = PAL.INK;
      ctx.beginPath();
      ctx.moveTo(-22, 8);
      ctx.bezierCurveTo(-38, 12 + Math.sin(timeMs / 180) * 4, -34, 28, -18, 24);
      ctx.moveTo(22, 8);
      ctx.bezierCurveTo(38, 12 - Math.sin(timeMs / 180) * 4, 34, 28, 18, 24);
      ctx.stroke();
      ctx.fillStyle = PAL.CRIMSON;
      ctx.beginPath();
      ctx.arc(0, -2, e.aiState === 1 ? 10 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PAL.BONE;
      ctx.fillRect(-2, -4, 4, 4);
      if (e.hp <= e.maxHp / 2) {
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(-8, 12, 16, 8);
      }
    } else if (e.kind === 'grand_clipper') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.ellipse(0, 25, 31, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.beginPath();
      ctx.moveTo(-23, 25);
      ctx.lineTo(-15, -18);
      ctx.lineTo(0, -29);
      ctx.lineTo(15, -18);
      ctx.lineTo(23, 25);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = PAL.GOLD;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-11, -20, 22, 18);
      ctx.fillStyle = PAL.BONE;
      ctx.fillRect(-7, -15, 14, 9);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(-5, -12, 3, 3);
      ctx.fillRect(2, -12, 3, 3);
      const open = Math.sin(timeMs / 130) * 0.35;
      ctx.strokeStyle = PAL.GOLD;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-4, 4);
      ctx.lineTo(-30, 28 + open * 20);
      ctx.moveTo(4, 4);
      ctx.lineTo(30, 28 - open * 20);
      ctx.stroke();
      ctx.strokeStyle = PAL.BONE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, 4);
      ctx.lineTo(-31, 29 + open * 20);
      ctx.moveTo(4, 4);
      ctx.lineTo(31, 29 - open * 20);
      ctx.stroke();
      if (e.hp <= e.maxHp / 2) {
        const orbit = timeMs / 210;
        for (let blade = 0; blade < 2; blade += 1) {
          const a = orbit + blade * Math.PI;
          const ox = Math.cos(a) * 37;
          const oy = Math.sin(a) * 25;
          ctx.strokeStyle = PAL.GOLD;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(ox - 6, oy - 6);
          ctx.lineTo(ox + 6, oy + 6);
          ctx.moveTo(ox + 6, oy - 6);
          ctx.lineTo(ox - 6, oy + 6);
          ctx.stroke();
        }
      }
    } else if (e.kind === 'cult_rat' || e.kind === 'eye_acolyte'
 || e.kind === 'yarn_bomber' || e.kind === 'cone_knight' || e.kind === 'bell_preacher') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 7, e.radius + 2, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (e.aiState === 1) {
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = PAL.CRIMSON;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5 + Math.sin(timeMs / 55) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (flash) ctx.fillStyle = PAL.BONE;
      else if (e.kind === 'cult_rat') ctx.fillStyle = PAL.DUSK;
      else if (e.kind === 'eye_acolyte') ctx.fillStyle = PAL.CRIMSON;
      else if (e.kind === 'yarn_bomber') ctx.fillStyle = PAL.GOLD;
      else if (e.kind === 'cone_knight') ctx.fillStyle = PAL.INK;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-e.radius, -e.radius, e.radius * 2, e.radius * 2);
      ctx.strokeStyle = PAL.BONE;
      ctx.strokeRect(-e.radius + 0.5, -e.radius + 0.5, e.radius * 2 - 1, e.radius * 2 - 1);
      if (e.kind === 'cult_rat') {
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(-5, -10, 3, 5);
        ctx.fillRect(2, -10, 3, 5);
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(2, -2, 2, 2);
      } else if (e.kind === 'eye_acolyte') {
        ctx.fillStyle = PAL.BONE;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(-1, -1, 2, 2);
      } else if (e.kind === 'yarn_bomber') {
        ctx.strokeStyle = PAL.INK;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.stroke();
      } else if (e.kind === 'cone_knight') {
        ctx.fillStyle = PAL.GOLD;
        ctx.beginPath();
        ctx.moveTo(e.aimX * 12, e.aimY * 12);
        ctx.lineTo(-e.aimY * 7, e.aimX * 7);
        ctx.lineTo(e.aimY * 7, -e.aimX * 7);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = PAL.GOLD;
        ctx.fillRect(-2, -10, 4, 5);
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(-1, -1, 2, 2);
      }
    } else if (e.kind === 'pot' || e.kind === 'yarn_basket') {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 6, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (flash) ctx.fillStyle = PAL.BONE;
      else if (e.kind === 'pot') ctx.fillStyle = PAL.GOLD;
      else ctx.fillStyle = PAL.DUSK;
      if (e.kind === 'pot') {
        ctx.fillRect(-6, -6, 12, 12);
        ctx.fillStyle = PAL.INK;
        ctx.fillRect(-4, -8, 8, 3);
        ctx.fillStyle = PAL.CRIMSON;
        ctx.fillRect(-2, -2, 4, 3);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = PAL.BONE;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = PAL.INK;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.ellipse(0, 6, 9, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(-7, -5, 14, 10);
      ctx.fillRect(2, -9, 7, 7);
      if (flash) ctx.fillStyle = PAL.BONE;
      else ctx.fillStyle = PAL.DUSK;
      ctx.fillRect(-6, -4, 12, 8);
      ctx.fillRect(3, -8, 5, 5);
      ctx.fillStyle = PAL.INK;
      ctx.fillRect(3, -10, 2, 3);
      ctx.fillRect(7, -10, 2, 3);
      ctx.fillStyle = PAL.CRIMSON;
      ctx.fillRect(6, -6, 2, 2);
      ctx.fillRect(-10, -1, 4, 2);
    }
    if (e.eliteAffix !== 0) {
      ctx.globalAlpha = 0.75;
      if (e.eliteAffix === 1) ctx.strokeStyle = PAL.CRIMSON;
      else if (e.eliteAffix === 2) ctx.strokeStyle = PAL.GOLD;
      else ctx.strokeStyle = PAL.BONE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 4 + Math.sin(timeMs / 130) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (e.burnTicks > 0) {
      ctx.fillStyle = PAL.GOLD;
      ctx.fillRect(-3, -10, 2, 4);
      ctx.fillRect(2, -9, 2, 3);
    }
    if (e.slowTicks > 0) {
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = PAL.BONE;
      ctx.beginPath();
      ctx.ellipse(0, 6, 8, 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    index = e.nextLive;
  }
}

export function drawTurrets(ctx: CanvasRenderingContext2D, turrets: readonly TurretState[], timeMs: number): void {
  for (const turret of turrets) {
    ctx.save();
    ctx.translate(turret.x, turret.y);
    ctx.globalAlpha = 0.88;
    ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(-5, -8, 10, 14);
    ctx.fillStyle = PAL.CRIMSON;
    ctx.fillRect(-3, -10, 6, 4);
    ctx.strokeStyle = PAL.GOLD;
    ctx.beginPath();
    ctx.moveTo(-7, 5);
    ctx.lineTo(7, 5);
    ctx.moveTo(0, -8);
    ctx.lineTo(Math.sin(timeMs / 180) * 7, -14);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function drawSigils(ctx: CanvasRenderingContext2D, sigils: readonly SigilState[], timeMs: number): void {
  for (const sigil of sigils) {
    const pulse = Math.sin(timeMs / 130) > 0 ? 1 : 0;
    ctx.save();
    ctx.translate(sigil.x, sigil.y);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = PAL.CRIMSON;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius * 0.42 + pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PAL.CRIMSON;
    ctx.beginPath();
    ctx.arc(0, 2, 4, 0, Math.PI * 2);
    ctx.fill();
    for (const dx of [-5, 0, 5]) {
      ctx.beginPath();
      ctx.arc(dx, -3 - Math.abs(dx) * 0.2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 0.25;
    ctx.strokeStyle = PAL.GOLD;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawPickups(ctx: CanvasRenderingContext2D, pickups: readonly { x: number; y: number; kind: string }[], lures: readonly { x: number; y: number; ticksLeft: number }[], timeMs: number): void {
  for (const lure of lures) {
    ctx.globalAlpha = 0.5 + Math.sin(timeMs / 100) * 0.2;
    ctx.strokeStyle = PAL.GOLD;
    ctx.beginPath();
    ctx.arc(lure.x, lure.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(lure.x - 3, lure.y - 2, 6, 4);
  }
  for (const pickup of pickups) {
    const bob = Math.sin(timeMs / 180 + pickup.x) * 1.5;
    if (pickup.kind === 'heart') ctx.fillStyle = PAL.CRIMSON;
    else if (pickup.kind === 'can') ctx.fillStyle = PAL.BONE;
    else if (pickup.kind === 'coin') {
      ctx.fillStyle = PAL.GOLD;
      ctx.beginPath();
      ctx.arc(pickup.x, pickup.y + bob, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PAL.INK;
      ctx.stroke();
      continue;
    } else ctx.fillStyle = PAL.GOLD;
    ctx.fillRect(pickup.x - 4, pickup.y - 4 + bob, 8, 8);
    ctx.strokeStyle = PAL.INK;
    ctx.strokeRect(pickup.x - 4.5, pickup.y - 4.5 + bob, 9, 9);
  }
}

export function drawCasinoMachine(ctx: CanvasRenderingContext2D, x: number, y: number, timeMs: number): void {
  ctx.fillStyle = PAL.INK;
  ctx.fillRect(x - 17, y - 14, 34, 30);
  ctx.strokeStyle = PAL.GOLD;
  ctx.lineWidth = 2;
  ctx.strokeRect(x - 16.5, y - 13.5, 33, 29);
  ctx.fillStyle = PAL.DUSK;
  ctx.fillRect(x - 12, y - 9, 24, 12);
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = PAL.BONE;
    ctx.fillRect(x - 10 + i * 8, y - 7, 6, 8);
  }
  ctx.fillStyle = PAL.CRIMSON;
  ctx.fillRect(x - 12, y + 5, 24, 3);
  const leverWave = Math.sin(timeMs / 260) * 2;
  ctx.strokeStyle = PAL.BONE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 17, y - 4);
  ctx.lineTo(x + 22, y - 12 + leverWave);
  ctx.stroke();
  ctx.fillStyle = PAL.CRIMSON;
  ctx.beginPath();
  ctx.arc(x + 22, y - 13 + leverWave, 3, 0, Math.PI * 2);
  ctx.fill();
  if (Math.floor(timeMs / 480) % 2 === 0) {
    ctx.fillStyle = PAL.GOLD;
    ctx.fillRect(x - 2, y - 20, 4, 4);
  }
}
