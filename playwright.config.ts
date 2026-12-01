import { defineConfig } from '@playwright/test';
import { SNAPSHOT_DIR, SNAPSHOT_PATH_TEMPLATE } from './e2e/baselines.js';
import { MANIFEST_FILE, STAND_ORIGIN, STAND_PORT } from './e2e/map-contract.js';

// The one Playwright config of the repository. It runs only inside the image of scripts/e2e-linux.sh
// (npm run test:e2e): the baselines are linux ones. A baseline is never written by a run of the specs:
// updateSnapshots is 'none', a missing baseline is a red test, and the modes that shoot a baseline have
// their own config.
export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  snapshotDir: SNAPSHOT_DIR,
  snapshotPathTemplate: SNAPSHOT_PATH_TEMPLATE,
  updateSnapshots: 'none',
  forbidOnly: true,
  retries: 0,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: STAND_ORIGIN,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'en-US',
  },
  webServer: {
    // The server builds the stand before it listens: the container runs only `npm run build` of the root.
    command: `node scripts/serve-stand.mjs --port ${STAND_PORT}`,
    url: `${STAND_ORIGIN}/${MANIFEST_FILE}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
