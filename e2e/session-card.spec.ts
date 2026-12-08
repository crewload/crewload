import { rmSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { tempDir } from '../test/helpers.js';
import { answer, journal, stuckSessions, stuckWeb } from './journals.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand, type StandOptions } from './server.js';

// The session card of card N6a (design C2, C3, C4, C8, C13; decision Q-2 D5 of the director): the drawer each leaf of the map and each button of
// the panel opens, the keys and the "×" that close it, and where the focus goes then (WAI-ARIA APG Dialog: to the element that opened it, else
// to another element of the same work). The drawers are drawn by the server from the snapshot and the transcripts of the stand (e2e/journals.ts);
// C1, C6 and C7 read what the card of a session with the label says. Linux only: the container of scripts/e2e-linux.sh.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
const MIN = 60_000;
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };
// The zone of the stand is +05:45 (not a whole hour, not the UTC of the browser of the container): the card writes the time of the machine.
const ZONE = { TZ: 'Asia/Kathmandu', LANG: 'en_US.UTF-8' };
const DRAWER = 'aside.cl-drawer';

let stand: Stand | undefined;
let home: string | undefined;
let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
});
test.afterEach(async () => {
  // Read before the stand stops: the stream of the page then fails to reconnect to a closed port, and that error is not the page's.
  const seen = [...errors];
  await stand?.stop();
  stand = undefined;
  if (home !== undefined) rmSync(home, { recursive: true, force: true });
  home = undefined;
  expect(seen, 'no error on the page').toEqual([]);
});

async function open(page: Page, options: StandOptions, folders: number): Promise<Stand> {
  stand = await startStand({ ...options, env: { ...NO_NOTIFY, ...options.env } });
  await page.goto(stand.url);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`)).toHaveCount(folders, { timeout: POLL });
  return stand;
}

// The leaf of the only session of the folder `name` in the wide picture: its branch carries `aria-label` "Folder <name>".
function leafOf(page: Page, name: string): Locator {
  return page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder ${name}"] ${SELECTORS.leaf}[data-card]`);
}

// From the hub of the folder, the arrow moves to its first leaf (the roving tabindex of the map); the leaf has the focus then.
async function toLeaf(page: Page, name: string): Promise<string> {
  await page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder ${name}"] ${SELECTORS.hub}`).focus();
  await page.keyboard.press('ArrowRight');
  const leaf = leafOf(page, name);
  await expect(leaf, `the arrow puts the focus on the leaf of ${name}`).toBeFocused();
  return (await leaf.getAttribute('data-card')) ?? '';
}

const shown = (page: Page): Locator => page.locator(`${DRAWER}:not([hidden])`);
const closer = (page: Page): Locator => shown(page).locator('[data-close]');

// What has the focus, read once: the key it carries if any, and whether it sits in the drawers, the map or nowhere.
const focus = (page: Page): Promise<{ card: string | null; where: string }> =>
  page.evaluate(() => {
    const el = document.activeElement;
    const where = !el || el === document.body ? 'body' : el.closest('#cards') ? 'cards' : el.closest('#card') ? 'map' : el.closest('#wf') ? 'panel' : 'other';
    return { card: el?.getAttribute('data-card') ?? null, where };
  });

test('C2 + C13a: Enter on a leaf opens its card with the focus on "×", Esc closes it and the focus comes back to the leaf, Space opens it too', async ({ page }) => {
  await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  const key = await toLeaf(page, 'web');
  await expect(shown(page), 'no card is open before a key').toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(shown(page), 'Enter on the leaf opens one card').toHaveCount(1);
  await expect(shown(page)).toHaveAttribute('data-card-id', key);
  await expect(shown(page)).toHaveAttribute('aria-label', `${STRINGS.cardAria}web`);
  await expect(closer(page), 'the focus moves to "×" inside the card (APG)').toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shown(page), 'Esc closes the card').toHaveCount(0);
  expect(await focus(page), 'the focus comes back to the leaf that opened the card').toEqual({ card: key, where: 'map' });
  await page.keyboard.press(' ');
  await expect(shown(page), 'Space on the leaf opens the card').toHaveAttribute('data-card-id', key);
  await expect(closer(page)).toBeFocused();
  expect(await page.evaluate(() => window.scrollY), 'Space does not scroll the page').toBe(0);
});

