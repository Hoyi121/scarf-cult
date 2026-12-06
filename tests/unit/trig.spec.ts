import { describe, expect, it } from 'vitest';
import { angleFromQuantum, cosApprox, normalizeAngle, sinApprox, TWO_PI } from '../../src/sim/math/trig';
import { quantizeAngle } from '../../src/sim/math/quantize';

describe('trig', () => {
  it('approximates sine and cosine within 1e-8 at all quantized input angles', () => {
    for (let i = 0; i < 1024; i += 1) {
      const angle = angleFromQuantum(i);
      expect(Math.abs(sinApprox(angle) - Math.sin(angle))).toBeLessThan(1e-8);
      expect(Math.abs(cosApprox(angle) - Math.cos(angle))).toBeLessThan(1e-8);
    }
  });

  it('normalizes angles and round-trips quantized angles', () => {
    expect(normalizeAngle(-1)).toBeCloseTo(TWO_PI - 1, 12);
    for (let i = 0; i < 1024; i += 37) {
      expect(quantizeAngle(angleFromQuantum(i))).toBe(i);
    }
  });
});
