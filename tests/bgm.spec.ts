import { describe, expect, it } from 'vitest';
import { bgmStep } from '../src/audio/bgm';

describe('adaptive chiptune BGM patterns', () => {
  it('uses the three required tempo states', () => {
    expect(bgmStep('explore', 0).bpm).toBe(108);
    expect(bgmStep('combat', 0).bpm).toBe(132);
    expect(bgmStep('boss', 0).bpm).toBe(152);
  });

  it('raises boss phase-two pitch by one semitone without changing pattern length', () => {
    const normal = bgmStep('boss', 0, false);
    const frenzy = bgmStep('boss', 0, true);
    expect(normal.lead).not.toBeNull();
    expect(frenzy.lead).toBe((normal.lead ?? 0) + 1);
    expect(bgmStep('boss', 31, true).bpm).toBe(152);
  });

  it('keeps exploration ambient and combat/boss percussive', () => {
    for (let i = 0; i < 16; i += 1) expect(bgmStep('explore', i).noise).toBe(false);
    expect([...Array(16)].some((_, i) => bgmStep('combat', i).noise)).toBe(true);
    expect([...Array(32)].some((_, i) => bgmStep('boss', i).noise)).toBe(true);
  });
});
