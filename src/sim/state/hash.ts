import type { SimulationState } from '../index';
import type { BulletPool } from '../bullets/types';
import type { ScarfPipeline } from '../pipeline/types';
import { fnvOffset, hashBoolean, hashFloat64, hashInt32, hashString, hashUint32 } from '../rng/fnv1a';

function hashNullableString(h: number, value: string | null): number {
  if (value === null) return hashUint32(h, 0);
  h = hashUint32(h, 1);
  return hashString(h, value);
}

function hashPipeline(h: number, p: ScarfPipeline | null): number {
  if (p === null) return hashUint32(h, 0);
  h = hashUint32(h, 1);
  h = hashInt32(h, p.id);
  h = hashInt32(h, p.refCount);
  h = hashUint32(h, p.slots.length);
  for (let i = 0; i < p.slots.length; i += 1) h = hashNullableString(h, p.slots[i]);
  h = hashUint32(h, p.segments.length);
  for (let i = 0; i < p.segments.length; i += 1) {
    const segment = p.segments[i];
    h = hashInt32(h, segment.index);
    h = hashInt32(h, segment.startSlot);
    h = hashInt32(h, segment.triggerSlot);
    h = hashNullableString(h, segment.triggerId);
    h = hashUint32(h, segment.modifierIds.length);
    for (let j = 0; j < segment.modifierIds.length; j += 1) h = hashString(h, segment.modifierIds[j]);
    h = hashUint32(h, segment.modifierSlots.length);
    for (let j = 0; j < segment.modifierSlots.length; j += 1) h = hashInt32(h, segment.modifierSlots[j]);
  }
  return h;
}

function hashBulletPool(h: number, pool: BulletPool): number {
  h = hashInt32(h, pool.capacity);
  h = hashInt32(h, pool.freeHead);
  h = hashInt32(h, pool.liveCount);
  h = hashInt32(h, pool.droppedSpawns);
  h = hashInt32(h, pool.liveHead);
  h = hashInt32(h, pool.liveTail);
  h = hashUint32(h, pool.items.length);
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    h = hashInt32(h, b.poolIndex);
    h = hashBoolean(h, b.alive);
    h = hashInt32(h, b.serial);
    h = hashInt32(h, b.nextFree);
    h = hashInt32(h, b.id);
    h = hashString(h, b.owner);
    h = hashInt32(h, b.generation);
    h = hashInt32(h, b.pipelineId);
    h = hashInt32(h, b.segment);
    h = hashFloat64(h, b.x);
    h = hashFloat64(h, b.y);
    h = hashFloat64(h, b.vx);
    h = hashFloat64(h, b.vy);
    h = hashFloat64(h, b.z);
    h = hashFloat64(h, b.vz);
    h = hashFloat64(h, b.originX);
    h = hashFloat64(h, b.originY);
    h = hashFloat64(h, b.originAngle);
    h = hashFloat64(h, b.radius);
    h = hashFloat64(h, b.damage);
    h = hashFloat64(h, b.life);
    h = hashFloat64(h, b.maxLife);
    h = hashFloat64(h, b.elapsed);
    h = hashFloat64(h, b.pierce);
    h = hashFloat64(h, b.knockback);
    h = hashFloat64(h, b.wallNormalX);
    h = hashFloat64(h, b.wallNormalY);
    h = hashNullableString(h, b.ending);
    h = hashBoolean(h, b.grazed);
    h = hashInt32(h, b.lastHitId);
    h = hashInt32(h, b.ignoreId);
    h = hashInt32(h, b.ignoreUntil);
    for (let j = 0; j < b.hitIds.length; j += 1) h = hashInt32(h, b.hitIds[j]);
    h = hashInt32(h, b.hitCursor);
    for (let j = 0; j < 6; j += 1) h = hashFloat64(h, b.charmState[j]);
    if (b.charmState.length > 6 && (b.charmState[6] !== 0 || b.charmState[7] !== 0)) {
      h = hashString(h, 'charm-ext');
      h = hashFloat64(h, b.charmState[6]);
      h = hashFloat64(h, b.charmState[7]);
    }
    h = hashInt32(h, b.spawnedAt);
    h = hashInt32(h, b.prevLive);
    h = hashInt32(h, b.nextLive);
  }
  return h;
}

