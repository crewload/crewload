import { expect, test, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { readPackage } from '../test/helpers.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand } from './server.js';

// The place above the map when the source fails (card N3, slice c, part 3B; design PG-4, PG-5; decision F1-A of the founder and `stopped`
// of 06.12). Linux only: the container of scripts/e2e-linux.sh. The source is the stand-in of `claude`, switched by `setSource`; the
// notifier is off. The poll is every 10 s, and `timeout` waits 5 s more for the child, so a change reaches the page within about 10-25 s.
// The words come from src/strings.ts and are read inside each test, after the banner is seen: the first thing a test asks is the form.

const BANNER = '#src .portal-banner.portal-banner--error';
const REASONS = ['not-found', 'timeout', 'version-too-old', 'bad-output', 'stopped'] as const;
const SLOW = 25_000;
const SLOWER = 40_000; // `timeout`: the poll, then the 5 s the product gives the child
const BUGS_URL = (readPackage().bugs as { url: string }).url;
const text = (html: string): string => html.replace(/<[^>]+>/g, '');

test.setTimeout(150_000);

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

const mark = (page: Page): Promise<unknown> => page.evaluate(() => (window as unknown as { __mark?: number }).__mark);
const setMark = (page: Page): Promise<void> => page.evaluate(() => void ((window as unknown as { __mark: number }).__mark = 7));

for (const reason of REASONS) {
  test(`PG-4 @path:page-source-${reason}: the source fails with ${reason}: the banner comes above the map with its words and "Reload", and the map of the last good answer stays under it`, async ({ page }) => {
    stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('worker', 'busy', 1), agent('api', 'waiting', 2)] });
    await page.goto(stand.url);
    const leaves = await page.locator(SELECTORS.leaf).count();
    expect(leaves).toBeGreaterThan(0);
    await expect(page.locator(BANNER)).toHaveCount(0);
    stand.setSource(reason);
    await expect(page.locator(BANNER)).toBeVisible({ timeout: reason === 'timeout' ? SLOWER : SLOW });
    await expect(page.locator(BANNER)).toContainText(text(STRINGS.sourceTitle));
    await expect(page.locator(BANNER)).toContainText(text(STRINGS.sourceBody[reason]));
    await expect(page.locator(`${BANNER} [data-reload]`)).toHaveText(STRINGS.reload);
    // В11: the page drawn afresh while the source fails shows the banner over the map of the last good answer, not an empty one.
    await page.goto(stand.url);
    await expect(page.locator(BANNER)).toBeVisible();
    await expect(page.locator(SELECTORS.leaf)).toHaveCount(leaves);
    // A good answer again takes the banner away without a reload (after `timeout` too: the child that hung must not hold the source).
    stand.setSource('ok');
    await expect(page.locator(BANNER)).toHaveCount(0, { timeout: SLOWER });
  });
}

test('PG-4 @path:page-reload-button: the banner comes and goes without a reload; "Reload" reloads the page', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'waiting', 1)] });
  await page.goto(stand.url);
  await setMark(page);
  stand.setSource('not-found');
  await expect(page.locator(BANNER)).toBeVisible({ timeout: SLOW });
  expect(await mark(page)).toBe(7);
  stand.setSource('ok');
  await expect(page.locator(BANNER)).toHaveCount(0, { timeout: SLOW });
  expect(await mark(page)).toBe(7);
  stand.setSource('not-found');
  await expect(page.locator(BANNER)).toBeVisible({ timeout: SLOW });
  expect(await mark(page)).toBe(7);
  const loaded = page.waitForEvent('load');
  await page.locator(`${BANNER} [data-reload]`).click();
  await loaded;
  expect(await mark(page)).toBeUndefined();
  await expect(page.locator(BANNER)).toBeVisible();
});

test('PG-5 @path:page-unknown-format: a session in a state Crewload does not know, and an answer in a format it does not understand, both give "Report this" to the issue form of package.json', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'busy', 1)] });
  await page.goto(stand.url);
  await expect(page.locator('#src a')).toHaveCount(0);
  // A record with none of the known fields is a session in the state `unknown`, not an error: the one link above the map, no banner.
  stand.setSessions([{ newKey: 1 }]);
  const lone = page.locator('#src > a');
  await expect(lone).toBeVisible({ timeout: SLOW });
  await expect(lone).toHaveText(STRINGS.reportThis);
  expect(await lone.getAttribute('href')).toBe(BUGS_URL);
  await expect(page.locator(BANNER)).toHaveCount(0);
  // Valid JSON that is not a list: the banner of `bad-output`, the link after its words.
  stand.setSource('bad-output');
  const inBanner = page.locator(`${BANNER} a`);
  await expect(inBanner).toBeVisible({ timeout: SLOW });
  await expect(inBanner).toHaveText(STRINGS.reportThis);
  expect(await inBanner.getAttribute('href')).toBe(BUGS_URL);
  await page.goto(stand.url);
  expect(await page.locator(`${BANNER} a`).getAttribute('href')).toBe(BUGS_URL);
  // A click on the theme switch: the theme script rewrites the kept links (`data-keep`) with `?theme`; the link to the issue form is not one of them.
  const before = await page.locator('html').getAttribute('data-theme');
  await page.locator('[data-theme-switch]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', before === 'dark' ? 'light' : 'dark');
  expect(await page.locator(`${BANNER} a`).getAttribute('href')).toBe(BUGS_URL);
});
