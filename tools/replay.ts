import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { InputFrame } from '../src/sim/index';
import { runInputReplay } from './sim-runner';

interface ReplayFile {
  readonly version: number;
  readonly seed: number;
  readonly ticks: number;
  readonly inputs: InputFrame[];
  readonly expected?: {
    readonly finalHash: number;
    readonly checkpoints: number[];
  };
}

const args = parseArgs({
  options: {
    in: { type: 'string' },
  },
  allowPositionals: false,
});

if (!args.values.in) throw new Error('--in input.json is required');
const replay = JSON.parse(readFileSync(args.values.in, 'utf8')) as ReplayFile;
if (replay.version !== 1) throw new Error('unsupported replay version');
if (!Array.isArray(replay.inputs) || replay.inputs.length !== replay.ticks) throw new Error('replay inputs must match ticks');

const result = runInputReplay(replay.seed, replay.inputs);
const comparison = {
  finalHashMatches: replay.expected ? result.finalHash === replay.expected.finalHash : null,
  checkpointsMatch: replay.expected ? JSON.stringify(result.checkpoints) === JSON.stringify(replay.expected.checkpoints) : null,
  firstCheckpointMismatch: -1,
};

if (replay.expected) {
  const len = Math.max(result.checkpoints.length, replay.expected.checkpoints.length);
  for (let i = 0; i < len; i += 1) {
    if (result.checkpoints[i] !== replay.expected.checkpoints[i]) {
      comparison.firstCheckpointMismatch = (i + 1) * 60;
      break;
    }
  }
}

process.stdout.write(`${JSON.stringify({ ...result, comparison }, null, 2)}\n`);
if (comparison.finalHashMatches === false || comparison.checkpointsMatch === false) process.exit(1);
