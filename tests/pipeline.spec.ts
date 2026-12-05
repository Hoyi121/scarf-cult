import { describe, expect, it } from 'vitest';
import { ENEMY_BULLET_CAP, PLAYER_BULLET_CAP } from '../src/data/tuning';
import { releaseEnemy, spawnEnemy } from '../src/sim/enemies/pool';
import { createSim, inputFrame, SIM_DT, step, type InputFrame, type SimulationState } from '../src/sim/index';
import { mulberry32 } from '../src/sim/rng/mulberry32';
import type { BulletEntity } from '../src/sim/bullets/types';
import type { CharmId } from '../src/sim/pipeline/types';

const ALL_CHARMS: readonly CharmId[] = [
  'cracked_bell', 'ricochet_claw', 'hairball_sac', 'soul_collar',
  'twin_button', 'blood_fang', 'heavy_yarn', 'needle_pin',
  'return_spool', 'orbit_whisker', 'catnip_ember', 'pentagram_stamp',
  'mirror_yarn', 'gravity_knot', 'static_fur', 'mimic_stitch', 'bone_dice', 'yarn_leech',
];

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };

function mutableInput(): MutableInput {
  const input = inputFrame() as MutableInput;
  input.autoAim = false;
  input.aim = 0;
  return input;
}

function clearEnemies(sim: SimulationState): void {
  const indexes: number[] = [];
  let index = sim.enemies.liveHead;
  while (index >= 0) {
    indexes.push(index);
    index = sim.enemies.items[index].nextLive;
  }
  for (const poolIndex of indexes) releaseEnemy(sim.enemies, sim.enemies.items[poolIndex]);
}

function fireOnce(sim: SimulationState, input: MutableInput, aim = 0): void {
  input.fire = true;
  input.autoAim = false;
  input.aim = aim;
  step(sim, input, SIM_DT);
  input.fire = false;
}

function runTicks(sim: SimulationState, input: MutableInput, ticks: number): void {
  for (let i = 0; i < ticks; i += 1) step(sim, input, SIM_DT);
}

function liveBullets(sim: SimulationState, generation?: number): BulletEntity[] {
  const result: BulletEntity[] = [];
  let index = sim.bullets.liveHead;
  while (index >= 0) {
    const bullet = sim.bullets.items[index];
    if (generation === undefined || bullet.generation === generation) result.push(bullet);
    index = bullet.nextLive;
  }
  return result;
}

function finiteBulletState(sim: SimulationState): boolean {
  for (const pool of [sim.bullets, sim.enemyBullets]) {
    for (const b of pool.items) {
      if (!b.alive) continue;
      const values = [b.x, b.y, b.vx, b.vy, b.z, b.vz, b.damage, b.radius, b.life];
      for (const value of values) if (!Number.isFinite(value)) return false;
    }
  }
  return true;
}

function spawnTarget(sim: SimulationState, x: number, y: number): void {
  const enemy = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'gray_rat', x, y, hp: 10, radius: 8, tick: sim.tick });
  if (enemy === null) throw new Error('enemy pool full');
  sim.nextEntityId += 1;
}

function makeSim(slots: readonly CharmId[], seed = 1234, clear = true): { sim: SimulationState; input: MutableInput } {
  const padded: CharmId[] = [...slots];
  const sim = createSim({ mode: 'run', startCharms: padded }, seed);
  if (clear) clearEnemies(sim);
  const input = mutableInput();
  return { sim, input };
}

function waitForGeneration(sim: SimulationState, input: MutableInput, generation: number, maxTicks = 180): BulletEntity[] {
  for (let i = 0; i < maxTicks; i += 1) {
    step(sim, input, SIM_DT);
    const found = liveBullets(sim, generation);
    if (found.length > 0) return found;
  }
  return [];
}