export function hashSim(sim: SimulationState): number {
  let h = fnvOffset();
  h = hashUint32(h, 1);
  h = hashInt32(h, sim.tick);
  h = hashInt32(h, sim.seed);
  h = hashInt32(h, sim.rng.dungeon.state);
  h = hashInt32(h, sim.rng.loot.state);
  h = hashInt32(h, sim.rng.ai.state);
  h = hashInt32(h, sim.rng.combat.state);
  h = hashInt32(h, sim.rng.fx.state);
  h = hashString(h, sim.phase);
  h = hashInt32(h, sim.hitstop);
  h = hashInt32(h, sim.hitstopCooldown);

  const p = sim.player;
  h = hashFloat64(h, p.x);
  h = hashFloat64(h, p.y);
  h = hashFloat64(h, p.vx);
  h = hashFloat64(h, p.vy);
  h = hashFloat64(h, p.hp);
  h = hashFloat64(h, p.maxHp);
  h = hashInt32(h, p.iframes);
  h = hashFloat64(h, p.aim);
  h = hashFloat64(h, p.fireCooldown);
  h = hashInt32(h, p.openSlots);
  for (let i = 0; i < p.charms.length; i += 1) h = hashNullableString(h, p.charms[i]);
  for (let i = 0; i < p.slotTiers.length; i += 1) {
    if (p.slotTiers[i] !== 1) {
      h = hashString(h, 'slot-tier');
      h = hashInt32(h, i);
      h = hashInt32(h, p.slotTiers[i]);
    }
  }
  h = hashFloat64(h, p.base.maxSpeed);
  h = hashFloat64(h, p.base.accel);
  h = hashFloat64(h, p.base.decel);
  h = hashFloat64(h, p.base.fireInterval);
  h = hashUint32(h, p.statuses.length);
  for (let i = 0; i < p.statuses.length; i += 1) {
    h = hashString(h, p.statuses[i].id);
    h = hashInt32(h, p.statuses[i].ticksLeft);
  }
  h = hashInt32(h, p.demonFaceTicks);
  h = hashInt32(h, p.grazeChargeTicks);
  h = hashInt32(h, p.grazeFlashTicks);
  h = hashBoolean(h, p.grazeCooldownDiscount);
  h = hashFloat64(h, p.grazeDamageMult);

  h = hashPipeline(h, sim.pipeline);
  h = hashUint32(h, sim.pipelines.length);
  for (let i = 0; i < sim.pipelines.length; i += 1) h = hashPipeline(h, sim.pipelines[i]);

  h = hashBulletPool(h, sim.bullets);
  h = hashBulletPool(h, sim.enemyBullets);

  h = hashInt32(h, sim.enemies.capacity);
  h = hashInt32(h, sim.enemies.liveCount);
  h = hashInt32(h, sim.enemies.freeHead);
  h = hashInt32(h, sim.enemies.liveHead);
  h = hashInt32(h, sim.enemies.liveTail);
  h = hashUint32(h, sim.enemies.items.length);
  for (let i = 0; i < sim.enemies.items.length; i += 1) {
    const e = sim.enemies.items[i];
    h = hashBoolean(h, e.alive);
    h = hashInt32(h, e.id);
    h = hashString(h, e.kind);
    h = hashFloat64(h, e.x);
    h = hashFloat64(h, e.y);
    h = hashFloat64(h, e.vx);
    h = hashFloat64(h, e.vy);
    h = hashFloat64(h, e.hp);
    h = hashFloat64(h, e.maxHp);
    h = hashFloat64(h, e.radius);
    h = hashBoolean(h, e.dying);
    h = hashInt32(h, e.spawnedAt);
    h = hashInt32(h, e.fireTimer);
    h = hashInt32(h, e.flashTicks);
    h = hashInt32(h, e.burnTicks);
    h = hashInt32(h, e.burnTickTimer);
    h = hashInt32(h, e.burnStacks);
    h = hashInt32(h, e.slowTicks);
    h = hashInt32(h, e.aiTicks);
    h = hashInt32(h, e.aiState);
    h = hashFloat64(h, e.aimX);
    h = hashFloat64(h, e.aimY);
    h = hashInt32(h, e.eliteAffix);
    h = hashInt32(h, e.nextFree);
    h = hashInt32(h, e.prevLive);
    h = hashInt32(h, e.nextLive);
  }

  h = hashInt32(h, sim.dungeon.seed);
  h = hashInt32(h, sim.dungeon.floor);
  h = hashInt32(h, sim.dungeon.startId);
  h = hashInt32(h, sim.dungeon.bossId);
  h = hashInt32(h, sim.dungeon.attempts);
  for (let i = 0; i < sim.dungeon.cell.length; i += 1) h = hashInt32(h, sim.dungeon.cell[i]);
  h = hashUint32(h, sim.dungeon.rooms.length);
  for (let i = 0; i < sim.dungeon.rooms.length; i += 1) {
    const room = sim.dungeon.rooms[i];
    h = hashInt32(h, room.id);
    h = hashString(h, room.type);
    h = hashString(h, room.templateId);
    h = hashBoolean(h, room.cleared);
    h = hashBoolean(h, room.rewardTaken);
  }

  h = hashInt32(h, sim.loopCount);
  h = hashInt32(h, sim.floor);
  h = hashInt32(h, sim.fallTransitionTicks);
  h = hashBoolean(h, sim.trapdoorOpen);
  h = hashBoolean(h, sim.trapdoorArmed);
  h = hashInt32(h, sim.roomId);
  h = hashInt32(h, sim.waveIndex);
  h = hashInt32(h, sim.waveDelay);
  h = hashBoolean(h, sim.doorsOpen);
  h = hashUint32(h, sim.lures.length);
  for (let i = 0; i < sim.lures.length; i += 1) {
    h = hashFloat64(h, sim.lures[i].x);
    h = hashFloat64(h, sim.lures[i].y);
    h = hashInt32(h, sim.lures[i].ticksLeft);
  }
  h = hashUint32(h, sim.pickups.length);
  for (let i = 0; i < sim.pickups.length; i += 1) {
    h = hashFloat64(h, sim.pickups[i].x);
    h = hashFloat64(h, sim.pickups[i].y);
    h = hashString(h, sim.pickups[i].kind);
    h = hashInt32(h, sim.pickups[i].charmIndex);
  }
  h = hashInt32(h, sim.items.can);
  h = hashInt32(h, sim.items.catnip);
  h = hashUint32(h, sim.sigils.length);
  for (let i = 0; i < sim.sigils.length; i += 1) {
    h = hashFloat64(h, sim.sigils[i].x);
    h = hashFloat64(h, sim.sigils[i].y);
    h = hashFloat64(h, sim.sigils[i].radius);
    h = hashInt32(h, sim.sigils[i].ticksLeft);
    h = hashInt32(h, sim.sigils[i].tickTimer);
    h = hashFloat64(h, sim.sigils[i].tickDamage);
  }
  if (sim.boss === null) h = hashUint32(h, 0);
  else {
    h = hashUint32(h, 1);
    h = hashString(h, sim.boss.kind);
    h = hashFloat64(h, sim.boss.hp);
    h = hashFloat64(h, sim.boss.maxHp);
    h = hashInt32(h, sim.boss.phase);
    h = hashInt32(h, sim.boss.invulnerableTicks);
    h = hashInt32(h, sim.boss.attackTicks);
    h = hashBoolean(h, sim.boss.transformed);
  }

  h = hashInt32(h, sim.counters.droppedSpawns);
  h = hashInt32(h, sim.counters.generationBlocked);
  h = hashInt32(h, sim.counters.maxLiveBullets);
  h = hashInt32(h, sim.counters.kills);
  h = hashInt32(h, sim.counters.grazes);
  h = hashInt32(h, sim.counters.leechKills);
  h = hashInt32(h, sim.counters.leechBossHits);
  h = hashUint32(h, sim.turrets.length);
  for (let i = 0; i < sim.turrets.length; i += 1) {
    h = hashFloat64(h, sim.turrets[i].x);
    h = hashFloat64(h, sim.turrets[i].y);
    h = hashInt32(h, sim.turrets[i].ticksLeft);
    h = hashInt32(h, sim.turrets[i].fireTimer);
    h = hashInt32(h, sim.turrets[i].shots);
  }

  h = hashInt32(h, sim.events.count);
  h = hashInt32(h, sim.events.dropped);
  for (let i = 0; i < sim.events.count; i += 1) {
    const ev = sim.events.items[i];
    h = hashInt32(h, ev.type);
    h = hashFloat64(h, ev.a);
    h = hashFloat64(h, ev.b);
    h = hashFloat64(h, ev.c);
    h = hashFloat64(h, ev.d);
  }

  h = hashInt32(h, sim.counters.droppedSpawns);
  h = hashInt32(h, sim.counters.generationBlocked);
  h = hashInt32(h, sim.counters.maxLiveBullets);
  h = hashInt32(h, sim.counters.kills);
  for (let i = 0; i < sim.scarf.x.length; i += 1) {
    h = hashFloat64(h, sim.scarf.x[i]);
    h = hashFloat64(h, sim.scarf.y[i]);
    h = hashFloat64(h, sim.scarf.px[i]);
    h = hashFloat64(h, sim.scarf.py[i]);
  }
  h = hashInt32(h, sim.nextEntityId);
  if (p.shield !== 0 || p.coins !== 0 || p.fireBufferTicks !== 0 || p.fireBufferAim !== 0) {
    h = hashString(h, 'v3-player-state');
    h = hashInt32(h, p.shield);
    h = hashInt32(h, p.coins);
    h = hashInt32(h, p.fireBufferTicks);
    h = hashFloat64(h, p.fireBufferAim);
  }
  for (let i = 0; i < sim.pickups.length; i += 1) {
    if (sim.pickups[i].magnetized) {
      h = hashString(h, 'magnetized-pickup');
      h = hashInt32(h, i);
    }
  }
  if (sim.casino.spinsUsed > 0 || sim.casino.open || sim.casino.rollTicks > 0 || sim.casino.ratTimer > 0 || sim.casino.bountyId >= 0) {
    h = hashString(h, 'casino-state');
    h = hashInt32(h, sim.casino.spinsUsed);
    h = hashInt32(h, sim.casino.cost);
    h = hashBoolean(h, sim.casino.open);
    h = hashInt32(h, sim.casino.rollTicks);
    h = hashInt32(h, sim.casino.outcome);
    h = hashInt32(h, sim.casino.outcomeTicks);
    h = hashInt32(h, sim.casino.ratTimer);
    h = hashInt32(h, sim.casino.ratKills);
    h = hashInt32(h, sim.casino.bountyId);
    h = hashUint32(h, sim.casino.ratIds.length);
    for (let i = 0; i < sim.casino.ratIds.length; i += 1) h = hashInt32(h, sim.casino.ratIds[i]);
    h = hashInt32(h, sim.rng.casino.state);
  }
  if (sim.draft.open || sim.draft.pendingTicks > 0 || sim.draft.lockedId !== null) {
    h = hashString(h, 'draft-state');
    h = hashInt32(h, sim.draft.pendingTicks);
    h = hashBoolean(h, sim.draft.open);
    h = hashBoolean(h, sim.draft.elite);
    h = hashInt32(h, sim.draft.openTick);
    for (let i = 0; i < 3; i += 1) {
      const card = sim.draft.cards[i];
      h = hashNullableString(h, card === null || card === undefined ? null : card.kind === 'charm' ? String(card.charm) : card.kind);
    }
    h = hashInt32(h, sim.draft.rerollCost);
    h = hashBoolean(h, sim.draft.freePickUsed);
    h = hashNullableString(h, sim.draft.lockedId);
    h = hashInt32(h, sim.draft.lockedIndex);
  }
  if (sim.awakenTicks > 0) {
    h = hashString(h, 'awaken');
    h = hashInt32(h, sim.awakenTicks);
    h = hashNullableString(h, sim.awakenCharm);
  }
  return h >>> 0;
}
