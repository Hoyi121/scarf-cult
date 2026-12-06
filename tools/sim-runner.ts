import { createSim, hash, inputFrame, SIM_DT, snapshot, step, type InputFrame, type SimulationState } from '../src/sim/index';

export type BotName = 'idle' | 'circle' | 'spray';
export type MutableInputFrame = { -readonly [K in keyof InputFrame]: InputFrame[K] };

export interface SimRunResult {
  readonly seed: number;
  readonly ticks: number;
  readonly bot: string;
  readonly finalHash: number;
  readonly checkpoints: number[];
  readonly counters: {
    readonly droppedSpawns: number;
    readonly generationBlocked: number;
    readonly maxLiveBullets: number;
    readonly kills: number;
    readonly liveBullets: number;
  };
}

export function mutableInput(): MutableInputFrame {
  return inputFrame() as MutableInputFrame;
}

export function writeBotInput(bot: BotName, tick: number, out: MutableInputFrame): void {
  out.moveX = 0;
  out.moveY = 0;
  out.aim = 0;
  out.autoAim = true;
  out.fire = false;
  out.item = 0;
  out.interact = false;
  out.swapA = -1;
  out.swapB = -1;

  if (bot === 'circle') {
    const a = tick * 0.045;
    out.moveX = Math.round(Math.cos(a) * 127);
    out.moveY = Math.round(Math.sin(a) * 127);
    out.aim = (tick * 5) % 1024;
    out.autoAim = false;
    out.fire = true;
  } else if (bot === 'spray') {
    out.aim = (tick * 17) % 1024;
    out.autoAim = false;
    out.fire = true;
  }
}

export interface RunOptions {
  readonly seed: number;
  readonly ticks: number;
  readonly bot: BotName;
}

export function runBotSimulation(options: RunOptions): SimRunResult {
  const sim = createSim({ mode: 'run', startCharms: [] }, options.seed);
  const input = mutableInput();
  const checkpoints: number[] = [];
  for (let tick = 0; tick < options.ticks; tick += 1) {
    writeBotInput(options.bot, tick, input);
    step(sim, input, SIM_DT);
    if ((tick + 1) % 60 === 0) checkpoints.push(hash(sim));
  }
  return resultFromSim(sim, options.seed, options.ticks, options.bot, checkpoints);
}

export function runInputReplay(seed: number, inputs: readonly InputFrame[], bot = 'replay'): SimRunResult {
  const sim = createSim({ mode: 'run', startCharms: [] }, seed);
  const checkpoints: number[] = [];
  for (let tick = 0; tick < inputs.length; tick += 1) {
    step(sim, inputs[tick], SIM_DT);
    if ((tick + 1) % 60 === 0) checkpoints.push(hash(sim));
  }
  return resultFromSim(sim, seed, inputs.length, bot, checkpoints);
}

export interface DetailedReplayResult extends SimRunResult {
  readonly snapshots: unknown[];
}

export function runInputReplayDetailed(seed: number, inputs: readonly InputFrame[]): DetailedReplayResult {
  const sim = createSim({ mode: 'run', startCharms: [] }, seed);
  const checkpoints: number[] = [];
  const snapshots: unknown[] = [];
  for (let tick = 0; tick < inputs.length; tick += 1) {
    step(sim, inputs[tick], SIM_DT);
    if ((tick + 1) % 60 === 0) {
      checkpoints.push(hash(sim));
      snapshots.push(snapshot(sim));
    }
  }
  return { ...resultFromSim(sim, seed, inputs.length, 'replay', checkpoints), snapshots };
}

function resultFromSim(sim: SimulationState, seed: number, ticks: number, bot: string, checkpoints: number[]): SimRunResult {
  return {
    seed,
    ticks,
    bot,
    finalHash: hash(sim),
    checkpoints,
    counters: {
      droppedSpawns: sim.counters.droppedSpawns,
      generationBlocked: sim.counters.generationBlocked,
      maxLiveBullets: sim.counters.maxLiveBullets,
      kills: sim.counters.kills,
      liveBullets: sim.bullets.liveCount,
    },
  };
}
