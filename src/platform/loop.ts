import { MAX_FRAME_DELTA_MS, MAX_STEPS_PER_FRAME, SIM_HZ } from '../data/tuning';

export interface FixedLoopCallbacks {
  step(): void;
  render(alpha: number, dtMs: number): void;
  isPaused(): boolean;
}

export interface FixedLoop {
  start(): void;
  stop(): void;
  accumulatorMs(): number;
}

export function createFixedLoop(callbacks: FixedLoopCallbacks): FixedLoop {
  const stepMs = 1000 / SIM_HZ;
  let running = false;
  let rafId = 0;
  let lastTime: number | null = null;
  let accumulator = 0;

  function onVisibilityChange(): void {
    accumulator = 0;
    lastTime = null;
  }

  function frame(now: number): void {
    if (!running) return;
    if (lastTime === null) {
      lastTime = now;
      rafId = requestAnimationFrame(frame);
      return;
    }

    const rawDelta = now - lastTime;
    const delta = Math.min(MAX_FRAME_DELTA_MS, Math.max(0, rawDelta));
    lastTime = now;

    if (callbacks.isPaused() || document.hidden) {
      accumulator = 0;
      callbacks.render(0, delta);
      rafId = requestAnimationFrame(frame);
      return;
    }

    accumulator += delta;
    let steps = 0;
    while (accumulator >= stepMs && steps < MAX_STEPS_PER_FRAME) {
      callbacks.step();
      accumulator -= stepMs;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME && accumulator >= stepMs) accumulator = 0;
    callbacks.render(accumulator / stepMs, delta);
    rafId = requestAnimationFrame(frame);
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    start(): void {
      if (running) return;
      running = true;
      lastTime = null;
      accumulator = 0;
      rafId = requestAnimationFrame(frame);
    },
    stop(): void {
      running = false;
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
    accumulatorMs(): number {
      return accumulator;
    },
  };
}
