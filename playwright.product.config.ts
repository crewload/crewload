import { defineConfig } from '@playwright/test';
import { SNAPSHOT_DIR, SNAPSHOT_PATH_TEMPLATE } from './e2e/baselines.js';

// The config of the mode that shoots the baselines of the page of the product (scripts/e2e-linux.sh --shoot-product). Like the config of
// the mock it is not the suite: the suite never writes a baseline (playwright.config.ts, updateSnapshots 'none'); only this mode does, and
// the script hands it `--update-snapshots=all` itself. It runs the one spec of the snapshots, in the window the suite compares in, and
// starts no stand: the spec starts the server of the product, which the script has built.
export default defineConfig({
  testDir: './e2e',
  testMatch: 'page-snapshot.spec.ts',
  snapshotDir: SNAPSHOT_DIR,
  snapshotPathTemplate: SNAPSHOT_PATH_TEMPLATE,
  updateSnapshots: 'none',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'en-US',
  },
});
