import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { agent, startStand, type Stand } from './server.js';

// The theme of the page and of the map (card N3, slice c, part 2V; design L5, decision D8: a change of the theme changes `data-theme` on
// `.cl-artmap` too). The theme script of the kit sets `data-theme` on <html> only, from the system, from `?theme=` or from a click on the
// switch of the header; the map draws its colours from its own `data-theme`, so the page must carry the value over to every `.cl-artmap`.
// What is checked here is the state once the page is loaded, and after a redraw of the map on new data: a paint before the page's script runs
// is not measured. Linux only: the container of scripts/e2e-linux.sh.

const MAP = '.cl-artmap';
const SWITCH = '[data-theme-switch]';

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

// The theme of <html> and the theme of every map on the page, read at once.
const themes = (page: Page): Promise<{ html: string | null; maps: (string | null)[] }> =>
  page.evaluate((sel) => ({
    html: document.documentElement.getAttribute('data-theme'),
    maps: Array.from(document.querySelectorAll(sel), (map) => map.getAttribute('data-theme')),
  }), MAP);

const SESSIONS = { busy: [agent('worker', 'busy', 1), agent('api', 'waiting', 2)], empty: [] } as const;

for (const [name, sessions] of Object.entries(SESSIONS)) {
  test(`L5 @path:page-theme: a dark system gives a dark page and a dark map from the load (${name} machine)`, async ({ page }) => {
    stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [...sessions] });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(stand.url);
    await expect(page.locator(MAP)).toHaveCount(1);
    expect(await themes(page)).toEqual({ html: 'dark', maps: ['dark'] });
  });
}

test('L5 @path:page-theme: a click on the switch turns the page and the map dark together, and a later change of the system no longer moves them', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [...SESSIONS.busy] });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(stand.url);
  expect(await themes(page)).toEqual({ html: 'light', maps: ['light'] });
  await page.locator(SWITCH).click();
  await expect(page.locator(MAP)).toHaveAttribute('data-theme', 'dark');
  expect(await themes(page)).toEqual({ html: 'dark', maps: ['dark'] });
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await themes(page)).toEqual({ html: 'dark', maps: ['dark'] });
});

test('L5 @path:page-theme: before a choice the page and the map follow the system as it changes', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [...SESSIONS.busy] });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(stand.url);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator(MAP)).toHaveAttribute('data-theme', 'dark');
  expect(await themes(page)).toEqual({ html: 'dark', maps: ['dark'] });
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator(MAP)).toHaveAttribute('data-theme', 'light');
  expect(await themes(page)).toEqual({ html: 'light', maps: ['light'] });
});

// The server draws every map light, the frame of a redraw too: the page gives the new map the theme of <html> before it is shown (part 2V-3).
test('L5 @path:page-theme: after the switch made the page dark, a redraw of the map on new data keeps the map dark', async ({ page }) => {
  test.setTimeout(60_000);
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [...SESSIONS.busy] });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(stand.url);
  await page.locator(SWITCH).click();
  await expect(page.locator(MAP)).toHaveAttribute('data-theme', 'dark');
  stand.setSessions([...SESSIONS.busy, agent('docs', 'busy', 3)]);
  const docs = `f-${createHash('sha256').update('docs').digest('hex').slice(0, 16)}`; // the id of the node of a folder (D11)
  await expect(page.locator(`svg.cl-art.wide [data-node-id="${docs}"]`), 'the map was redrawn with the new folder').toHaveCount(1, { timeout: 15_000 });
  expect(await themes(page)).toEqual({ html: 'dark', maps: ['dark'] });
});

// A guard, green before the change: the server draws the map light, so only a page that took the system instead of <html> would fail here.
test('L5 @path:page-theme: `?theme=light` on a dark system keeps the page and the map light', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [...SESSIONS.busy] });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${stand.url}?theme=light`);
  expect(await themes(page)).toEqual({ html: 'light', maps: ['light'] });
});
