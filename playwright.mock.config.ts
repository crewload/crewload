import { defineConfig } from '@playwright/test';
import { SNAPSHOT_DIR, SNAPSHOT_PATH_TEMPLATE } from './e2e/baselines.js';

// The config of the mode that shoots the baselines of the mock (scripts/e2e-linux.sh --shoot-mock). It is not the config of the suite:
// the suite never writes a baseline (playwright.config.ts, updateSnapshots 'none'); only this mode does, and the script hands it
// `--update-snapshots=all` itself. The directory and the template are the suite's, so a shot lands exactly where a spec reads it.
// One worker: the spec writes one provenance file for all the shots.
export default defineConfig({
  testDir: './e2e-mock',
  testMatch: '*.spec.ts',
  snapshotDir: SNAPSHOT_DIR,
  snapshotPathTemplate: SNAPSHOT_PATH_TEMPLATE,
  updateSnapshots: 'none',
  forbidOnly: true,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'en-US',
  },
});