test('C3: "×" closes the card; a second leaf opened over the first leaves one card, the second one', async ({ page }) => {
  await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  const web = await toLeaf(page, 'web');
  await page.keyboard.press('Enter');
  await closer(page).click();
  await expect(shown(page), '"×" closes the card').toHaveCount(0);
  expect(await focus(page), 'and the focus comes back to the leaf').toEqual({ card: web, where: 'map' });
  await page.keyboard.press('Enter');
  await expect(shown(page)).toHaveAttribute('data-card-id', web);
  const api = await toLeaf(page, 'api');
  await page.keyboard.press('Enter');
  await expect(shown(page), 'one card is open').toHaveCount(1);
  await expect(shown(page), 'the card of the second leaf').toHaveAttribute('data-card-id', api);
  expect(api).not.toBe(web);
});

test('C4 + C13c: the button of each row of "Waiting for you" opens the card of its own session; "×" puts the focus back on that button', async ({ page }) => {
  await open(page, { sessions: [agent('api', 'waiting', 1), agent('ops', 'waiting', 2)] }, 2);
  const buttons = page.locator('#wf li [data-card]');
  await expect(buttons, 'a button in each row').toHaveCount(2);
  await expect(buttons.first()).toHaveText(STRINGS.openCard);
  const row = page.locator('#wf li').filter({ has: page.locator('b', { hasText: /^ops$/ }) });
  await row.locator('[data-card]').click();
  await expect(shown(page), 'the button opens one card').toHaveCount(1);
  await expect(shown(page)).toHaveAttribute('aria-label', `${STRINGS.cardAria}ops`);
  const key = await leafOf(page, 'ops').getAttribute('data-card');
  await expect(shown(page), 'the card of the button is the card of the leaf of the same session').toHaveAttribute('data-card-id', key ?? '');
  await expect(shown(page).locator('.tfu-badge')).toHaveText(STRINGS.stateWord.waiting);
  await expect(shown(page).locator('h2')).toHaveText(STRINGS.cardWaitingTitle);
  const text = (await shown(page).textContent()) ?? '';
  for (const word of ['synthetic question', 'synthetic name']) expect(text, `the card does not say ${JSON.stringify(word)}`).not.toContain(word);
  await expect(closer(page)).toBeFocused();
  await closer(page).click();
  await expect(shown(page)).toHaveCount(0);
  expect(await focus(page), 'the focus comes back to the button that opened the card').toEqual({ card: key, where: 'panel' });
});

test('C13d: Esc while the focus is outside the card closes it and leaves the focus where it is', async ({ page }) => {
  await open(page, { sessions: [agent('api', 'waiting', 1)] }, 1);
  await page.locator('#wf li [data-card]').click();
  await expect(closer(page)).toBeFocused();
  // The drawer stands over the right column (`position: fixed`), so the click goes to the name in the header, above the drawer.
  await page.locator('.cl-wordmark').click();
  expect((await focus(page)).where, 'a click on the name in the header takes the focus out of the card').toBe('body');
  await page.keyboard.press('Escape');
  await expect(shown(page), 'Esc closes the card').toHaveCount(0);
  expect((await focus(page)).where, 'the focus did not move').toBe('body');
});

