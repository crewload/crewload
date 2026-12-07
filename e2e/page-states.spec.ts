import { expect, test, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand, type StandOptions } from './server.js';

// The states of the card of the map that are not a map (card N3, slice c, part 2V-4; design PG-2, PG-3): the machine with no session
// (the mock `n1-agent-map--empty.html`) and the page before the first poll ended (`n1-agent-map--loading.html`), with the words of the
// mock less those the founder struck (F2-A: Codex and spend; 06.12: "Sessions you sent to the background appear first."). Each state
// leaves the page without a reload when the answer comes. Linux only: the container of scripts/e2e-linux.sh.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };
const SESSIONS = [agent('worker', 'busy', 1), agent('api', 'waiting', 2)];

const EMPTY_TITLE = 'No agents in sight';
const EMPTY_LINE = 'Start claude in any terminal — Crewload finds them on its own.';
const EMPTY_HOW = 'How Crewload finds them';
const EMPTY_HOW_LINE = 'Claude Code: reads claude agents --json every few seconds.';
const LOADING_TITLE = 'Reading sessions…';
const LOADING_LINE = 'Claude Code — reading claude agents --json';

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

// Opens the page and collects the errors of its scripts and its navigations after the first.
async function open(page: Page, options: StandOptions): Promise<{ live: Stand; errors: string[]; navigations: () => number }> {
  const live = await startStand({ env: NO_NOTIFY, ...options });
  stand = live;
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  let navigations = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations += 1;
  });
  await page.goto(live.url);
  return { live, errors, navigations: () => navigations - 1 };
}

const card = (page: Page) => page.locator('#card');

// The card shows a map of the sessions: a branch for each folder, the line of sums, nothing of the two states.
async function mapShown(page: Page): Promise<void> {
  await expect(card(page).locator(SELECTORS.wideSvg).locator(SELECTORS.hub), 'a branch for each folder').toHaveCount(2, { timeout: POLL });
  await expect(card(page).locator('.cl-sumline'), 'the line of sums').toHaveCount(1);
  await expect(card(page), 'no word of the empty machine').not.toContainText(EMPTY_TITLE);
  await expect(card(page), 'no word of the reading').not.toContainText(LOADING_TITLE);
  await expect(page.locator('[aria-busy]'), 'nothing is busy').toHaveCount(0);
}

test('PG-2 @path:page-empty: a machine with no session shows the core, the words of the mock without Codex and spend, and no panel', async ({ page }) => {
  await open(page, { sessions: [] });
  await expect(card(page).locator('.cl-artcore'), 'the core of the map alone').toHaveCount(1);
  await expect(card(page).locator('.cl-artcore'), 'the words of the core').toContainText(`${STRINGS.machine}${STRINGS.noSessions}`);
  await expect(card(page).getByRole('heading', { name: EMPTY_TITLE }), 'the title of the empty machine').toBeVisible();
  await expect(card(page).getByText(EMPTY_LINE, { exact: true }), 'the sentence under the title').toBeVisible();
  const how = card(page).locator('details');
  await expect(how.locator('summary'), 'the closed help').toHaveText(EMPTY_HOW);
  await how.locator('summary').click();
  await expect(how.locator('li'), 'one way to find them: Claude Code').toHaveText([EMPTY_HOW_LINE]);
  await expect(card(page), 'no Codex, no spend').not.toContainText(/codex|spend|background/i);
  await expect(page.locator('[aria-busy]'), 'the page is not reading').toHaveCount(0);
  await expect(card(page).locator('.cl-sumline'), 'no line of sums').toHaveCount(0);
  await expect(page.locator('#wf'), 'no panel').toBeEmpty();
});

test('PG-2: the page open on a machine with no session draws the map without a reload when sessions come, with one tip and one button «Whole map»', async ({ page }) => {
  test.setTimeout(60_000);
  const { live, errors, navigations } = await open(page, { sessions: [] });
  await expect(card(page).getByRole('heading', { name: EMPTY_TITLE })).toBeVisible();
  live.setSessions(SESSIONS);
  await mapShown(page);
  expect(navigations(), 'the page was not reloaded').toBe(0);
  await expect(page.locator(SELECTORS.root), 'one map on the page').toHaveCount(1);
  await expect(page.locator(SELECTORS.tip), 'one tip, on the new map').toHaveCount(1);
  await expect(page.locator('.cl-zoomout'), 'one button «Whole map», on the new map').toHaveCount(1);
  const leaf = page.locator(SELECTORS.wideSvg).locator(SELECTORS.leaf).first();
  await expect(leaf.locator('.orb'), 'the leaf has no ring that circles it: its box stands still for the hover (Q-6)').toHaveCount(0);
  await leaf.hover();
  await expect(page.locator(SELECTORS.tip), 'the pointer on a leaf shows a tip').toBeVisible();
  expect(errors, 'no error in the scripts of the page').toEqual([]);
});

test('PG-3 @path:page-loading: before the first poll ends the card says it is reading and is busy; the answer brings the map without a reload', async ({ page }) => {
  test.setTimeout(60_000);
  // The stand-in of `claude` holds its answer: the product times it out at 5 s, so the spec lets it go well before.
  const { live, errors, navigations } = await open(page, { sessions: SESSIONS, source: 'gate' });
  const busy = card(page).locator('[aria-busy="true"]');
  await expect(busy, 'the card is busy').toHaveCount(1);
  await expect(busy.locator('.cl-artcore svg.cl-art'), 'the core reads the words of the reading').toHaveAttribute('aria-label', LOADING_TITLE);
  await expect(busy.locator('.cl-artcore svg.cl-art'), 'the sun breathes').toHaveClass(/\bbreathe\b/);
  await expect(busy.locator('li'), 'one source is read: Claude Code').toHaveText([LOADING_LINE]);
  await expect(card(page), 'no word of the empty machine while reading').not.toContainText(EMPTY_TITLE);
  await expect(card(page), 'no Codex').not.toContainText(/codex/i);
  await expect(page.locator('#wf'), 'no panel while reading').toBeEmpty();
  live.release();
  await mapShown(page);
  expect(navigations(), 'the page was not reloaded').toBe(0);
  expect(errors, 'no error in the scripts of the page').toEqual([]);
});
