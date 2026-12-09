import { expect, test, type Page, type Route } from '@playwright/test';
import { agent, startStand, type Stand } from './server.js';

// The page "Waiting for you" of this machine against the product itself (card N3, slice b, design §5.3: W1-W7). Linux only: the
// container of scripts/e2e-linux.sh. The source is the stand-in of `claude`, the notifier is off (CREWLOAD_NOTIFY=0): these specs
// look at the page, not at the notification. The poll is every 10 s, so a change reaches the page within about 10-20 s.
// Only the form and the one line the criterion fixes (W3) are checked; the other words come from src/strings.ts.

const PANEL = 'section[aria-labelledby="wf-h"]';
const ROWS = `${PANEL} li`;
const EMPTY_LINE = 'Nobody is waiting. With Sound and notification on, you’ll hear a chime when an agent asks something.';
const SLOW = 25_000;

test.setTimeout(120_000);

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

// Everything the page asks for that is not the product itself is refused, and counted: the page "asks nothing from outside".
async function guarded(page: Page, origin: string): Promise<string[]> {
  const refused: string[] = [];
  await page.route('**/*', (route) => {
    const where = new URL(route.request().url());
    if (where.origin === origin) return route.continue();
    refused.push(route.request().url());
    return route.abort();
  });
  return refused;
}

const names = (page: Page): Promise<string[]> => page.locator(`${ROWS} b`).allTextContents();

test('W1 @path:waiting-first: of three sessions the one that waits is the one row of the panel, the counter says 1', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('worker', 'busy', 1), agent('resting', 'idle', 2), agent('api', 'waiting', 3)] });
  const refused = await guarded(page, new URL(stand.url).origin);
  for (const path of ['', 'waiting']) {
    await page.goto(`${stand.url}${path}`);
    await expect(page.locator('#wf-h')).toBeVisible();
    await expect(page.locator(ROWS)).toHaveCount(1);
    expect(await names(page)).toEqual(['api']);
    await expect(page.locator(`${PANEL} .nav-badge`)).toHaveText('1');
  }
  expect(refused).toEqual([]);
});

test('W2 a second session begins to wait: two rows without a reload, the one that waited longer first', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'waiting', 1), agent('portal-zz', 'busy', 2)] });
  await page.goto(stand.url);
  await expect(page.locator(ROWS)).toHaveCount(1);
  await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 7));
  stand.setSessions([agent('api', 'waiting', 1), agent('portal-zz', 'waiting', 2)]);
  await expect(page.locator(ROWS)).toHaveCount(2, { timeout: SLOW });
  expect(await names(page)).toEqual(['api', 'portal-zz']);
  await expect(page.locator(`${PANEL} .nav-badge`)).toHaveText('2');
  expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(7);
});

test('W3 @path:waiting-none: sessions are there and nobody waits: the line of the mock, byte for byte, the counter 0', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('worker', 'busy', 1), agent('resting', 'idle', 2)] });
  await page.goto(stand.url);
  await expect(page.locator('#wf-h')).toBeVisible();
  await expect(page.locator(ROWS)).toHaveCount(1);
  expect(await page.locator(ROWS).first().textContent()).toBe(EMPTY_LINE);
  await expect(page.locator(`${PANEL} .nav-badge`)).toHaveText('0');
});

test('W4 the answer becomes an empty list: the panel is gone without a reload (the mock N-1 empty)', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'waiting', 1)] });
  await page.goto(stand.url);
  await expect(page.locator('#wf-h')).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 7));
  stand.setSessions([]);
  await expect(page.locator('#wf-h')).toHaveCount(0, { timeout: SLOW });
  await expect(page.getByText(EMPTY_LINE)).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(7);
});

test('W5 @path:events-resync: a change that happens while the stream is held is shown when the stream is let go', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'waiting', 1), agent('portal-zz', 'busy', 2)] });
  let held: Route | undefined;
  await page.route('**/events', (route) => {
    held = route;
  });
  await page.goto(stand.url);
  await expect(page.locator(ROWS)).toHaveCount(1);
  stand.setSessions([agent('api', 'waiting', 1), agent('portal-zz', 'waiting', 2)]);
  // The page itself, asked again, already tells the new state; the open page does not know yet.
  // The row of the panel, not the name: the map of the page names every session, waiting or not, so the bare name was there before the change.
  await expect.poll(async () => (await page.request.get(stand!.url)).text(), { timeout: SLOW }).toContain('<b>portal-zz</b>');
  await expect(page.locator(ROWS)).toHaveCount(1);
  expect(held).toBeDefined();
  await held!.continue();
  await expect(page.locator(ROWS)).toHaveCount(2);
});

test('W6 the names of the folders are text: no tag, no script, no broken frame, before and after the stream', async ({ page }) => {
  const hostile = ['<img src=x onerror=window.__x=1>', 'a\n\nevent: x\ndata: 1', 'a"b\'c&amp;'];
  stand = await startStand({
    env: { CREWLOAD_NOTIFY: '0' },
    sessions: [...hostile.map((name, i) => agent(name, 'waiting', i + 1)), agent('calm', 'busy', 9)],
  });
  await page.goto(stand.url);
  await expect(page.locator(ROWS)).toHaveCount(3);
  const check = async (): Promise<void> => {
    expect((await names(page)).sort()).toEqual([...hostile].sort());
    await expect(page.locator('img')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
  };
  await check();
  // One more session begins to wait: a frame of the stream goes through the page, and the names are still text.
  stand.setSessions([...hostile.map((name, i) => agent(name, 'waiting', i + 1)), agent('calm', 'waiting', 9)]);
  await expect(page.locator(ROWS)).toHaveCount(4, { timeout: SLOW });
  expect((await names(page)).sort()).toEqual([...hostile, 'calm'].sort());
  await expect(page.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
});

test('W7 the panel is in the first screen of a phone: `/waiting` at 390 x 500', async ({ page }) => {
  stand = await startStand({ env: { CREWLOAD_NOTIFY: '0' }, sessions: [agent('api', 'waiting', 1)] });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.goto(`${stand.url}waiting`);
  await expect(page.locator('#wf-h')).toBeInViewport();
});
