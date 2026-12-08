import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
import { tempDir } from '../test/helpers.js';
import { stuckSessions, stuckWeb } from './journals.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand } from './server.js';

// G1 (card N3, slice c, part 2V-4c): the page the product serves, compared pixel by pixel with its own baseline, in the states `default`,
// `empty` and (card N6a, C12) `stuck`, light and dark, at 1440. The suite only compares (a missing baseline is red); scripts/e2e-linux.sh --shoot-product runs this
// spec with --update-snapshots=all and the spec then writes PRODUCT-PROVENANCE.json beside the shots, with `approved: false`. The port in
// the header moves from run to run, so it is masked. The state `loading` is not shot (decision Q-4). Linux only: the container.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
// The data of PG-1: three folders, four sessions, one waiting.
const SESSIONS = { default: [agent('worker', 'busy', 1), agent('worker', 'busy', 2), agent('api', 'waiting', 3), agent('docs', 'idle', 4)], empty: [] };
// C12: the stand of L1 (e2e/journals.ts), its clock set 25 s ahead so that the minutes of the label ("14 min", "20 min") turn only 55 s after the
// test starts, not 30: the page needs its first poll, the fonts and the open card before the shot.
const AHEAD = 25_000;
const MINUTE_TURNS = 40_000; // the shot starts no later than this after T, else the minute may turn under it

let stand: Stand | undefined;
let home: string | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
  if (home !== undefined) rmSync(home, { recursive: true, force: true });
  home = undefined;
});

// The page has read its first answer and shows the state, with its fonts.
async function ready(page: Page, state: (typeof PRODUCT_STATES)[number]): Promise<void> {
  if (state === 'default') {
    await expect(page.locator('#card').locator(SELECTORS.wideSvg).locator(SELECTORS.hub), 'a branch for each folder').toHaveCount(3, { timeout: POLL });
  } else if (state === 'stuck') {
    await expect(page.locator('#card').locator(SELECTORS.wideSvg).locator(SELECTORS.hub), 'a branch for each folder').toHaveCount(2, { timeout: POLL });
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
      const begun = Date.now();
      if (state === 'stuck') {
        home = tempDir();
        stuckWeb(home, begun + AHEAD);
        stand = await startStand({ home, sessions: stuckSessions(begun + AHEAD) });
      } else {
        stand = await startStand({ sessions: SESSIONS[state] });
      }
      await page.goto(stand.url);
      await ready(page, state);
      const mask = [page.locator('.cl-where')];
      if (state === 'stuck') {
        // C12: the card of the session that spends with no edit, open as a person opens it with the keys (C2): the folder's hub, the arrow, Enter.
        await page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder web"] ${SELECTORS.hub}`).focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Enter');
        const card = page.locator('aside.cl-drawer:not([hidden])');
        await expect(card, 'one card is open').toHaveCount(1);
        await expect(card.locator('.tfu-badge'), 'the label is on the card').toContainText('14 min');
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        mask.push(card.locator('dl.cl-dl dd').first()); // the start is a time of the day, it moves with the clock
        expect(Date.now() - begun, 'the shot starts before the minute of the label turns').toBeLessThan(MINUTE_TURNS);
      }
      await expect(page).toHaveScreenshot(['product', `${name}.png`], {
        fullPage: true,
        animations: 'disabled',
        scale: 'css',
        maxDiffPixelRatio: 0.02,
        mask,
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
