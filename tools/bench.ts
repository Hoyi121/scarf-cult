import { parseArgs } from 'node:util';
import { mutableInput, writeBotInput, type BotName } from './sim-runner';
import { createSim, SIM_DT, step } from '../src/sim/index';

const args = parseArgs({
  options: {
    seed: { type: 'string', default: '1' },
    ticks: { type: 'string', default: '10000' },
    bot: { type: 'string', default: 'spray' },
  },
  allowPositionals: false,
});

const bot = args.values.bot as BotName;
if (bot !== 'idle' && bot !== 'circle' && bot !== 'spray') throw new Error(`unknown bot: ${String(args.values.bot)}`);
const seed = Number.parseInt(args.values.seed, 10);
const ticks = Number.parseInt(args.values.ticks, 10);
const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) {
  console.error('bench requires node --expose-gc');
  process.exit(1);
}

const sim = createSim({ mode: 'run', startCharms: [] }, seed);
const input = mutableInput();
for (let tick = 0; tick < 10000; tick += 1) {
  writeBotInput(bot, tick, input);
  step(sim, input, SIM_DT);
}

gc();
gc();
const before = process.memoryUsage().heapUsed;
const started = process.hrtime.bigint();
for (let tick = 0; tick < ticks; tick += 1) {
  writeBotInput(bot, tick, input);
  step(sim, input, SIM_DT);
}
const elapsedNs = process.hrtime.bigint() - started;
gc();
gc();
const after = process.memoryUsage().heapUsed;
const heapDeltaBytes = after - before;
const report = {
  seed,
  ticks,
  bot,
  heapBeforeBytes: before,
  heapAfterBytes: after,
  heapDeltaBytes,
  thresholdBytes: 64 * 1024,
  elapsedMs: Number(elapsedNs) / 1e6,
  pass: heapDeltaBytes < 64 * 1024,
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
if (!report.pass) process.exit(1);
