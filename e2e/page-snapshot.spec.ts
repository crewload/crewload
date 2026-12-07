import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  PRODUCT_BASELINES_DIR,
  PRODUCT_PROVENANCE_FILE,
  PRODUCT_SHOTS,
  PRODUCT_STATES,
  PRODUCT_THEMES,
  PRODUCT_WIDTH,
  productShotName,
  type ProductProvenance,
} from './baselines.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand } from './server.js';

// G1 (card N3, slice c, part 2V-4c): the page the product serves, compared pixel by pixel with its own baseline, in the states `default`
// and `empty`, light and dark, at 1440. The suite only compares (a missing baseline is red); scripts/e2e-linux.sh --shoot-product runs this
// spec with --update-snapshots=all and the spec then writes PRODUCT-PROVENANCE.json beside the shots, with `approved: false`. The port in
// the header moves from run to run, so it is masked. The state `loading` is not shot (decision Q-4). Linux only: the container.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
// The data of PG-1: three folders, four sessions, one waiting.
const SESSIONS = { default: [agent('worker', 'busy', 1), agent('worker', 'busy', 2), agent('api', 'waiting', 3), agent('docs', 'idle', 4)], empty: [] };

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

// The page has read its first answer and shows the state, with its fonts.
async function ready(page: Page, state: (typeof PRODUCT_STATES)[number]): Promise<void> {
  if (state === 'default') {
    await expect(page.locator('#card').locator(SELECTORS.wideSvg).locator(SELECTORS.hub), 'a branch for each folder').toHaveCount(3, { timeout: POLL });
  } else {
    await expect(page.locator('#card').getByRole('heading', { name: 'No agents in sight' }), 'the title of the empty machine').toBeVisible({ timeout: POLL });
  }
  await expect(page.locator('[aria-busy]'), 'nothing is busy').toHaveCount(0);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const written: ProductProvenance['shots'] = [];

for (const state of PRODUCT_STATES) {
  for (const theme of PRODUCT_THEMES) {
    const name = productShotName(state, theme);
    test(`G1 @path:page-snapshot: ${state} ${theme} ${PRODUCT_WIDTH}: the page matches its baseline`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width: PRODUCT_WIDTH, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      // The notifier is on, as the accepted mock N-2 draws the switch (decision Q-2 of N3c); the first poll notifies nobody, so the log stays empty.
      stand = await startStand({ sessions: SESSIONS[state] });
      await page.goto(stand.url);
      await ready(page, state);
      await expect(page).toHaveScreenshot(['product', `${name}.png`], {
        fullPage: true,
        animations: 'disabled',
        scale: 'css',
        maxDiffPixelRatio: 0.02,
        mask: [page.locator('.cl-where')],
      });
      expect(stand.notifyLog(), 'nobody was notified for the first poll').toEqual([]);
      const file = `${name}-linux.png`;
      if (test.info().config.updateSnapshots === 'all') {
        written.push({ name, file, sha256: createHash('sha256').update(readFileSync(join(PRODUCT_BASELINES_DIR, file))).digest('hex') });
      }
    });
  }
}

// Only the mode that shoots writes the provenance, and only when every shot was written: a red shot leaves none.
test.afterAll(() => {
  if (written.length !== PRODUCT_SHOTS.length) return;
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
  const version = lock.packages['node_modules/@playwright/test']?.version ?? '';
  const provenance: ProductProvenance = {
    source: 'product',
    approved: false,
    playwright: { version, image: `mcr.microsoft.com/playwright:v${version}-noble` },
    shots: [...written].sort((a, b) => a.name.localeCompare(b.name)),
  };
  mkdirSync(PRODUCT_BASELINES_DIR, { recursive: true });
  writeFileSync(PRODUCT_PROVENANCE_FILE, `${JSON.stringify(provenance, null, 2)}\n`);
});
