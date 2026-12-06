import {
  FRENZY_ACCEL_MUL,
  FRENZY_DECEL_MUL,
  FRENZY_FIRE_INTERVAL_MUL,
  PLAYER_ACCEL,
  PLAYER_DECEL,
  PLAYER_MAX_SPEED,
  FIRE_INTERVAL,
} from '../../data/tuning';
import type { BaseStats, PlayerState, StatusInstance } from './types';

export function createBaseStats(): BaseStats {
  return {
    maxSpeed: PLAYER_MAX_SPEED,
    accel: PLAYER_ACCEL,
    decel: PLAYER_DECEL,
    fireInterval: FIRE_INTERVAL,
  };
}

export const deriveStats = (base: Readonly<BaseStats>, statuses: readonly StatusInstance[]): BaseStats => {
  let frenzy = false;
  for (let i = 0; i < statuses.length; i += 1) {
    if (statuses[i].id === 'frenzy' && statuses[i].ticksLeft > 0) frenzy = true;
  }
  if (!frenzy) return base as BaseStats;
  return {
    maxSpeed: base.maxSpeed * 1.35,
    accel: base.accel * FRENZY_ACCEL_MUL,
    decel: base.decel * FRENZY_DECEL_MUL,
    fireInterval: base.fireInterval * FRENZY_FIRE_INTERVAL_MUL,
  };
};

export function createPlayer(x: number, y: number, openSlots: number, maxHp: number): PlayerState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    hp: maxHp,
    maxHp,
    iframes: 0,
    aim: 0,
    fireCooldown: 0,
    fireBufferTicks: 0,
    fireBufferAim: 0,
    firePressTicks: 0,
    firePressAim: 0,
    shield: 0,
    coins: 0,
    openSlots,
    charms: [null, null, null, null, null, null],
    slotTiers: [1, 1, 1, 1, 1, 1],
    base: createBaseStats(),
    statuses: [],
    demonFaceTicks: 0,
    grazeChargeTicks: 0,
    grazeFlashTicks: 0,
    grazeCooldownDiscount: false,
    grazeDamageMult: 1.25,
  };
}
