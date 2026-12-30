import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // Every browser test file starts its own browser; they spend their time waiting, so they run side by side.
    maxWorkers: 6,
    testTimeout: 30_000,
    hookTimeout: 40_000,
  },
});