test('C8: the card of a session that leaves the frame closes, and the focus goes to the first stop of the map', async ({ page }) => {
  const live = await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  await toLeaf(page, 'api');
  await page.keyboard.press('Enter');
  await expect(closer(page)).toBeFocused();
  live.setSessions([agent('web', 'busy', 1)]);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`), 'the folder of the session left the map').toHaveCount(1, { timeout: POLL });
  await expect(shown(page), 'its card closed').toHaveCount(0);
  await expect(page.locator(DRAWER), 'and is gone from the page').toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => {
      const el = document.activeElement;
      return el !== null && el.matches('#card [tabindex="0"]') && el.getClientRects().length > 0;
    }), {
      message: 'the focus is on the first stop of Tab of the map, in the picture shown',
    })
    .toBe(true);
});

// The time of the day as the card must write it: 24 hours, in the zone of the stand, whatever the zone of the browser.
const hhmm = (ms: number): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: ZONE.TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(ms);

// The words of an element without what is hidden from assistive technology: the sign `$` of the label is a picture in an `aria-hidden` svg.
const spoken = (locator: Locator): Promise<string> =>
  locator.evaluate((el) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  });

// A stand whose HOME holds the transcripts of L1 (e2e/journals.ts): `web` spends with no edit for 14 minutes, `api` works and has none.
async function openStuck(page: Page): Promise<number> {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  await open(page, { home, env: ZONE, sessions: stuckSessions(t) }, 2);
  return t;
}

// The hand of PG-9 (e2e/page-map.spec.ts): the disc of the leaf measured 30 frames running, the pointer brought to its still centre and pressed.
// Not `locator.click()`: the pointer over a branch raises it, and only a hand that aims at the disc proves a person can hit it.
async function clickLeaf(page: Page, name: string): Promise<void> {
  const boxes = await leafOf(page, name).evaluate((lf) =>
    new Promise<string[]>((resolve) => {
      const out: string[] = [];
      const step = (): void => {
        const r = lf.querySelector('.lhit')!.getBoundingClientRect();
        out.push(`${r.x},${r.y},${r.width},${r.height}`);
        if (out.length === 30) resolve(out);
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }));
  expect(new Set(boxes).size, `the disc of the leaf of ${name} stands still 30 frames running`).toBe(1);
  const [x, y, w, h] = (boxes[0] ?? '').split(',').map(Number) as [number, number, number, number];
  await page.mouse.move(x + w / 2, y + h / 2);
  await page.mouse.down();
  await page.mouse.up();
}

test('C1: a click of the mouse on a leaf opens its card: the label with its minutes and banner, the start in the zone of the machine, the tokens; another leaf opens its own', async ({ page }) => {
  const t = await openStuck(page);
  await expect(leafOf(page, 'web'), 'the leaf of web opens a card (data-card)').toHaveCount(1);
  await clickLeaf(page, 'web');
  const card = shown(page);
  await expect(card, 'the click on the leaf opens one card').toHaveCount(1);
  await expect(card).toHaveAttribute('role', 'dialog');
  await expect(card).toHaveAttribute('aria-modal', 'false');
  await expect(card).toHaveAttribute('aria-label', `${STRINGS.cardAria}web`);
  await expect(closer(page), 'the focus moves to "×" inside the card').toBeFocused();
  const badge = card.locator('.tfu-badge');
  expect(await spoken(badge), 'the word of the label and the whole minutes since the edit at T - 14:30').toBe(`${STRINGS.stuckWord} · 14 min`);
  await expect(badge.locator('svg[aria-hidden="true"]'), 'the sign of the label is a picture before the word').toHaveText('$');
  await expect(badge).toHaveAttribute('data-tone', 'fail');
  await expect(card.locator('p.t2.sm')).toHaveText(`web · ${STRINGS.provider}`);
  await expect(card.locator('h2'), 'no title: the session neither waits nor failed').toHaveCount(0);
  await expect(card.locator('dl.cl-dl dt')).toHaveText([STRINGS.cardStarted, STRINGS.cardTokens]);
  await expect(card.locator('dl.cl-dl dd'), 'the start at T - 20:30 in Kathmandu and its whole minutes; the four answers of the transcript').toHaveText([
    `${hhmm(t - 20.5 * MIN)} · 20 min`,
    STRINGS.tokensLine('2.3M', '24k', '2.2M'),
  ]);
  const banner = card.locator('.portal-banner--error');
  await expect(banner, 'one banner, the one of the label').toHaveCount(1);
  await expect(banner.locator('.portal-banner__message')).toHaveText(STRINGS.stuckTitle('14 min'));
  await expect(banner.locator('.portal-banner__description'), 'the answers at T - 12:00 and T - 2:00, not the one at T - 16:00 before the edit').toHaveText(STRINGS.stuckBody('1.9M', '21k'));
  await expect(card).toContainText(STRINGS.escCloses);
  await clickLeaf(page, 'api');
  await expect(shown(page), 'one card is open').toHaveCount(1);
  await expect(shown(page), 'the card of the leaf of api').toHaveAttribute('aria-label', `${STRINGS.cardAria}api`);
  await expect(shown(page).locator('.tfu-badge')).toHaveText(STRINGS.stateWord.working);
});

// Before the first script of the page: the frames of `/events` counted, and a mark on the map the server drew, put when the page opens the stream
// (a redrawn map loses it); the method of e2e/page-live.spec.ts.
async function countFrames(page: Page): Promise<void> {
  await page.addInitScript((root) => {
    const w = window as unknown as { __frames: number };
    w.__frames = 0;
    const Source = window.EventSource;
    window.EventSource = class extends Source {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        const drawn = document.querySelector(root) as unknown as { __mark?: number } | null;
        if (drawn) drawn.__mark = 1;
        this.addEventListener('message', () => (w.__frames += 1));
      }
    };
  }, SELECTORS.root);
}

const marks = (page: Page): Promise<{ frames: number; map: number | undefined; alive: number | undefined }> =>
  page.evaluate((root) => {
    const w = window as unknown as { __frames: number; __alive?: number };
    return { frames: w.__frames, map: (document.querySelector(root) as unknown as { __mark?: number } | null)?.__mark, alive: w.__alive };
  }, SELECTORS.root);

test('C6: a new answer in the transcript changes the tokens of the open card in the next frame; the card stays open with the focus on "×", the map is not redrawn, the page not reloaded', async ({ page }) => {
  test.setTimeout(60_000);
  await countFrames(page);
  await openStuck(page);
  // Set after the load: a reload of the page would lose it.
  await page.evaluate(() => ((window as unknown as { __alive: number }).__alive = 1));
  await toLeaf(page, 'web');
  await page.keyboard.press('Enter');
  await expect(closer(page)).toBeFocused();
  const tokens = shown(page).locator('dl.cl-dl dd').nth(1);
  await expect(tokens).toHaveText(STRINGS.tokensLine('2.3M', '24k', '2.2M'));
  const before = await marks(page);
  journal(home!, '-work-web', 'e2e-1', [answer({ at: Date.now(), id: 'msg-e', usage: { input: 1_000, output: 6_000, cacheRead: 100_000 } })]);
  await expect(tokens, 'the next frame brings the tokens of the new answer').toHaveText(STRINGS.tokensLine('2.4M', '30k', '2.3M'), { timeout: POLL });
  await expect(shown(page), 'the card of web is still open').toHaveAttribute('aria-label', `${STRINGS.cardAria}web`);
  await expect(closer(page), 'the focus stays on "×"').toBeFocused();
  const after = await marks(page);
  expect(after.frames, 'the tokens came with a frame of `/events`').toBeGreaterThan(before.frames);
  expect(after.map, 'the map is the one the server drew: a frame of tokens does not redraw it').toBe(1);
  expect(after.alive, 'the page was not reloaded').toBe(1);
});

test('C7: with no new data the minutes of the open card follow the clock, "· 14 min" then "· 15 min", and the card stays open', async ({ page }) => {
  test.setTimeout(60_000);
  const t = Date.now();
  home = tempDir();
  // The edit at T - 14:45: the 15th minute comes 15 s after T, and the next poll (10 s) brings it with nothing new in the source.
  journal(home, '-work-web', 'e2e-1', [
    answer({ at: t - 14.75 * MIN, id: 'msg-a', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Write' }] }),
    answer({ at: t - MIN, id: 'msg-b', usage: { input: 100, output: 100 } }),
  ]);
  await open(page, { home, env: ZONE, sessions: stuckSessions(t) }, 2);
  await toLeaf(page, 'web');
  await page.keyboard.press('Enter');
  const badge = shown(page).locator('.tfu-badge');
  await expect(closer(page)).toBeFocused();
  expect(await spoken(badge), 'the first frame: 14 whole minutes since the edit').toBe(`${STRINGS.stuckWord} · 14 min`);
  expect(Date.now() - t, 'read before the 15th minute').toBeLessThan(15_000);
  await expect
    .poll(() => spoken(badge), { message: 'the clock alone makes it 15', timeout: Math.max(1, t + 30_000 - Date.now()) })
    .toBe(`${STRINGS.stuckWord} · 15 min`);
  await expect(shown(page), 'the card stays open').toHaveCount(1);
  await expect(closer(page), 'with the focus on "×"').toBeFocused();
});
