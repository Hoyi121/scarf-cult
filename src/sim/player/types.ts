import type { CharmId } from '../pipeline/types';

export type StatusId = 'frenzy' | 'hex' | 'nausea' | 'slip';
export interface StatusInstance {
  id: StatusId;
  ticksLeft: number;
}

export interface BaseStats {
  maxSpeed: number;
  accel: number;
  decel: number;
  fireInterval: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  iframes: number;
  aim: number;
  fireCooldown: number;
  fireBufferTicks: number;
  fireBufferAim: number;
  firePressTicks: number;
  firePressAim: number;
  shield: number;
  coins: number;
  openSlots: number;
  charms: (CharmId | null)[];
  slotTiers: (1 | 2 | 3)[];
  base: Readonly<BaseStats>;
  statuses: StatusInstance[];
  demonFaceTicks: number;
  grazeChargeTicks: number;
  grazeFlashTicks: number;
  grazeCooldownDiscount: boolean;
  grazeDamageMult: number;
}

export type DeriveStats = (base: Readonly<BaseStats>, statuses: readonly StatusInstance[]) => BaseStats;
