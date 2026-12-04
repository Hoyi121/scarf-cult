import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.spec.ts', 'tests/property/**/*.spec.ts', 'tests/pipeline.spec.ts'],
    environment: 'node',
    reporters: 'default',
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
