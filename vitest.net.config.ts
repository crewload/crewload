import { defineConfig } from 'vitest/config';

// npm run test:net: only the network guard suite.
export default defineConfig({
  test: {
    include: ['test/net.test.ts'],
    exclude: ['node_modules/**', 'dist/**'],
    allowOnly: false,
    reporters: ['verbose'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
