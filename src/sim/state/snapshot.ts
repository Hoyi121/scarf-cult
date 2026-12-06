import type { SimulationState } from '../index';
import type { BulletPool } from '../bullets/types';
import { hashSim } from './hash';

export interface SimSnapshot {
  readonly v: 1;
  readonly tick: number;
  readonly hash: number;
  readonly data: unknown;
}

function bulletPoolData(pool: BulletPool): unknown {
  const items: unknown[] = [];
  for (let i = 0; i < pool.items.length; i += 1) {
    const b = pool.items[i];
    items.push({
      poolIndex: b.poolIndex,
      alive: b.alive,
      serial: b.serial,
      nextFree: b.nextFree,
      id: b.id,
      owner: b.owner,
      generation: b.generation,
      pipelineId: b.pipelineId,
      segment: b.segment,
      x: b.x,
      y: b.y,
      vx: b.vx,
      vy: b.vy,
      z: b.z,
      vz: b.vz,
      originX: b.originX,
      originY: b.originY,
      originAngle: b.originAngle,
      radius: b.radius,
      damage: b.damage,
      life: b.life,
      maxLife: b.maxLife,
      elapsed: b.elapsed,
      pierce: b.pierce,
      knockback: b.knockback,
      wallNormalX: b.wallNormalX,
      wallNormalY: b.wallNormalY,
      ending: b.ending,
      grazed: b.grazed,
      lastHitId: b.lastHitId,
      ignoreId: b.ignoreId,
      ignoreUntil: b.ignoreUntil,
      hitIds: Array.from(b.hitIds),
      hitCursor: b.hitCursor,
      charmState: Array.from(b.charmState),
      spawnedAt: b.spawnedAt,
      prevLive: b.prevLive,
      nextLive: b.nextLive,
    });
  }
  return {
    capacity: pool.capacity,
    freeHead: pool.freeHead,
    liveCount: pool.liveCount,
    droppedSpawns: pool.droppedSpawns,
    liveHead: pool.liveHead,
    liveTail: pool.liveTail,
    items,
  };
}

