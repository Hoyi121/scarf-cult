import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import * as tuning from '../../src/data/tuning';
import { PAL } from '../../src/data/palette';

// Approved TDD-01 §2–3 and DECISIONS M1 additions; do not derive expected values from implementation.
const approvedTuning = {
  SIM_HZ: 60,
  MAX_GENERATION: 2,
  PLAYER_BULLET_CAP: 300,
  ENEMY_BULLET_CAP: 150,
  ENEMY_CAP: 32,
  MAX_SLOTS: 6,
  START_SLOTS: 4,
  START_MAX_HP_HEARTS: 4,
  MIN_MAX_HP_HEARTS: 2,
  HP_PER_HEART: 2,
  ARENA_W: 480,
  ARENA_H: 272,
  TILE: 16,
  PLAYER_RADIUS: 6,
  MAX_SUBSTEP_PX: 2,
  CHILD_IGNORE_TICKS: 8,
  HITSTOP_TICKS: 2,
  HITSTOP_COOLDOWN_TICKS: 6,
  SCARF_NODES: 8,
  FRENZY_TICKS: 480,
  FRENZY_FIRE_INTERVAL_MUL: 0.5,
  FRENZY_ACCEL_MUL: 0.4,
  FRENZY_DECEL_MUL: 0.25,
  NAUSEA_P: 0.25,
  BOOMERANG_RETURN_RADIUS: 12,
  DEMON_FACE_FIRE_TICKS: 12,
  DEMON_FACE_HIT_TICKS: 30,
  PLAYER_IFRAMES: 60,
  PLAYER_MAX_SPEED: 2.0,
  PLAYER_ACCEL: 0.4,
  PLAYER_DECEL: 0.5,
  FIRE_INTERVAL: 12,
  BASE_SHOT: { speed: 4, radius: 3, damage: 1, life: 60 },
  MANUAL_AIM_DRAG_PX: 10,
  MAX_STEPS_PER_FRAME: 5,
  MAX_FRAME_DELTA_MS: 250,
  AUDIO_MAX_VOICES: 16,
  LURE_THROW_DIST: 96,
  LURE_RADIUS: 120,
  LURE_TICKS: 240,
  ITEM_CAP_PER_TYPE: 3,
  DROP_CONSUMABLE_P: 0.4,
  DROP_CHARM_P: 0.2,
  ROOM_WAVE_DELAY_TICKS: 30,
  PIPELINE_TABLE_CAP: 8,
  AIM_QUANTUM: 1024,
};
const pending = {
  'test:safety': 'M2',
  'test:synergy': 'M2',
  'test:dungeon': 'M3',
  'test:perf': 'M4',
  'test:release': 'M4',
} as const;

describe('approved M1 contract', () => {
  it('preserves approved tuning constants', () => {
    expect(tuning).toMatchObject(approvedTuning);
  });
  it('preserves the exact five approved palette colors', () => {
    expect(PAL).toEqual({ BONE: '#F2E8D5', INK: '#141013', CRIMSON: '#D92B3A', GOLD: '#D9A74A', DUSK: '#3B3142' });
  });
  it('keeps browser runtime dependency-free', () => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8'));
    for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      expect(Object.keys(manifest[key] ?? {}), key).toEqual([]);
    }
  });
  for (const [command, milestone] of Object.entries(pending)) {
    it(`${command} remains an explicit pending gate, not a false pass`, () => {
      const npmCli = process.env.npm_execpath;
      const result = npmCli
        ? spawnSync(process.execPath, [npmCli, 'run', '--silent', command], { encoding: 'utf8', timeout: 30_000 })
        : spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', '--silent', command], { encoding: 'utf8', timeout: 30_000, shell: process.platform === 'win32' });
      expect(result.error).toBeUndefined();
      expect(result.status).toBe(2);
      expect(result.stdout.trim()).toBe(`NOT IMPLEMENTED (${milestone}): ${command}`);
    }, 35_000);
  }
});
