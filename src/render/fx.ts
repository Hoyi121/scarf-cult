import { PAL } from '../data/palette';
import { EV_CASINO, EV_EXPIRE, EV_FIRE, EV_GRAZE, EV_HIT, EV_PLAYER_HIT, EV_WALL, type SimEventBuffer } from '../sim/core/events';
import { fillTextCached } from './text-cache';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
}

interface FloatText {
  active: boolean;
  x: number;
  y: number;
  life: number;
  maxLife: number;
  text: string;
  color: number;
}

export interface FxState {
  readonly particles: Particle[];
  readonly texts: FloatText[];
  enabled: boolean;
}

export function createFxState(capacity = 96): FxState {
  const particles: Particle[] = [];
  for (let i = 0; i < capacity; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, color: 0 });
  }
  const texts: FloatText[] = [];
  for (let i = 0; i < 32; i += 1) texts.push({ active: false, x: 0, y: 0, life: 0, maxLife: 1, text: '', color: 0 });
  return { particles, texts, enabled: true };
}

function nextSeed(seed: number): number {
  return (Math.imul(seed, 1664525) + 1013904223) >>> 0;
}

function spawnParticle(state: FxState, x: number, y: number, vx: number, vy: number, ticks: number, color: number): void {
  for (let i = 0; i < state.particles.length; i += 1) {
    const p = state.particles[i];
    if (p.active) continue;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = ticks;
    p.maxLife = ticks;
    p.color = color;
    return;
  }
}

function spawnText(state: FxState, x: number, y: number, text: string, color: number): void {
  for (let i = 0; i < state.texts.length; i += 1) {
    const t = state.texts[i];
    if (t.active) continue;
    t.active = true;
    t.x = x;
    t.y = y - 8;
    t.life = 42;
    t.maxLife = 42;
    t.text = text;
    t.color = color;
    return;
  }
}

export function consumeSimEvents(state: FxState, events: SimEventBuffer): void {
  if (!state.enabled) return;
  for (let i = 0; i < events.count; i += 1) {
    const ev = events.items[i];
    if (ev.type === EV_HIT || ev.type === EV_PLAYER_HIT) spawnText(state, ev.a, ev.b, `${Math.max(1, Math.round(ev.d))}`, ev.d >= 10 ? 1 : 0);
    else if (ev.type === EV_GRAZE) spawnText(state, ev.a, ev.b, '擦弹!', 1);
    else if (ev.type === EV_WALL && ev.d === 2) spawnText(state, ev.a, ev.b, '弹反!', 1);
    else if (ev.type === EV_CASINO) {
      const label = ev.c === 1 ? '大吉 JACKPOT!' : ev.c === 2 ? '发财金鼠潮!' : ev.c === 3 ? '赏金贪婪精英!' : '秘社恶作剧!';
      spawnText(state, ev.a, ev.b, label, 1);
    }
    if (ev.type !== EV_FIRE && ev.type !== EV_WALL && ev.type !== EV_EXPIRE) continue;
    let seed = (ev.d >>> 0) || 1;
    const count = ev.type === EV_FIRE ? 5 : 3;
    for (let j = 0; j < count; j += 1) {
      seed = nextSeed(seed);
      const angle = ev.c + ((seed % 2000) / 1000 - 1) * 0.9;
      seed = nextSeed(seed);
      const speed = 0.4 + (seed % 800) / 1000;
      const back = ev.type === EV_FIRE ? -0.45 : 0.35;
      spawnParticle(
        state,
        ev.a,
        ev.b,
        Math.cos(angle) * speed * back,
        Math.sin(angle) * speed * back,
        14 + (seed % 12),
        ev.type === EV_FIRE ? j % 2 : 2,
      );
    }
  }
}

export function updateAndDrawFx(ctx: CanvasRenderingContext2D, state: FxState, dtMs: number): void {
  if (!state.enabled) return;
  const dt = dtMs / 16.6667;
  for (let i = 0; i < state.particles.length; i += 1) {
    const p = state.particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    ctx.globalAlpha = Math.max(0, Math.min(0.75, p.life / p.maxLife));
    if (p.color === 0) ctx.fillStyle = PAL.BONE;
    else if (p.color === 1) ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.DUSK;
    ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
  }
  ctx.font = '900 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < state.texts.length; i += 1) {
    const t = state.texts[i];
    if (!t.active) continue;
    t.life -= dt;
    if (t.life <= 0) {
      t.active = false;
      continue;
    }
    const rise = (1 - t.life / t.maxLife) * 14;
    ctx.globalAlpha = Math.min(1, t.life / 12);
    if (t.color === 1) ctx.fillStyle = PAL.GOLD;
    else ctx.fillStyle = PAL.BONE;
    fillTextCached(ctx,t.text, t.x, t.y - rise);
  }
  ctx.globalAlpha = 1;
}

export function clearFx(state: FxState): void {
  for (let i = 0; i < state.particles.length; i += 1) state.particles[i].active = false;
  for (let i = 0; i < state.texts.length; i += 1) state.texts[i].active = false;
}
