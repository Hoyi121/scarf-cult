import { describe, expect, it } from 'vitest';
import { createSim, inputFrame, SIM_DT, step, applyPipeline } from '../src/sim/index';
import { spawnEnemy } from '../src/sim/enemies/pool';
import { mulberry32 } from '../src/sim/rng/mulberry32';
import type { InputFrame } from '../src/sim/core/types';
import type { CharmId } from '../src/sim/pipeline/types';

type MutableInput = { -readonly [K in keyof InputFrame]: InputFrame[K] };

const ALL_CHARMS: CharmId[] = [
  'cracked_bell', 'ricochet_claw', 'hairball_sac', 'soul_collar', 'twin_button', 'blood_fang',
  'heavy_yarn', 'needle_pin', 'return_spool', 'orbit_whisker', 'catnip_ember', 'pentagram_stamp',
  'mirror_yarn', 'gravity_knot', 'static_fur', 'mimic_stitch', 'bone_dice', 'yarn_leech',
];

function fuzzInput(rng: ReturnType<typeof mulberry32>, tick: number): InputFrame {
  const input = inputFrame() as MutableInput;
  input.fire = true;
  input.autoAim = false;
  input.aim = (tick * 13 + rng.int(0, 60)) % 1024;
  input.moveX = rng.int(-127, 127);
  input.moveY = rng.int(-127, 127);
  return input;
}

describe('v3 gacha merge fuzz (260 combos with star tiers)', () => {
  it('260 random starred loadouts never NaN and respect hard entity caps', () => {
    const cases = 260;
    for (let c = 0; c < cases; c += 1) {
      const rng = mulberry32(c * 7919 + 13);
      const sim = createSim({ mode: 'run', startCharms: [] }, c * 131 + 7);
      sim.player.openSlots = 6;
      const slotCount = 2 + (c % 5);
      const slots: (CharmId | null)[] = [null, null, null, null, null, null];
      for (let i = 0; i < slotCount; i += 1) {
        slots[i] = ALL_CHARMS[rng.int(0, ALL_CHARMS.length - 1)];
      }
      applyPipeline(sim, slots);
      const tiers = Array.from(sim.player.slotTiers);
      for (let i = 0; i < 6; i += 1) {
        if (slots[i] !== null) tiers[i] = (1 + rng.int(0, 2)) as 1 | 2 | 3;
      }
      for (let i = 0; i < 6; i += 1) sim.player.slotTiers[i] = tiers[i];
      applyPipeline(sim, Array.from(sim.player.charms));
      for (let e = 0; e < 3; e += 1) {
        spawnEnemy(sim.enemies, { id: sim.nextEntityId, kind: 'eye_turret', x: sim.player.x + 50 + e * 30, y: sim.player.y + (e - 1) * 26, hp: 400, radius: 8, tick: sim.tick });
        sim.nextEntityId += 1;
      }
      const irng = mulberry32(c * 31 + 5);
      for (let t = 0; t < 260; t += 1) {
        step(sim, fuzzInput(irng, t), SIM_DT);
      }
      expect(Number.isFinite(sim.player.x), `case ${c} player.x`).toBe(true);
      expect(Number.isFinite(sim.player.y), `case ${c} player.y`).toBe(true);
      let bi = sim.bullets.liveHead;
      while (bi >= 0) {
        const b = sim.bullets.items[bi];
        expect(Number.isFinite(b.x) && Number.isFinite(b.y), `case ${c} bullet finite`).toBe(true);
        expect(b.generation, `case ${c} generation cap`).toBeLessThanOrEqual(2);
        bi = b.nextLive;
      }
      expect(sim.bullets.liveCount, `case ${c} bullet cap`).toBeLessThanOrEqual(300);
      expect(sim.sigils.length, `case ${c} sigil cap`).toBeLessThanOrEqual(12);
      expect(sim.turrets.length, `case ${c} turret cap`).toBeLessThanOrEqual(6);
      expect(sim.counters.maxLiveBullets, `case ${c} max bullets`).toBeLessThanOrEqual(300);
    }
  }, 120_000);

  it('edge: all-6-slots tier3 heavy-triggers loadout stays within caps', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, 777);
    sim.player.openSlots = 6;
    applyPipeline(sim, ['cracked_bell', 'hairball_sac', 'mimic_stitch', 'mirror_yarn', 'pentagram_stamp', 'twin_button']);
    for (let i = 0; i < 6; i += 1) sim.player.slotTiers[i] = 3;
    applyPipeline(sim, Array.from(sim.player.charms));
    const input = inputFrame() as MutableInput;
    input.fire = true;
    input.autoAim = true;
    for (let t = 0; t < 400; t += 1) {
      input.aim = (t * 7) % 1024;
      step(sim, input, SIM_DT);
    }
    expect(sim.counters.maxLiveBullets).toBeLessThanOrEqual(300);
    expect(sim.sigils.length).toBeLessThanOrEqual(12);
    expect(sim.turrets.length).toBeLessThanOrEqual(6);
    let maxGen = 0;
    let bi = sim.bullets.liveHead;
    while (bi >= 0) {
      maxGen = Math.max(maxGen, sim.bullets.items[bi].generation);
      bi = sim.bullets.items[bi].nextLive;
    }
    expect(maxGen).toBeLessThanOrEqual(2);
  });
});
