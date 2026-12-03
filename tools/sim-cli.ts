import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { runBotSimulation, type BotName } from './sim-runner';

const args = parseArgs({
  options: {
    seed: { type: 'string', default: '1' },
    ticks: { type: 'string', default: '3600' },
    bot: { type: 'string', default: 'idle' },
    build: { type: 'string', default: '' },
    out: { type: 'string' },
  },
  allowPositionals: false,
});

const bot = args.values.bot as BotName;
if (bot !== 'idle' && bot !== 'circle' && bot !== 'spray') throw new Error(`unknown bot: ${String(args.values.bot)}`);
if (args.values.build !== '') throw new Error('NOT IMPLEMENTED M2');

const seed = Number.parseInt(args.values.seed, 10);
const ticks = Number.parseInt(args.values.ticks, 10);
if (!Number.isInteger(seed) || !Number.isInteger(ticks) || ticks < 0) throw new Error('seed and ticks must be integers');

const result = runBotSimulation({ seed, ticks, bot });
const json = `${JSON.stringify(result, null, 2)}\n`;
if (args.values.out) writeFileSync(args.values.out, json);
process.stdout.write(json);
