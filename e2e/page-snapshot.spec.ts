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
  README_MAP_SHOT,
  productShotName,
  type ProductProvenance,
} from './baselines.js';
import { STRINGS } from '../src/strings.js';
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

// G1r (card N7, slice B): the picture of the README, `docs/map.png`. The default state, dark, 1440: from the top of the card of the map to the top of its
// legend, with the panel "Waiting for you" beside it. No header (its port moves, and its line "nothing is sent" is the README's own) and no legend (it
// draws the glyph of money). `--shoot-product -g readme-map` writes the baseline; `docs/map.png` is a copy of it (R18 compares them). The shot is not
// one of PRODUCT_SHOTS and writes no provenance. A map that changes makes this spec red until the picture is shot again and copied.
test(`G1r @path:readme-map: ${README_MAP_SHOT}: the picture of the README matches its baseline`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: PRODUCT_WIDTH, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  stand = await startStand({ sessions: SESSIONS.default });
  await page.goto(stand.url);
  await ready(page, 'default');
  // What the picture shows, before it is shot: three folders, the sums of the four sessions, one session that waits, no label of a session that spends with no edit.
  await expect(page.locator('.cl-sumline .tfu-badge'), 'the sums are the counts of the answer').toHaveText(['4 sessions', '2 working', '1 waiting for you']);
  await expect(page.locator('#wf .nav-badge'), 'the panel counts one').toHaveText('1');
  await expect(page.locator('#wf b'), 'the panel names the session that waits').toHaveText(['api']);
  const card = page.locator(`#card section[aria-label="${STRINGS.mapAria}"]`);
  const legend = card.locator(`[aria-label="${STRINGS.legendAria}"]`);
  await expect(legend, 'the legend closes the card').toHaveCount(1);
  const top = await card.boundingBox();
  const bottom = await legend.boundingBox();
  const where = await page.locator('.cl-where').boundingBox();
  if (top === null || bottom === null || where === null) throw new Error('the card, its legend or the header has no box');
  const clip = { x: 0, y: top.y, width: PRODUCT_WIDTH, height: bottom.y - top.y };
  expect(where.y + where.height, 'the header with the port is above the picture').toBeLessThanOrEqual(clip.y);
  // No text of the picture holds a sum of money, the second agent or the word of the label (a text node of the page or a <text> of the map, not a script or a style).
  const forbidden = new RegExp(`\\$|codex|${STRINGS.stuckWord}`, 'i').source;
  const seen = await page.evaluate(
    ({ source, area }) => {
      const re = new RegExp(source, 'i');
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const found: string[] = [];
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        const host = node.parentElement?.tagName;
        if (text.trim() === '' || host === 'SCRIPT' || host === 'STYLE' || !re.test(text)) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const box = range.getBoundingClientRect();
        if (box.width > 0 && box.height > 0 && box.bottom > area.y && box.top < area.y + area.height) found.push(text.trim());
      }
      return found;
    },
    { source: forbidden, area: clip },
  );
  expect(seen, 'nothing in the picture is a sum of money, the second agent or the label').toEqual([]);
  await expect(page).toHaveScreenshot(['product', `${README_MAP_SHOT}.png`], {
    fullPage: true,
    clip,
    animations: 'disabled',
    scale: 'css',
    maxDiffPixelRatio: 0.02,
  });
});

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
