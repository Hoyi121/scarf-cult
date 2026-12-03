import { describe, expect, it } from 'vitest';
import seedsFixture from '../fixtures/seeds.json';
import golden from '../fixtures/golden/m1_walk.json';
import { runBotSimulation, runInputReplay, type BotName } from '../../tools/sim-runner';
import { createSim, hash, inputFrame, SIM_DT, snapshot, step, type InputFrame } from '../../src/sim/index';
import { snapshotJsonRoundTrip } from '../../src/sim/state/snapshot';

const bots: BotName[] = ['idle', 'circle', 'spray'];

describe('deterministic simulation', () => {
  it('produces identical checkpoints for 10 seeds x 3 bots x 10 repeats', () => {
    for (const seed of seedsFixture.seeds) {
      for (const bot of bots) {
        const baseline = runBotSimulation({ seed, ticks: 3600, bot });
        for (let repeat = 0; repeat < 9; repeat += 1) {
          const actual = runBotSimulation({ seed, ticks: 3600, bot });
          expect(actual.finalHash, `seed ${seed} bot ${bot} repeat ${repeat + 2} final`).toBe(baseline.finalHash);
          expect(actual.checkpoints, `seed ${seed} bot ${bot} repeat ${repeat + 2} checkpoints`).toEqual(baseline.checkpoints);
        }
      }
    }
  }, 120_000);

  it('replays the fixed m1_walk golden exactly', () => {
    const result = runInputReplay(golden.seed, golden.inputs as InputFrame[]);
    expect(result.finalHash).toBe(golden.expected.finalHash);
    expect(result.checkpoints).toEqual(golden.expected.checkpoints);
  });

  it('snapshot has stable keys and survives a JSON round trip without typed-array loss', () => {
    const sim = createSim({ mode: 'run', startCharms: [] }, golden.seed);
    const input = inputFrame();
    for (let i = 0; i < 120; i += 1) step(sim, input, SIM_DT);
    const snap = snapshot(sim);
    const roundTrip = snapshotJsonRoundTrip(snap);
    expect(roundTrip).toEqual(snap);
    expect(Object.keys(snap)).toEqual(['v', 'tick', 'hash', 'data']);
    expect(snap.hash).toBe(hash(sim));
  });

  it('hash changes when simulation-relevant state changes', () => {
    const a = createSim({ mode: 'run', startCharms: [] }, 1);
    const b = createSim({ mode: 'run', startCharms: [] }, 1);
    expect(hash(a)).toBe(hash(b));
    b.player.x += 1;
    expect(hash(a)).not.toBe(hash(b));
  });
});
