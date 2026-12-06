import { describe, expect, it } from 'vitest';
import { createSim, step, inputFrame, SIM_DT } from '../src/sim/index';
import { createWxStorage, readJson, writeJson, type KeyValueStorage } from '../src/platform/storage';
import { completeRun, emptyMeta, evaluateAchievements, loadMeta, noteCharms, saveMeta } from '../src/platform/progress';

function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, get: (key) => data.get(key) ?? null, set: (key, value) => { data.set(key, value); } };
}

describe('v2 starter classes and persistent progression', () => {
  it('applies the three starter class loadouts exactly', () => {
    const red = createSim({ mode: 'run', startCharms: [], starterClass: 'red_scarf' }, 1);
    expect(red.player.maxHp).toBe(8);
    expect(red.items).toEqual({ can: 1, catnip: 1 });
    expect(red.player.base.fireInterval).toBeLessThan(createSim({ mode: 'run', startCharms: [], starterClass: 'bell_priest' }, 1).player.base.fireInterval);

    const bell = createSim({ mode: 'run', startCharms: [], starterClass: 'bell_priest' }, 1);
    expect(bell.player.maxHp).toBe(6);
    expect(bell.player.charms.slice(0, 2)).toEqual(['cracked_bell', 'ricochet_claw']);

    const catnip = createSim({ mode: 'run', startCharms: [], starterClass: 'catnip_mad' }, 1);
    expect(catnip.player.charms[0]).toBe('return_spool');
    expect(catnip.items.catnip).toBe(2);
    expect(catnip.player.grazeDamageMult).toBeCloseTo(1.75);
  });

  it('keeps loop count deterministic in hash-relevant state and survives stepping', () => {
    const sim = createSim({ mode: 'run', startCharms: [], loopCount: 2 }, 123);
    expect(sim.loopCount).toBe(2);
    for (let i = 0; i < 30; i += 1) step(sim, inputFrame(), SIM_DT);
    expect(Number.isFinite(sim.player.x)).toBe(true);
    expect(sim.loopCount).toBe(2);
  });

  it('storage adapters tolerate malformed JSON and wx failures', () => {
    const storage = memoryStorage();
    storage.set('bad', '{broken');
    expect(readJson(storage, 'bad', { ok: 1 })).toEqual({ ok: 1 });
    writeJson(storage, 'good', { ok: 2 });
    expect(readJson(storage, 'good', { ok: 0 })).toEqual({ ok: 2 });
    const wx = createWxStorage({
      getStorageSync() { throw new Error('denied'); },
      setStorageSync() { throw new Error('denied'); },
    });
    expect(readJson(wx, 'x', { ok: 3 })).toEqual({ ok: 3 });
    writeJson(wx, 'x', { ok: 4 });
  });

  it('persists codex, achievements, best clear, max loop, grazes, and daily best', () => {
    const storage = memoryStorage();
    const meta = emptyMeta();
    expect(noteCharms(meta, ['cracked_bell', null, 'bone_dice'])).toBe(true);
    const unlocked = evaluateAchievements(meta, { grazes: 50, floor: 2, loopCount: 1 });
    expect(unlocked).toEqual(expect.arrayContaining(['first_graze', 'fifty_grazes', 'first_charm', 'floor_two', 'loop_plus']));
    completeRun(meta, { victory: true, ticks: 6000, grazes: 50, loopCount: 1, dailyKey: '20261206' });
    completeRun(meta, { victory: true, ticks: 7000, grazes: 2, loopCount: 2, dailyKey: '20261206' });
    expect(meta.bestClearTicks).toBe(6000);
    expect(meta.dailyBest['20261206']).toBe(6000);
    expect(meta.maxLoop).toBe(2);
    expect(meta.totalGrazes).toBe(52);
    saveMeta(storage, meta);
    const loaded = loadMeta(storage);
    expect(loaded.codex).toEqual(['cracked_bell', 'bone_dice']);
    expect(loaded.achievements).toContain('loop_plus');
    expect(loaded.bestClearTicks).toBe(6000);
  });
  it('merges instead of erasing progress written by another open tab', () => {
    const storage = memoryStorage();
    const first = emptyMeta();
    first.codex.push('bone_dice');
    first.bestClearTicks = 5000;
    saveMeta(storage, first);
    const second = emptyMeta();
    second.codex.push('mirror_yarn');
    second.maxLoop = 2;
    saveMeta(storage, second);
    const merged = loadMeta(storage);
    expect(merged.codex).toEqual(expect.arrayContaining(['bone_dice', 'mirror_yarn']));
    expect(merged.bestClearTicks).toBe(5000);
    expect(merged.maxLoop).toBe(2);
  });

  it('makes Red Scarf actually fire faster than the baseline cadence', () => {
    function secondShotTick(cls: 'red_scarf' | 'bell_priest'): number {
      const sim = createSim({ mode: 'run', startCharms: [], starterClass: cls }, 7);
      const input = inputFrame() as { -readonly [K in keyof ReturnType<typeof inputFrame>]: ReturnType<typeof inputFrame>[K] };
      input.fire = true;
      input.autoAim = false;
      input.aim = 0;
      for (let tick = 1; tick <= 30; tick += 1) {
        step(sim, input, SIM_DT);
        if (sim.bullets.liveCount >= 2) return tick;
      }
      return -1;
    }
    expect(secondShotTick('red_scarf')).toBeLessThan(secondShotTick('bell_priest'));
  });

});
