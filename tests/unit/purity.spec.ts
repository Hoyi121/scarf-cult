import { unlinkSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkSimPurity } from '../../tools/check-sim-purity';

describe('sim purity guard', () => {
  it('passes the current sim tree', () => {
    expect(checkSimPurity('src/sim')).toEqual([]);
  });

  it('fails when window, Math.random or Math.sin is temporarily written into sim', () => {
    const file = 'src/sim/__purity_violation.tmp.ts';
    writeFileSync(file, 'export function violation(): unknown { return window.Math.random() + Math.sin(1); }\n');
    try {
      const violations = checkSimPurity('src/sim');
      const rules = violations.filter((v) => v.file === file).map((v) => v.rule);
      expect(rules).toContain('window');
      expect(rules).toContain('Math.random');
      expect(rules).toContain('Math.sin');
    } finally {
      unlinkSync(file);
    }
    expect(checkSimPurity('src/sim')).toEqual([]);
  });
});
