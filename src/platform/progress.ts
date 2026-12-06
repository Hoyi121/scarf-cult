import type { KeyValueStorage } from './storage';
import { readJson, writeJson } from './storage';

export const META_KEY = 'scarf-cult-meta-v1';

export interface MetaProgress {
  version: 1;
  codex: string[];
  bestClearTicks: number | null;
  maxLoop: number;
  totalGrazes: number;
  dailyBest: Record<string, number>;
  achievements: string[];
}

export interface AchievementDef {
  readonly id: string;
  readonly name: string;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'first_graze', name: '初次擦弹' },
  { id: 'fifty_grazes', name: '五十次擦弹' },
  { id: 'first_charm', name: '第一件饰物' },
  { id: 'six_codex', name: '图鉴六解' },
  { id: 'floor_two', name: '坠入洗护圣殿' },
  { id: 'loop_plus', name: '轮回开启' },
];

export function emptyMeta(): MetaProgress {
  return { version: 1, codex: [], bestClearTicks: null, maxLoop: 0, totalGrazes: 0, dailyBest: {}, achievements: [] };
}

export function loadMeta(storage: KeyValueStorage): MetaProgress {
  const loaded = readJson<MetaProgress>(storage, META_KEY, emptyMeta());
  return {
    version: 1,
    codex: Array.isArray(loaded.codex) ? loaded.codex.filter((x) => typeof x === 'string') : [],
    bestClearTicks: typeof loaded.bestClearTicks === 'number' ? loaded.bestClearTicks : null,
    maxLoop: typeof loaded.maxLoop === 'number' ? loaded.maxLoop : 0,
    totalGrazes: typeof loaded.totalGrazes === 'number' ? loaded.totalGrazes : 0,
    dailyBest: loaded.dailyBest !== null && typeof loaded.dailyBest === 'object' ? loaded.dailyBest : {},
    achievements: Array.isArray(loaded.achievements) ? loaded.achievements.filter((x) => typeof x === 'string') : [],
  };
}

export function saveMeta(storage: KeyValueStorage, meta: MetaProgress): void {
  const existing = loadMeta(storage);
  meta.codex = Array.from(new Set([...existing.codex, ...meta.codex]));
  meta.achievements = Array.from(new Set([...existing.achievements, ...meta.achievements]));
  meta.maxLoop = Math.max(existing.maxLoop, meta.maxLoop);
  meta.totalGrazes = Math.max(existing.totalGrazes, meta.totalGrazes);
  if (existing.bestClearTicks !== null && (meta.bestClearTicks === null || existing.bestClearTicks < meta.bestClearTicks)) meta.bestClearTicks = existing.bestClearTicks;
  for (const [key, value] of Object.entries(existing.dailyBest)) {
    if (meta.dailyBest[key] === undefined || value < meta.dailyBest[key]) meta.dailyBest[key] = value;
  }
  writeJson(storage, META_KEY, meta);
}

function unlock(meta: MetaProgress, id: string, out: string[]): void {
  if (!meta.achievements.includes(id)) {
    meta.achievements.push(id);
    out.push(id);
  }
}

export function noteCharms(meta: MetaProgress, charms: readonly (string | null)[]): boolean {
  let dirty = false;
  for (const charm of charms) {
    if (charm !== null && !meta.codex.includes(charm)) {
      meta.codex.push(charm);
      dirty = true;
    }
  }
  return dirty;
}

export function evaluateAchievements(meta: MetaProgress, state: { grazes: number; floor: number; loopCount: number }): string[] {
  const out: string[] = [];
  if (state.grazes >= 1) unlock(meta, 'first_graze', out);
  if (state.grazes >= 50) unlock(meta, 'fifty_grazes', out);
  if (meta.codex.length >= 1) unlock(meta, 'first_charm', out);
  if (meta.codex.length >= 6) unlock(meta, 'six_codex', out);
  if (state.floor >= 2) unlock(meta, 'floor_two', out);
  if (state.loopCount >= 1) unlock(meta, 'loop_plus', out);
  return out;
}

export function completeRun(meta: MetaProgress, result: { victory: boolean; ticks: number; grazes: number; loopCount: number; dailyKey: string | null }): void {
  meta.totalGrazes += result.grazes;
  meta.maxLoop = Math.max(meta.maxLoop, result.loopCount);
  if (result.victory) {
    if (meta.bestClearTicks === null || result.ticks < meta.bestClearTicks) meta.bestClearTicks = result.ticks;
    if (result.dailyKey !== null) {
      const old = meta.dailyBest[result.dailyKey];
      if (old === undefined || result.ticks < old) meta.dailyBest[result.dailyKey] = result.ticks;
    }
  }
}