describe('scarf trigger-partition pipeline', () => {
  it('fuzzes 260 random/boundary 2-6 slot arrangements for 5 seconds without explosion or non-finite state', () => {
    const rng = mulberry32(0xcafef00d);
    const arrangements: CharmId[][] = [
      ['cracked_bell', 'hairball_sac'],
      ['hairball_sac', 'cracked_bell'],
      ['twin_button', 'blood_fang', 'heavy_yarn', 'needle_pin'],
      ['return_spool', 'orbit_whisker', 'catnip_ember', 'pentagram_stamp'],
      ['mimic_stitch', 'gravity_knot', 'static_fur'],
      ['mirror_yarn', 'bone_dice', 'cracked_bell', 'pentagram_stamp'],
      ['mimic_stitch', 'gravity_knot', 'static_fur', 'mirror_yarn', 'bone_dice', 'yarn_leech'],
    ];
    while (arrangements.length < 260) {
      const count = 2 + Math.floor(rng.next() * 5);
      const slots: CharmId[] = [];
      for (let i = 0; i < count; i += 1) slots.push(ALL_CHARMS[Math.floor(rng.next() * ALL_CHARMS.length)]);
      arrangements.push(slots);
    }

    for (let caseIndex = 0; caseIndex < arrangements.length; caseIndex += 1) {
      const { sim, input } = makeSim(arrangements[caseIndex], 9000 + caseIndex);
      input.fire = true;
      for (let tick = 0; tick < 300; tick += 1) {
        input.aim = [0, 256, 512, 768][Math.floor(tick / 90) % 4];
        step(sim, input, SIM_DT);
        expect(finiteBulletState(sim), `case ${caseIndex} ${arrangements[caseIndex].join(',')} tick ${tick}`).toBe(true);
        expect(sim.bullets.liveCount).toBeLessThanOrEqual(PLAYER_BULLET_CAP);
        expect(sim.enemyBullets.liveCount).toBeLessThanOrEqual(ENEMY_BULLET_CAP);
        expect(sim.sigils.length).toBeLessThanOrEqual(12);
        expect(sim.turrets.length).toBeLessThanOrEqual(6);
        for (const b of liveBullets(sim)) expect(b.generation).toBeLessThanOrEqual(2);
      }
    }
  }, 120_000);

  it('preserves onFire arithmetic order: [blood_fang,twin_button] 28.6 vs reverse 37.0 total damage', () => {
    function totalDamage(slots: readonly CharmId[]): number {
      const { sim, input } = makeSim(slots);
      fireOnce(sim, input);
      return liveBullets(sim, 0).reduce((sum, b) => sum + b.damage, 0);
    }
    expect(totalDamage(['blood_fang', 'twin_button'])).toBeCloseTo(28.6, 8);
    expect(totalDamage(['twin_button', 'blood_fang'])).toBeCloseTo(37.0, 8);
  });

  it('partitions orbit_whisker across cracked_bell: linear/static-child orbit vs player-orbit/no-child-orbit', () => {
    const forward = makeSim(['cracked_bell', 'orbit_whisker'], 42, true);
    const reverse = makeSim(['orbit_whisker', 'cracked_bell'], 42, true);
    fireOnce(forward.sim, forward.input);
    fireOnce(reverse.sim, reverse.input);
    runTicks(forward.sim, forward.input, 17);
    runTicks(reverse.sim, reverse.input, 17);

    const forwardMother = liveBullets(forward.sim, 0)[0];
    const reverseMother = liveBullets(reverse.sim, 0)[0];
    expect(forwardMother).toBeDefined();
    expect(reverseMother).toBeDefined();
    const forwardDist = Math.hypot(forwardMother.x - forward.sim.player.x, forwardMother.y - forward.sim.player.y);
    const reverseDist = Math.hypot(reverseMother.x - reverse.sim.player.x, reverseMother.y - reverse.sim.player.y);
    expect(forwardDist).toBeGreaterThan(70);
    expect(reverseDist).toBeCloseTo(56, 0);

    spawnTarget(forward.sim, 332, 144);
    const reverseForChild = makeSim(['orbit_whisker', 'cracked_bell'], 42, true);
    spawnTarget(reverseForChild.sim, 248, 144);
    fireOnce(reverseForChild.sim, reverseForChild.input);
    const forwardChild = waitForGeneration(forward.sim, forward.input, 1)[0];
    const reverseChild = waitForGeneration(reverseForChild.sim, reverseForChild.input, 1)[0];
    expect(forwardChild).toBeDefined();
    expect(reverseChild).toBeDefined();
    expect(forwardChild.charmState[0]).toBe(1);
    expect(reverseChild.charmState[0]).toBe(0);
    expect(forwardChild.charmState[2]).not.toBe(forward.sim.player.x);
  });

  it('swaps Gen0/Gen1 radius across cracked_bell and heavy_yarn partition order', () => {
    function radii(slots: readonly CharmId[]): { parent: number; child: number } {
      const { sim, input } = makeSim(slots, 77, true);
      spawnTarget(sim, 304, 152);
      fireOnce(sim, input);
      const parent = liveBullets(sim, 0)[0];
      const child = waitForGeneration(sim, input, 1)[0];
      return { parent: parent.radius, child: child.radius };
    }
    expect(radii(['cracked_bell', 'heavy_yarn'])).toEqual({ parent: 5, child: 10 });
    expect(radii(['heavy_yarn', 'cracked_bell'])).toEqual({ parent: 10, child: 5 });
  });

  it('makes return_spool child velocity point home only when downstream of cracked_bell', () => {
    function dotAfterReturn(slots: readonly CharmId[]): number {
      const { sim, input } = makeSim(slots, 99, true);
      spawnTarget(sim, 280, 144);
      fireOnce(sim, input);
      const child = waitForGeneration(sim, input, 1)[0];
      expect(child).toBeDefined();
      runTicks(sim, input, 30);
      if (!child.alive) return slots[0] === 'cracked_bell' ? 1 : -1;
      const toPlayerX = sim.player.x - child.x;
      const toPlayerY = sim.player.y - child.y;
      return child.vx * toPlayerX + child.vy * toPlayerY;
    }
    expect(dotAfterReturn(['cracked_bell', 'return_spool'])).toBeGreaterThan(0);
    expect(dotAfterReturn(['return_spool', 'cracked_bell'])).toBeLessThan(0);
  });

  it('creates 4 vs 1 active pentagram sigils across hairball_sac partition order after 2 seconds', () => {
    function sigilsAfter(slots: readonly CharmId[]): number {
      const { sim, input } = makeSim(slots, 111, true);
      fireOnce(sim, input);
      runTicks(sim, input, 120);
      return sim.sigils.length;
    }
    expect(sigilsAfter(['hairball_sac', 'pentagram_stamp'])).toBe(4);
    expect(sigilsAfter(['pentagram_stamp', 'hairball_sac'])).toBe(1);
  });

  it('derives 1 vs 4 Gen1 bullets across ricochet_claw and hairball_sac order while generation stays capped', () => {
    function firstGen1Count(slots: readonly CharmId[]): number {
      const { sim, input } = makeSim(slots, 133, true);
      fireOnce(sim, input);
      for (let tick = 0; tick < 180; tick += 1) {
        step(sim, input, SIM_DT);
        const children = liveBullets(sim, 1);
        if (children.length > 0) return children.length;
      }
      return 0;
    }
    expect(firstGen1Count(['ricochet_claw', 'hairball_sac'])).toBe(1);
    expect(firstGen1Count(['hairball_sac', 'ricochet_claw'])).toBe(4);
    for (const slots of [['ricochet_claw', 'hairball_sac'], ['hairball_sac', 'ricochet_claw']] as const) {
      const { sim, input } = makeSim(slots, 134, true);
      input.fire = true;
      runTicks(sim, input, 300);
      for (const b of liveBullets(sim)) expect(b.generation).toBeLessThanOrEqual(2);
    }
  });

  it('is noncommutative for mimic_stitch/heavy_yarn through downstream turret shots', () => {
    function firstTurretShotRadius(slots: readonly CharmId[]): number {
      const { sim, input } = makeSim(slots, 5150, true);
      fireOnce(sim, input);
      for (let tick = 0; tick < 180; tick += 1) {
        if (sim.turrets.length > 0) expect(sim.turrets[0].ticksLeft).toBeLessThanOrEqual(108);
        if (tick === 90 && sim.turrets.length > 0) spawnTarget(sim, 280, 144);
        step(sim, input, SIM_DT);
        const child = liveBullets(sim, 1)[0];
        if (child !== undefined) return child.radius;
      }
      return 0;
    }
    expect(firstTurretShotRadius(['mimic_stitch', 'heavy_yarn'])).toBeGreaterThan(8);
    expect(firstTurretShotRadius(['heavy_yarn', 'mimic_stitch'])).toBeLessThan(7);
  });

  it('is noncommutative for bone_dice/twin_button ordered damage arithmetic', async () => {
    const { compilePipeline } = await import('../src/sim/pipeline/compile');
    const { draftForSegment } = await import('../src/sim/pipeline/draft');
    function totalDamage(slots: readonly CharmId[]): number {
      const padded: (CharmId | null)[] = [null, null, null, null, null, null];
      for (let i = 0; i < slots.length; i += 1) padded[i] = slots[i];
      const draft = draftForSegment(compilePipeline(0, padded).segments[0], 1.8);
      return draft.count * draft.damage;
    }
    const forward = totalDamage(['bone_dice', 'twin_button']);
    const reverse = totalDamage(['twin_button', 'bone_dice']);
    expect(forward).toBeCloseTo(27.3, 6);
    expect(reverse).toBeCloseTo(29.4, 6);
  });

  it('fires twin_button volleys from mimic_stitch turrets', () => {
    const { sim, input } = makeSim(['mimic_stitch', 'twin_button'], 5151, true);
    fireOnce(sim, input);
    let maxVolley = 0;
    for (let tick = 0; tick < 180; tick += 1) {
      if (tick === 90 && sim.turrets.length > 0) spawnTarget(sim, 280, 144);
      step(sim, input, SIM_DT);
      maxVolley = Math.max(maxVolley, liveBullets(sim, 1).length);
    }
    expect(maxVolley).toBe(2);
  });

  it('static_fur chains damage and still emits downstream trigger shots', () => {
    const { sim, input } = makeSim(['static_fur'], 5152, true);
    spawnTarget(sim, 260, 144);
    const chainTarget = spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'gray_rat', x: 300, y: 144, hp: 100, radius: 8, tick: sim.tick });
    if (chainTarget === null) throw new Error('enemy pool full');
    sim.nextEntityId += 1;
    fireOnce(sim, input);
    let downstreamCount = 0;
    for (let tick = 0; tick < 30; tick += 1) {
      step(sim, input, SIM_DT);
      downstreamCount = Math.max(downstreamCount, liveBullets(sim, 1).length);
    }
    expect(downstreamCount).toBe(1);
    expect(chainTarget.hp).toBeLessThan(100);

    const twin = makeSim(['static_fur', 'twin_button'], 5153, true);
    spawnTarget(twin.sim, 260, 144);
    fireOnce(twin.sim, twin.input);
    let twinDownstreamCount = 0;
    for (let tick = 0; tick < 30; tick += 1) {
      step(twin.sim, twin.input, SIM_DT);
      twinDownstreamCount = Math.max(twinDownstreamCount, liveBullets(twin.sim, 1).length);
    }
    expect(twinDownstreamCount).toBeGreaterThanOrEqual(2);
  });

  it('centers capped mimic turret volleys instead of using one-sided leading angles', () => {
    const { sim, input } = makeSim(['mimic_stitch', 'twin_button', 'twin_button'], 5154, true);
    fireOnce(sim, input);
    let volley: BulletEntity[] = [];
    for (let tick = 0; tick < 180; tick += 1) {
      if (tick === 90 && sim.turrets.length > 0) spawnTarget(sim, 280, 144);
      step(sim, input, SIM_DT);
      const children = liveBullets(sim, 1);
      if (children.length >= 2) {
        volley = children;
        break;
      }
    }
    expect(volley).toHaveLength(2);
    expect(volley[0].vy * volley[1].vy).toBeLessThan(0);
    expect(Math.abs(volley[0].vy + volley[1].vy)).toBeLessThan(0.000001);
  });

});
