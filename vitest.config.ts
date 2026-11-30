import { defineConfig } from 'vitest/config';

// npm test: every file under test/ except the network guard suite (test:net runs it).
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    exclude: ['node_modules/**', 'dist/**', 'test/net.test.ts'],
    allowOnly: false,
    reporters: ['verbose'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
