import { rmSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { tempDir } from '../test/helpers.js';
import { answer, journal, SENTINEL, stuckSessions, stuckWeb } from './journals.js';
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

async function open(page: Page, options: StandOptions, folders: number, query = ''): Promise<Stand> {
  stand = await startStand({ ...options, env: { ...NO_NOTIFY, ...options.env } });
  await page.goto(`${stand.url}${query}`);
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

test('C2 + C13a @path:session-card-keyboard: Enter on a leaf opens its card with the focus on "×", Esc closes it and the focus comes back to the leaf, Space opens it too', async ({ page }) => {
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

test('C3 @path:session-card: "×" closes the card; a second leaf opened over the first leaves one card, the second one', async ({ page }) => {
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

test('C4 + C13c @path:session-card-panel: the button of each row of "Waiting for you" opens the card of its own session; "×" puts the focus back on that button', async ({ page }) => {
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
  await expect(shown(page).locator('p.t2.sm'), 'one line of the folder and the program, and no line for why the session waits').toHaveText(`ops · ${STRINGS.provider}`);
  const text = (await shown(page).textContent()) ?? '';
  for (const word of ['synthetic question', 'synthetic name']) expect(text, `the card does not say ${JSON.stringify(word)}`).not.toContain(word);
  await expect(closer(page)).toBeFocused();
  await closer(page).click();
  await expect(shown(page)).toHaveCount(0);
  expect(await focus(page), 'the focus comes back to the button that opened the card').toEqual({ card: key, where: 'panel' });
});

test('C13d @path:session-card-keyboard: Esc while the focus is outside the card closes it and leaves the focus where it is', async ({ page }) => {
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

test('C8 @path:session-card-live: the card of a session that leaves the frame closes, and the focus goes to the first stop of the map', async ({ page }) => {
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

test('C1 @path:session-card: a click of the mouse on a leaf opens its card: the label with its minutes and banner, the start in the zone of the machine, the tokens; another leaf opens its own', async ({ page }) => {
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
  await expect(banner.locator('.portal-banner__message'), 'the words of the founder, 08.12 (variant A, "seen"), letter for letter: STRINGS is not the source of the words it checks').toHaveText('No file edits seen for 14 min');
  await expect(banner.locator('.portal-banner__description'), 'the answers at T - 12:00 and T - 2:00, not the one at T - 16:00 before the edit').toHaveText(STRINGS.stuckBody('1.9M', '21k'));
  await expect(card).toContainText(STRINGS.escCloses);
  await clickLeaf(page, 'api');
  await expect(shown(page), 'one card is open').toHaveCount(1);
  await expect(shown(page), 'the card of the leaf of api').toHaveAttribute('aria-label', `${STRINGS.cardAria}api`);
  await expect(shown(page).locator('.tfu-badge')).toHaveText(STRINGS.stateWord.working);
});

// The token of the fill of the badge of each tone (packages/kit/styles/base.css:49-52).
const FILL = { ok: '--ok-soft', warn: '--warn-soft', fail: '--fail-soft', neutral: '--background-tertiary' } as const;
type Tone = keyof typeof FILL;

// The colour a token gives, read by the browser from the sheet of the kit (the probe of notify-switch.spec.ts:440-449), not a literal of the test;
// `theme`: in a box that carries the other theme, whose rules the sheet also has (`[data-theme="dark"]`, `[data-theme="light"]`).
const fill = (page: Page, token: string, theme?: string): Promise<string> =>
  page.evaluate(([name, other]) => {
    const box = document.createElement('div');
    if (other !== null) box.setAttribute('data-theme', other);
    const probe = document.createElement('div');
    probe.style.backgroundColor = `var(${name})`;
    box.appendChild(probe);
    document.body.appendChild(box);
    const color = getComputedStyle(probe).backgroundColor;
    box.remove();
    return color;
  }, [token, theme ?? null] as const);

// What the mock N-3 had and F2-A and decision Q-1 struck: no card may say it (word bounds: "Spending" is the label, not "Spend").
const STRUCK = [/\bbranch\b/i, /\bsub-?agents?\b/i, /\bAsks?\b/, /\bSpend\b/, /Last 3 actions/i, /≈/, /\$/];

// Eight folders, one session each (no fold): every kind of row the card draws. The starts are 20 min 5 s (3 min 5 s for `api`) before T, so the
// whole minutes hold 55 s; `web` is the stand of L1 and its card is read first (its minutes hold 30 s).
function everyKind(home: string, t: number): { sessions: Record<string, unknown>[]; cards: { name: string; tone: Tone; word: string; title?: string; started: string; tokens?: [string, string, string] }[] } {
  stuckWeb(home, t);
  journal(home, '-work-api', 'e2e-3', [answer({ at: t - MIN, id: 'msg-x', usage: { input: 1_000, output: 700, cacheRead: 4_000 } })]);
  // A transcript with no answer in it: a line of the person only, so the session has tokens, all zero.
  journal(home, '-work-log', 'e2e-5', [JSON.stringify({ type: 'user', timestamp: new Date(t - MIN).toISOString(), cwd: `/work/${SENTINEL}`, message: { role: 'user', content: SENTINEL } })]);
  const at = (session: Record<string, unknown>, ms: number): Record<string, unknown> => ({ ...session, startedAt: t - ms });
  const long = 20 * MIN + 5_000;
  const since = `${hhmm(t - long)} · 20 min`;
  return {
    sessions: [
      ...stuckSessions(t).slice(0, 1),
      at(agent('api', 'busy', 3), 3 * MIN + 5_000),
      at(agent('ops', 'busy', 4), long),
      at(agent('log', 'busy', 5), long),
      at(agent('hold', 'waiting', 6), long),
      at({ ...agent('bad', 'busy', 7), state: 'failed' }, long),
      at(agent('nap', 'idle', 8), long),
      at({ ...agent('fin', 'busy', 9), state: 'done' }, long),
    ],
    cards: [
      { name: 'web', tone: 'fail', word: `${STRINGS.stuckWord} · 14 min`, started: `${hhmm(t - 20.5 * MIN)} · 20 min`, tokens: ['2.3M', '24k', '2.2M'] },
      { name: 'api', tone: 'ok', word: STRINGS.stateWord.working, started: `${hhmm(t - 3 * MIN - 5_000)} · 3 min`, tokens: ['5k', '700', '4k'] },
      { name: 'ops', tone: 'ok', word: STRINGS.stateWord.working, started: since },
      { name: 'log', tone: 'ok', word: STRINGS.stateWord.working, started: since, tokens: ['0', '0', '0'] },
      { name: 'hold', tone: 'warn', word: STRINGS.stateWord.waiting, title: STRINGS.cardWaitingTitle, started: since },
      { name: 'bad', tone: 'fail', word: STRINGS.stateWord.failed, title: STRINGS.cardFailedTitle, started: hhmm(t - long) },
      { name: 'nap', tone: 'neutral', word: STRINGS.stateWord.idle, started: since },
      { name: 'fin', tone: 'neutral', word: STRINGS.stateWord.done, started: hhmm(t - long) },
    ],
  };
}

for (const [theme, other] of [['light', 'dark'], ['dark', 'light']] as const) {
  test(`C5 ${theme} @path:session-card-failed @path:session-card-no-journal: each kind of session has its card: the tone and the fill of the kit, the title, the banner and the rows it knows, nothing struck`, async ({ page }) => {
    test.setTimeout(60_000);
    const t = Date.now();
    home = tempDir();
    const { sessions, cards } = everyKind(home, t);
    await open(page, { home, env: ZONE, sessions }, cards.length, `?theme=${theme}`);
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    for (const { name, tone, word, title, started, tokens } of cards) {
      await toLeaf(page, name);
      const dd = tokens === undefined ? [started] : [started, STRINGS.tokensLine(...tokens)];
      await page.keyboard.press('Enter');
      const card = shown(page);
      await expect(card, `Enter opens the card of ${name}`).toHaveAttribute('aria-label', `${STRINGS.cardAria}${name}`);
      const badge = card.locator('.tfu-badge');
      await expect(badge, `the tone of ${name}`).toHaveAttribute('data-tone', tone);
      expect(await spoken(badge), `the word of ${name}`).toBe(word);
      const own = await fill(page, FILL[tone]);
      await expect(badge, `the fill of the badge of ${name} is ${FILL[tone]} of the ${theme} theme`).toHaveCSS('background-color', own);
      expect(own, `the ${other} theme gives ${FILL[tone]} another colour`).not.toBe(await fill(page, FILL[tone], other));
      if (title === undefined) await expect(card.locator('h2'), `no title on the card of ${name}`).toHaveCount(0);
      else await expect(card.locator('h2'), `the title of ${name}`).toHaveText(title);
      await expect(card.locator('.portal-banner--error'), `the banner only on the label`).toHaveCount(name === 'web' ? 1 : 0);
      await expect(card.locator('dl.cl-dl dt'), `the rows of ${name}`).toHaveText([STRINGS.cardStarted, STRINGS.cardTokens].slice(0, dd.length));
      await expect(card.locator('dl.cl-dl dd'), `the start and the tokens of ${name}`).toHaveText(dd);
      const words = await spoken(card);
      for (const struck of STRUCK) expect(words, `the card of ${name} does not say ${struck}`).not.toMatch(struck);
      await page.keyboard.press('Escape');
      await expect(shown(page)).toHaveCount(0);
    }
  });
}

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

test('C6 @path:session-card-live: a new answer in the transcript changes the tokens of the open card in the next frame; the card stays open with the focus on "×", the map is not redrawn, the page not reloaded', async ({ page }) => {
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

test('C7 @path:session-card-live: with no new data the minutes of the open card follow the clock, "· 14 min" then "· 15 min", and the card stays open', async ({ page }) => {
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

const mapMark = (page: Page): Promise<number | undefined> =>
  page.evaluate((root) => (document.querySelector(root) as unknown as { __mark?: number } | null)?.__mark, SELECTORS.root);

test('C9 @path:session-card-panel: a leaf the map got from a frame opens its card, and so does the button of a row the panel got from a frame', async ({ page }) => {
  await countFrames(page);
  const live = await open(page, { sessions: [agent('web', 'busy', 1), agent('qa', 'waiting', 2)] }, 2);
  expect(await mapMark(page), 'the map the server drew carries the mark').toBe(1);
  live.setSessions([agent('web', 'busy', 1), agent('api', 'busy', 3), agent('ops', 'waiting', 4)]);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`), 'the frame brings the folders api and ops').toHaveCount(3, { timeout: POLL });
  expect(await mapMark(page), 'the map was redrawn: its leaves are new elements').toBeUndefined();
  await expect(leafOf(page, 'api'), 'the new leaf opens a card (data-card)').toHaveCount(1);
  const rows = page.locator('#wf li');
  await expect(rows, 'the panel has the row of ops in place of qa').toHaveCount(1);
  await expect(rows.locator('b')).toHaveText('ops');
  // The hand of PG-9 holds the disc still 30 frames running; the redrawn map may still move, so the hand tries again until it is still.
  await expect(async () => clickLeaf(page, 'api')).toPass({ timeout: POLL });
  await expect(shown(page), 'the new leaf opens its card').toHaveAttribute('aria-label', `${STRINGS.cardAria}api`);
  await expect(shown(page)).toHaveAttribute('data-card-id', (await leafOf(page, 'api').getAttribute('data-card')) ?? '');
  await closer(page).click();
  await rows.locator('[data-card]').click();
  await expect(shown(page), 'the button of the new row opens the card of its session').toHaveAttribute('aria-label', `${STRINGS.cardAria}ops`);
  await expect(shown(page)).toHaveAttribute('data-card-id', (await leafOf(page, 'ops').getAttribute('data-card')) ?? '');
});

test('C10 @path:session-card: the names of the folders are text in the cards: the label and the line say them as they are, with no element and no script, before and after a frame', async ({ page }) => {
  // The names of W6 (e2e/waiting-first.spec.ts): a tag, the lines of a frame of the stream, quotes and an entity; `plain` is the control.
  const hostile = ['<img src=x onerror=window.__x=1>', 'a\n\nevent: x\ndata: 1', 'a"b\'c&amp;', 'plain'];
  const waiting = hostile.map((name, i) => agent(name, 'waiting', i + 1));
  const live = await open(page, { sessions: [...waiting, agent('calm', 'busy', 9)] }, 5);
  // Read exactly: `getAttribute` and `textContent`, not `toHaveText`, which folds the lines of a name into spaces.
  const cards = (): Promise<{ label: string | null; line: string | null; inside: number; elements: number }[]> =>
    page.locator(DRAWER).evaluateAll((all) => all.map((card) => {
      const line = card.querySelector('p.t2.sm');
      return { label: card.getAttribute('aria-label'), line: line?.textContent ?? null, inside: line?.children.length ?? -1, elements: card.querySelectorAll('*').length };
    }));
  // `calm` works at first: its card has no title, so it is left out of the count of elements until it waits too.
  const check = async (names: string[], when: string, busy?: string): Promise<void> => {
    const seen = (await cards()).filter((card) => card.label !== `${STRINGS.cardAria}${busy}`);
    expect(seen.map((card) => card.label).sort(), `${when}: each card is labelled with its name as it is`).toEqual(names.map((name) => `${STRINGS.cardAria}${name}`).sort());
    expect(seen.map((card) => card.line).sort(), `${when}: the line of each card says the name as it is`).toEqual(names.map((name) => `${name} · ${STRINGS.provider}`).sort());
    expect(seen.every((card) => card.inside === 0), `${when}: no element in the line of the name`).toBe(true);
    expect(new Set(seen.map((card) => card.elements)).size, `${when}: every card of a waiting session has as many elements as the card of plain`).toBe(1);
    await expect(page.locator('img'), `${when}: no image on the page`).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x), `${when}: no script ran`).toBeUndefined();
  };
  await check(hostile, 'the page the server drew', 'calm');
  const buttons = page.locator('#wf li [data-card]');
  await expect(buttons).toHaveCount(hostile.length);
  const opened: string[] = [];
  for (let i = 0; i < hostile.length; i += 1) {
    await buttons.nth(i).click();
    opened.push((await shown(page).getAttribute('aria-label')) ?? '');
    await closer(page).click();
    await expect(shown(page)).toHaveCount(0);
  }
  expect(opened.sort(), 'each button opens the card of its own name').toEqual(hostile.map((name) => `${STRINGS.cardAria}${name}`).sort());
  // One more session begins to wait: the cards come again in a frame of `/events`.
  live.setSessions([...waiting, agent('calm', 'waiting', 9)]);
  await expect(buttons, 'the frame brings the row of calm').toHaveCount(hostile.length + 1, { timeout: POLL });
  await check([...hostile, 'calm'], 'after a frame');
});

// A finger on the middle of an element in the screen. The zoom put the leaf above the screen (y -76 at 390 x 844), and `locator.tap()` then waited
// 30 s on "element is not stable" (08.12). So, while the zoom may still be moving it, the element is scrolled to the middle each time it is out of
// the screen, and the finger touches once its box stands in the screen two reads running.
async function touch(page: Page, target: Locator): Promise<void> {
  let last = '';
  await expect.poll(async () => {
    const box = await target.boundingBox();
    const inside = box !== null && box.y >= 0 && box.y + box.height <= 844;
    if (!inside) await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const now = JSON.stringify(box);
    const still = inside && now === last;
    last = now;
    return still;
  }, { message: 'the element stands still in the screen', intervals: [150], timeout: 10_000 }).toBe(true);
  const box = JSON.parse(last) as { x: number; y: number; width: number; height: number };
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('C11 @path:session-card-touch: on 390 x 844 the touch of the map opens the card: the folder zooms, the leaf shows its tip, the second touch opens the card, all of it in the screen, and "×" closes it', async ({ page }) => {
    await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
    const branch = page.locator(`${SELECTORS.compactSvg} g.br[aria-label="Folder web"]`);
    // On a phone the map stands under the panel, below the first screen: the person scrolls to it first.
    await branch.scrollIntoViewIfNeeded();
    // Before the zoom the hub and the leaves of the compact picture take no touch: the finger meets the branch at the place of the hub.
    const hub = await branch.locator(SELECTORS.hub).boundingBox();
    if (!hub) throw new Error('the hub of web has no box on the compact picture');
    await page.touchscreen.tap(hub.x + hub.width / 2, hub.y + hub.height / 2);
    await expect(page.locator(SELECTORS.zoomOut), 'the touch on the folder zooms onto it').toBeVisible();
    const leaf = branch.locator(`${SELECTORS.leaf}[data-card]`);
    await expect(leaf, 'the leaf of web opens a card (data-card)').toHaveCount(1);
    const key = (await leaf.getAttribute('data-card')) ?? '';
    // The finger aims at the hit disc of the leaf: the drawing of a working leaf moves, the disc stands still (the aim of `clickLeaf`).
    const disc = leaf.locator('.lhit');
    await touch(page, disc);
    await expect(page.locator(SELECTORS.tip), 'the first touch on the leaf shows its tip').toBeVisible();
    await expect(shown(page), 'and opens no card').toHaveCount(0);
    await touch(page, disc);
    const card = shown(page);
    await expect(card, 'the second touch on the same leaf opens its card').toHaveAttribute('data-card-id', key);
    await expect(card).toHaveCSS('position', 'fixed');
    await expect(card, 'the width of the mock: min(380px, 100vw - 32px)').toHaveCSS('width', '358px');
    const box = await card.boundingBox();
    if (!box) throw new Error('the card has no box');
    expect(box.x, 'the card starts in the screen').toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, 'and ends in it').toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(844);
    const close = await closer(page).boundingBox();
    if (!close) throw new Error('"×" has no box');
    expect(close.x >= box.x && close.x + close.width <= box.x + box.width && close.y >= box.y && close.y + close.height <= box.y + box.height, '"×" is inside the card').toBe(true);
    await closer(page).tap();
    await expect(shown(page), 'a touch on "×" closes the card').toHaveCount(0);
  });
});

test('C13b @path:session-card-keyboard: the card is open, a frame redraws the map, Esc closes the card and the focus goes to the new leaf with the same key', async ({ page }) => {
  await countFrames(page);
  const live = await open(page, { sessions: [agent('web', 'busy', 1), agent('api', 'busy', 2)] }, 2);
  const key = await toLeaf(page, 'web');
  await leafOf(page, 'web').evaluate((leaf) => ((leaf as unknown as { __old: number }).__old = 1));
  await page.keyboard.press('Enter');
  await expect(closer(page)).toBeFocused();
  live.setSessions([agent('web', 'busy', 1), agent('api', 'busy', 2), agent('ops', 'busy', 3)]);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`), 'the frame brings the folder ops').toHaveCount(3, { timeout: POLL });
  expect(await mapMark(page), 'the map was redrawn').toBeUndefined();
  await expect(shown(page), 'the card of web is still open').toHaveAttribute('data-card-id', key);
  await expect(closer(page), 'with the focus on "×"').toBeFocused();
  await page.keyboard.press('Escape');
  await expect(shown(page), 'Esc closes the card').toHaveCount(0);
  expect(await focus(page), 'the focus goes to the leaf of web, which has the same key').toEqual({ card: key, where: 'map' });
  expect(await page.evaluate(() => {
    const el = document.activeElement as (Element & { __old?: number }) | null;
    return { connected: el?.isConnected ?? false, old: el?.__old };
  }), 'the leaf of the new map, not the one the redraw took away').toEqual({ connected: true, old: undefined });
});