export function snapshotSim(sim: SimulationState): SimSnapshot {
  const eventItems: unknown[] = [];
  for (let i = 0; i < sim.events.count; i += 1) {
    const ev = sim.events.items[i];
    eventItems.push({ type: ev.type, a: ev.a, b: ev.b, c: ev.c, d: ev.d });
  }

  const pipelines: unknown[] = [];
  for (let i = 0; i < sim.pipelines.length; i += 1) {
    const pipeline = sim.pipelines[i];
    if (pipeline === null) {
      pipelines.push(null);
    } else {
      const segments: unknown[] = [];
      for (let j = 0; j < pipeline.segments.length; j += 1) {
        const segment = pipeline.segments[j];
        segments.push({
          index: segment.index,
          startSlot: segment.startSlot,
          triggerSlot: segment.triggerSlot,
          triggerId: segment.triggerId,
          triggerTier: segment.triggerTier,
          modifierIds: Array.from(segment.modifierIds),
          modifierSlots: Array.from(segment.modifierSlots),
          modifierTiers: Array.from(segment.modifierTiers),
        });
      }
      pipelines.push({
        id: pipeline.id,
        slots: Array.from(pipeline.slots),
        segments,
        refCount: pipeline.refCount,
      });
    }
  }

  const rooms: unknown[] = [];
  for (let i = 0; i < sim.dungeon.rooms.length; i += 1) {
    const room = sim.dungeon.rooms[i];
    rooms.push({
      id: room.id,
      floor: room.floor,
      gx: room.gx,
      gy: room.gy,
      type: room.type,
      doors: room.doors,
      depth: room.depth,
      isDeadEnd: room.isDeadEnd,
      templateId: room.templateId,
      entrySpawn: room.entrySpawn,
      enemyMinDistFromEntry: room.enemyMinDistFromEntry,
      cleared: room.cleared,
      rewardTaken: room.rewardTaken,
    });
  }

  const data = {
    tick: sim.tick,
    seed: sim.seed,
    rng: {
      dungeon: sim.rng.dungeon.state,
      loot: sim.rng.loot.state,
      ai: sim.rng.ai.state,
      combat: sim.rng.combat.state,
      fx: sim.rng.fx.state,
      draft: sim.rng.draft.state,
      casino: sim.rng.casino.state,
    },
    phase: sim.phase,
    hitstop: sim.hitstop,
    hitstopCooldown: sim.hitstopCooldown,
    player: {
      x: sim.player.x,
      y: sim.player.y,
      vx: sim.player.vx,
      vy: sim.player.vy,
      hp: sim.player.hp,
      maxHp: sim.player.maxHp,
      iframes: sim.player.iframes,
      aim: sim.player.aim,
      fireCooldown: sim.player.fireCooldown,
      fireBufferTicks: sim.player.fireBufferTicks,
      fireBufferAim: sim.player.fireBufferAim,
      firePressTicks: sim.player.firePressTicks,
      firePressAim: sim.player.firePressAim,
      shield: sim.player.shield,
      coins: sim.player.coins,
      openSlots: sim.player.openSlots,
      charms: Array.from(sim.player.charms),
      slotTiers: Array.from(sim.player.slotTiers),
      base: {
        maxSpeed: sim.player.base.maxSpeed,
        accel: sim.player.base.accel,
        decel: sim.player.base.decel,
        fireInterval: sim.player.base.fireInterval,
      },
      statuses: sim.player.statuses.map((s) => ({ id: s.id, ticksLeft: s.ticksLeft })),
      demonFaceTicks: sim.player.demonFaceTicks,
      grazeChargeTicks: sim.player.grazeChargeTicks,
      grazeFlashTicks: sim.player.grazeFlashTicks,
      grazeCooldownDiscount: sim.player.grazeCooldownDiscount,
      grazeDamageMult: sim.player.grazeDamageMult,
    },
    pipeline: pipelines[sim.pipeline.id],
    pipelines,
    bullets: bulletPoolData(sim.bullets),
    enemyBullets: bulletPoolData(sim.enemyBullets),
    enemies: {
      capacity: sim.enemies.capacity,
      liveCount: sim.enemies.liveCount,
      freeHead: sim.enemies.freeHead,
      liveHead: sim.enemies.liveHead,
      liveTail: sim.enemies.liveTail,
      items: sim.enemies.items.map((e) => ({
        poolIndex: e.poolIndex,
        alive: e.alive,
        id: e.id,
        kind: e.kind,
        x: e.x,
        y: e.y,
        vx: e.vx,
        vy: e.vy,
        hp: e.hp,
        maxHp: e.maxHp,
        radius: e.radius,
        dying: e.dying,
        spawnedAt: e.spawnedAt,
        spawnTicks: e.spawnTicks,
        fireTimer: e.fireTimer,
        flashTicks: e.flashTicks,
        burnTicks: e.burnTicks,
        burnTickTimer: e.burnTickTimer,
        burnStacks: e.burnStacks,
        slowTicks: e.slowTicks,
        aiTicks: e.aiTicks,
        aiState: e.aiState,
        aimX: e.aimX,
        aimY: e.aimY,
        eliteAffix: e.eliteAffix,
        nextFree: e.nextFree,
        prevLive: e.prevLive,
        nextLive: e.nextLive,
      })),
    },
    dungeon: {
      seed: sim.dungeon.seed,
      floor: sim.dungeon.floor,
      gridW: sim.dungeon.gridW,
      gridH: sim.dungeon.gridH,
      rooms,
      cell: Array.from(sim.dungeon.cell),
      startId: sim.dungeon.startId,
      bossId: sim.dungeon.bossId,
      attempts: sim.dungeon.attempts,
    },
    loopCount: sim.loopCount,
    floor: sim.floor,
    fallTransitionTicks: sim.fallTransitionTicks,
    trapdoorOpen: sim.trapdoorOpen,
    trapdoorArmed: sim.trapdoorArmed,
    roomId: sim.roomId,
    waveIndex: sim.waveIndex,
    waveDelay: sim.waveDelay,
    doorsOpen: sim.doorsOpen,
    lures: sim.lures.map((l) => ({ x: l.x, y: l.y, ticksLeft: l.ticksLeft })),
    pickups: sim.pickups.map((p) => ({ x: p.x, y: p.y, kind: p.kind, charmIndex: p.charmIndex, magnetized: p.magnetized ?? false })),
    items: { can: sim.items.can, catnip: sim.items.catnip },
    turrets: sim.turrets.map((t) => ({ ...t })),
    sigils: sim.sigils.map((s) => ({ x: s.x, y: s.y, radius: s.radius, ticksLeft: s.ticksLeft, tickTimer: s.tickTimer, tickDamage: s.tickDamage, tier: s.tier, zapTimer: s.zapTimer, zapDamage: s.zapDamage, zapInterval: s.zapInterval, slowInside: s.slowInside })),
    boss: sim.boss,
    events: { count: sim.events.count, dropped: sim.events.dropped, items: eventItems },
    scarf: {
      x: Array.from(sim.scarf.x),
      y: Array.from(sim.scarf.y),
      px: Array.from(sim.scarf.px),
      py: Array.from(sim.scarf.py),
    },
    casino: {
      spinsUsed: sim.casino.spinsUsed,
      cost: sim.casino.cost,
      open: sim.casino.open,
      rollTicks: sim.casino.rollTicks,
      outcome: sim.casino.outcome,
      outcomeTicks: sim.casino.outcomeTicks,
      ratTimer: sim.casino.ratTimer,
      ratKills: sim.casino.ratKills,
      bountyId: sim.casino.bountyId,
      ratIds: [...sim.casino.ratIds],
    },
    draft: {
      pendingTicks: sim.draft.pendingTicks,
      open: sim.draft.open,
      elite: sim.draft.elite,
      openTick: sim.draft.openTick,
      cards: sim.draft.cards.map((c) => (c === null ? null : { kind: c.kind, charm: c.charm })),
      rerollCost: sim.draft.rerollCost,
      freePickUsed: sim.draft.freePickUsed,
      lockedId: sim.draft.lockedId,
      lockedIndex: sim.draft.lockedIndex,
    },
    currentRoomElite: sim.currentRoomElite,
    awakenTicks: sim.awakenTicks,
    awakenCharm: sim.awakenCharm,
    counters: {
      droppedSpawns: sim.counters.droppedSpawns,
      generationBlocked: sim.counters.generationBlocked,
      maxLiveBullets: sim.counters.maxLiveBullets,
      kills: sim.counters.kills,
      grazes: sim.counters.grazes,
    },
    nextEntityId: sim.nextEntityId,
  };

  return { v: 1, tick: sim.tick, hash: hashSim(sim), data };
}

export function snapshotJsonRoundTrip(snapshot: SimSnapshot): SimSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as SimSnapshot;
}
