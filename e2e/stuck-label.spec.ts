import { rmSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { tempDir } from '../test/helpers.js';
import { answer, journal, SENTINEL, stuckSessions, stuckWeb } from './journals.js';
import { SELECTORS } from './map-contract.js';
import { agent, runOnce, startStand, type Stand, type StandOptions } from './server.js';

// The label "spending, no edits" of card N6a (design L1-L11): a working session that edited no file for 10 minutes and still used tokens in the
// last 10 gets the mark `burning` (the sign `$`) on its leaf, its line in the legend and its count in the line of sums. The stands write the
// transcripts of Claude Code under their own HOME (e2e/journals.ts); every time is set from T, read when the test starts. Linux only: the container
// of scripts/e2e-linux.sh.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
const MIN = 60_000;
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };
const ZONE = { TZ: 'Asia/Kathmandu', LANG: 'en_US.UTF-8' };
const BURNING = `${SELECTORS.wideSvg} ${SELECTORS.leaf}[data-sw^="burning"]`;
const DRAWER = 'aside.cl-drawer:not([hidden])';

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
  const seen = [...errors];
  await stand?.stop();
  stand = undefined;
  if (home !== undefined) rmSync(home, { recursive: true, force: true });
  home = undefined;
  expect(seen, 'no error on the page').toEqual([]);
});

async function open(page: Page, options: StandOptions, folders: number): Promise<Stand> {
  stand = await startStand({ ...options, env: { ...NO_NOTIFY, ...ZONE, ...options.env } });
  await page.goto(stand.url);
  await expect(page.locator(`${SELECTORS.wideSvg} ${SELECTORS.hub}`)).toHaveCount(folders, { timeout: POLL });
  return stand;
}

const branch = (page: Page, name: string): Locator => page.locator(`${SELECTORS.wideSvg} g.br[aria-label="Folder ${name}"]`);
const leavesOf = (page: Page, name: string): Locator => branch(page, name).locator(SELECTORS.leaf);

// A session that works since `start` before T and answered with tools that are not edits at the given times before T.
function busy(name: string, n: number, t: number, start: number, answers: number[] = [MIN]): Record<string, unknown> {
  if (answers.length > 0) {
    journal(home!, `-work-${name}`, `e2e-${n}`, answers.map((ago, i) => answer({ at: t - ago, id: `msg-${n}-${i}`, usage: { input: 1_000, output: 500, cacheRead: 2_000 }, blocks: [{ tool: 'Bash' }] })));
  }
  return { ...agent(name, 'busy', n), startedAt: t - start };
}

// The words of an element without what is hidden from assistive technology (the sign `$` of the label is a picture).
const spoken = (locator: Locator): Promise<string> =>
  locator.evaluate((el) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  });

// The stand of L1 (e2e/journals.ts: `web` spends with no edit for 14 minutes, `api` works with no transcript) and, for the order of the sums, a
// session that waits and one that failed, neither with a transcript.
async function openStuck(page: Page, extra = true): Promise<number> {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  const sessions = [...stuckSessions(t), ...(extra ? [agent('ask', 'waiting', 3), { ...agent('bad', 'busy', 4), state: 'failed' }] : [])];
  await open(page, { home, sessions }, sessions.length);
  return t;
}

test('L1 @path:stuck-label: the session that spends with no edit has the mark burning on its leaf, the words of its tip and aria, its count in the sums after "waiting" and before "exited"', async ({ page }) => {
  await openStuck(page);
  await expect(page.locator(BURNING), 'one leaf has the mark of the label').toHaveCount(1);
  await expect(leavesOf(page, 'web'), 'it is the leaf of web').toHaveAttribute('data-sw', /^burning /);
  await expect(leavesOf(page, 'api'), 'api works and has no transcript').toHaveAttribute('data-sw', /^working /);
  await expect(leavesOf(page, 'web')).toHaveAttribute('data-tip', 'Claude Code|Spending, no edits|web');
  await expect(leavesOf(page, 'web')).toHaveAttribute('aria-label', 'Claude Code session in web: Spending, no edits. Opens session card.');
  await expect(leavesOf(page, 'api')).toHaveAttribute('aria-label', /Opens session card\.$/);
  await expect(page.locator(`${BURNING} .m-glyph`), 'the sign of the mark on the leaf').toHaveText('$');
  const sums = page.locator('.cl-sumline .tfu-badge');
  const said = await sums.evaluateAll((badges) => badges.map((b) => {
    const copy = b.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return [(copy.textContent ?? '').trim(), b.getAttribute('data-tone')];
  }));
  expect(said, 'the label is counted on its own, after "waiting" and before "exited", in the tone fail; "working" is api only').toEqual([
    ['4 sessions', 'neutral'], ['1 working', 'ok'], ['1 waiting for you', 'warn'], ['1 spending, no edits', 'fail'], ['1 exited with an error', 'fail'],
  ]);
  // `$` is never a word of the page: it is the glyph of a mark, either in a picture hidden from the reader (the sums, the legend, the badge of
  // the card) or in a leaf, a button whose name is its own `aria-label` (and that label and its tip carry no `$`).
  const signs = await page.evaluate(() => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node.textContent ?? '').includes('$') || node.parentElement?.closest('script, style')) continue;
      const el = node.parentElement!;
      const leaf = el.closest('.lf[role="button"][aria-label]');
      out.push(el.closest('svg[aria-hidden="true"]') ? 'hidden'
        : leaf && el.matches('text.m-glyph') && !`${leaf.getAttribute('aria-label')}${leaf.getAttribute('data-tip')}`.includes('$') ? 'leaf'
          : `text: ${el.outerHTML.slice(0, 120)}`);
    }
    return out;
  });
  expect(signs.filter((s) => s.startsWith('text:')), '`$` only as the glyph of a mark').toEqual([]);
  expect(signs, 'the glyph is on the leaf and in the sums').toEqual(expect.arrayContaining(['leaf', 'hidden']));
});

test('L2 @path:stuck-label: the legend has the line "spending, no edits" with no such session on the map, in the order of the mock; its mark has the colour of the mark on the leaf', async ({ page }) => {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  const live = await open(page, { home, sessions: [agent('ops', 'busy', 3), agent('qa', 'busy', 4)] }, 2);
  const words = await page.locator('.cl-legend > span').evaluateAll((spans) => spans.map((span) => {
    const copy = span.cloneNode(true) as Element;
    copy.querySelectorAll('[aria-hidden="true"]').forEach((hidden) => hidden.remove());
    return (copy.textContent ?? '').trim();
  }));
  expect(words.slice(0, 7), 'the states in the order of the mock, "idle" last, then the one kind of agent').toEqual(
    ['working', 'waiting for you', 'spending, no edits', 'exited with an error', 'done', 'idle', 'Claude Code'],
  );
  await expect(page.locator(BURNING), 'no session spends with no edit').toHaveCount(0);
  live.setSessions(stuckSessions(t));
  await expect(page.locator(BURNING), 'the stand of L1 lights the leaf of web').toHaveCount(1, { timeout: POLL });
  const fills = await page.evaluate((burning) => {
    const item = document.querySelectorAll('.cl-legend > span')[2]; // the line of the label: the order is asserted above
    const fill = (el: Element | null | undefined): string | null => (el ? getComputedStyle(el).fill : null);
    return { legend: fill(item?.querySelector('svg.cl-leg .m-bad')), glyph: item?.querySelector('svg.cl-leg .m-glyph')?.textContent, leaf: fill(document.querySelector(`${burning} .m-bad`)) };
  }, BURNING);
  expect(fills.legend, 'the mark of the label in the legend has a colour').not.toMatch(/^(none|rgb\(0, 0, 0\))$/);
  expect(fills.legend, 'the colour of the same mark on the leaf').toBe(fills.leaf);
  expect(fills.glyph, 'the legend draws the sign of the mark').toBe('$');
});

test('L3 @path:stuck-label-off: no label after an edit 9 minutes ago, an edit of a subagent, a young session, no transcript, no tokens in the last 10 minutes, waiting, idle; the control has it', async ({ page }) => {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  const long = 20.5 * MIN;
  journal(home, '-work-a9', 'e2e-2', [
    answer({ at: t - 9 * MIN, id: 'msg-2a', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Write' }] }),
    answer({ at: t - MIN, id: 'msg-2b', usage: { input: 100, output: 100 } }),
  ]);
  journal(home, '-work-sub', 'e2e-3', [answer({ at: t - MIN, id: 'msg-3a', usage: { input: 100, output: 100 } })]);
  journal(home, '-work-sub', 'e2e-3', [answer({ at: t - 5 * MIN, id: 'msg-3b', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Edit' }] })], { subagent: 'a' });
  for (const [n, name] of [[6, 'hold'], [7, 'nap']] as const) journal(home, `-work-${name}`, `e2e-${n}`, [answer({ at: t - MIN, id: `msg-${n}`, usage: { input: 100, output: 100 } })]);
  const sessions = [
    stuckSessions(t)[0]!,
    { ...agent('a9', 'busy', 2), startedAt: t - long },
    { ...agent('sub', 'busy', 3), startedAt: t - long },
    busy('young', 4, t, 3 * MIN),
    busy('nojr', 5, t, long, []),
    busy('cold', 8, t, long, [12 * MIN]),
    { ...agent('hold', 'waiting', 6), startedAt: t - long },
    { ...agent('nap', 'idle', 7), startedAt: t - long },
  ];
  await open(page, { home, sessions }, sessions.length);
  await expect(page.locator(BURNING), 'the control lights').toHaveCount(1);
  await expect(leavesOf(page, 'web'), 'and it is the only one: web, the stand of L1').toHaveAttribute('data-sw', /^burning /);
});

test('L4 @path:stuck-label-off: each name of the set of edits is an edit, MultiEdit is not; an edit with no counters and an edit in the second line of its answer count', async ({ page }) => {
  const { EDIT_TOOLS } = (await import('../src/stuck.js').catch(() => ({}))) as { EDIT_TOOLS?: ReadonlySet<string> };
  expect(EDIT_TOOLS, 'the set of the names of the edit tools').toBeDefined();
  const t = Date.now();
  home = tempDir();
  const long = 20.5 * MIN;
  const tokens = (n: number): string => answer({ at: t - MIN, id: `msg-${n}-z`, usage: { input: 100, output: 100 } });
  const names = [...EDIT_TOOLS!];
  const sessions = names.map((tool, i) => {
    journal(home!, `-work-t${i}`, `e2e-${i + 1}`, [answer({ at: t - 5 * MIN, id: `msg-${i + 1}`, usage: { input: 100, output: 100 }, blocks: [{ tool }] }), tokens(i + 1)]);
    return { ...agent(`t${i}`, 'busy', i + 1), startedAt: t - long };
  });
  journal(home, '-work-multi', 'e2e-11', [answer({ at: t - 5 * MIN, id: 'msg-11', usage: { input: 100, output: 100 }, blocks: [{ tool: 'MultiEdit' }] }), tokens(11)]);
  journal(home, '-work-bare', 'e2e-12', [answer({ at: t - 5 * MIN, id: 'msg-12', usage: null, blocks: [{ tool: 'Edit' }] }), tokens(12)]);
  journal(home, '-work-second', 'e2e-13', [
    answer({ at: t - 5 * MIN, id: 'msg-13', req: 'req-13', usage: { input: 100, output: 100 }, blocks: [{ text: SENTINEL }] }),
    answer({ at: t - 5 * MIN, id: 'msg-13', req: 'req-13', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Edit' }] }),
    tokens(13),
  ]);
  sessions.push(...(['multi', 'bare', 'second'] as const).map((name, i) => ({ ...agent(name, 'busy', 11 + i), startedAt: t - long })));
  await open(page, { home, sessions }, sessions.length);
  await expect(page.locator(BURNING), 'one session has the label').toHaveCount(1);
  await expect(leavesOf(page, 'multi'), 'MultiEdit is not an edit of this version').toHaveAttribute('data-sw', /^burning /);
});

test('L5 @path:stuck-label: with no edit the minutes count from the start: the label and "· 25 min" on the card', async ({ page }) => {
  const t = Date.now();
  home = tempDir();
  await open(page, { home, sessions: [busy('web', 1, t, 25.5 * MIN)] }, 1);
  await expect(page.locator(BURNING), 'the session started 25 minutes ago and never edited').toHaveCount(1);
  await branch(page, 'web').locator(SELECTORS.hub).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  expect(await spoken(page.locator(`${DRAWER} .tfu-badge`)), 'the whole minutes since the start').toBe(`${STRINGS.stuckWord} · 25 min`);
});

test('L6 @path:stuck-label: a folded folder shows the leaf with the label and "+5"; a folder of one such session is active with a moving thread; the hub says the label', async ({ page }) => {
  const t = Date.now();
  home = tempDir();
  const long = 20.5 * MIN;
  const stuck = (name: string, n: number): Record<string, unknown> => busy(name, n, t, long);
  const sessions = [
    stuck('big', 11),
    ...[12, 13, 14, 15, 16].map((n) => busy('big', n, t, long, [])),
    stuck('solo', 21),
    stuck('pair', 31),
    busy('pair', 32, t, long, []),
  ];
  await open(page, { home, sessions }, 3);
  await expect(page.locator(BURNING), 'the three sessions with the label').toHaveCount(3);
  await expect(leavesOf(page, 'big'), 'the folded folder draws only the session that needs a person').toHaveCount(1);
  await expect(leavesOf(page, 'big')).toHaveAttribute('data-sw', /^burning /);
  await expect(page.locator(`${SELECTORS.wideSvg} .more`), 'the other five are the number').toHaveText('+5');
  const solo = await branch(page, 'solo').getAttribute('data-cl-branch');
  await expect(page.locator(`${SELECTORS.wideSvg} .thr.bead[data-b="${solo}"]`), 'the session with the label works: its thread moves, no beads').toHaveCount(0);
  const item = page.locator('.cl-blist li').filter({ has: page.locator('button', { hasText: /^solo$/ }) });
  await expect(item.locator('.sm'), 'and the folder counts it active').toHaveText('1 session · 1 active');
  await expect(item.locator('svg .f-ok'), 'the mark of the folder in the list is "working"').toHaveCount(1);
  await expect(item.locator('svg .s-bad'), 'not "failed", not the label').toHaveCount(0);
  await expect(branch(page, 'pair').locator(SELECTORS.hub)).toHaveAttribute('aria-label', 'Folder pair: 1 working · 1 spending, no edits. Arrow keys move between its sessions.');
});

test('L7 @path:stuck-label-off: two sessions with one id: the label only on the one the transcript is named after; the card of the second has no tokens', async ({ page }) => {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  const sessions = [stuckSessions(t)[0]!, { ...agent('dup', 'busy', 2), sessionId: 'e2e-1', startedAt: t - 20.5 * MIN }];
  await open(page, { home, sessions }, 2);
  await expect(page.locator(BURNING), 'one leaf has the label').toHaveCount(1);
  await expect(leavesOf(page, 'web')).toHaveAttribute('data-sw', /^burning /);
  await branch(page, 'dup').locator(SELECTORS.hub).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator(DRAWER), 'the card of the second session').toHaveAttribute('aria-label', `${STRINGS.cardAria}dup`);
  await expect(page.locator(`${DRAWER} dl.cl-dl dt`), 'no transcript is its own: no tokens').toHaveText([STRINGS.cardStarted]);
});

// Before the first script of the page: the frames of `/events` counted with their text, and a mark on the map the server drew (a redrawn map
// loses it); the method of e2e/page-live.spec.ts.
async function watchFrames(page: Page): Promise<void> {
  await page.addInitScript((root) => {
    const w = window as unknown as { __frames: number; __texts: string[] };
    w.__frames = 0;
    w.__texts = [];
    const Source = window.EventSource;
    window.EventSource = class extends Source {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        const drawn = document.querySelector(root) as unknown as { __mark?: number } | null;
        if (drawn) drawn.__mark = 1;
        this.addEventListener('message', (event) => {
          w.__frames += 1;
          w.__texts.push(String((event as MessageEvent).data));
        });
      }
    };
  }, SELECTORS.root);
}

const marks = (page: Page): Promise<{ frames: number; map: number | undefined; texts: string[] }> =>
  page.evaluate((root) => {
    const w = window as unknown as { __frames: number; __texts: string[] };
    return { frames: w.__frames, map: (document.querySelector(root) as unknown as { __mark?: number } | null)?.__mark, texts: w.__texts };
  }, SELECTORS.root);

test('L8a @path:stuck-label-live: the clock alone lights the label: an edit 9:45 before T is not yet 10 minutes old on the first frame, it is on a later one', async ({ page }) => {
  test.setTimeout(60_000);
  const t = Date.now();
  home = tempDir();
  journal(home, '-work-web', 'e2e-1', [
    answer({ at: t - 9.75 * MIN, id: 'msg-a', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Edit' }] }),
    answer({ at: t - MIN, id: 'msg-b', usage: { input: 100, output: 100 } }),
  ]);
  await open(page, { home, sessions: stuckSessions(t) }, 2);
  await expect(leavesOf(page, 'web'), 'the leaf of web is drawn').toHaveAttribute('data-sw', /^working /);
  await expect(page.locator(BURNING), 'no label on the first frame').toHaveCount(0);
  expect(Date.now() - t, 'read before the 10th minute after the edit').toBeLessThan(15_000);
  await expect(page.locator(BURNING), 'the clock alone makes the edit 10 minutes old').toHaveCount(1, { timeout: Math.max(1, t + 30_000 - Date.now()) });
});

test('L8b @path:stuck-label-live: a new answer with tokens does not redraw the map; a new edit puts the label out in the next frame', async ({ page }) => {
  test.setTimeout(60_000);
  await watchFrames(page);
  await openStuck(page, false);
  await expect(page.locator(BURNING)).toHaveCount(1);
  const before = await marks(page);
  expect(before.map, 'the map the server drew carries the mark').toBe(1);
  journal(home!, '-work-web', 'e2e-1', [answer({ at: Date.now(), id: 'msg-e', usage: { input: 1_000, output: 6_000 } })]);
  await expect.poll(async () => (await marks(page)).frames, { message: 'a frame of `/events` came with the new tokens', timeout: POLL }).toBeGreaterThan(before.frames);
  expect((await marks(page)).map, 'tokens alone do not redraw the map').toBe(1);
  await expect(page.locator(BURNING), 'the label stays').toHaveCount(1);
  journal(home!, '-work-web', 'e2e-1', [answer({ at: Date.now(), id: 'msg-f', usage: { input: 100, output: 100 }, blocks: [{ tool: 'Edit' }] })]);
  await expect(page.locator(BURNING), 'the edit puts the label out').toHaveCount(0, { timeout: POLL });
  await expect(leavesOf(page, 'web')).toHaveAttribute('data-sw', /^working /);
  expect((await marks(page)).map, 'the map was redrawn with the leaf in its new state').toBeUndefined();
});

test('L9 @path:stuck-label: no text of the transcripts and no raw id of a session in the page, in the frames or in what the process prints', async ({ page }) => {
  await watchFrames(page);
  await openStuck(page);
  await expect(page.locator(BURNING), 'the control lights on the same stand').toHaveCount(1);
  await expect.poll(async () => (await marks(page)).frames, { message: 'a frame of `/events` came', timeout: POLL }).toBeGreaterThan(0);
  const html = await page.content();
  const frames = (await marks(page)).texts.join('\n');
  expect(frames, 'the frames carry the label').toContain('"stuck":true');
  for (const [where, text] of [['the page', html], ['the frames', frames], ['the output of the process', `${stand!.stdout()}${stand!.stderr()}`]] as const) {
    expect(text, `${where}: no text, input, thought or folder of a transcript`).not.toContain(SENTINEL);
  }
  for (const [where, text] of [['the page', html], ['the frames', frames]] as const) expect(text, `${where}: no raw id of a session`).not.toContain('e2e-1');
});

test('L10 @path:stuck-label: the page with the label and its card asks nothing of any address but the one of the process', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await openStuck(page);
  await expect(page.locator(BURNING), 'the control lights').toHaveCount(1);
  await branch(page, 'web').locator(SELECTORS.hub).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator(DRAWER), 'the card of the label is open').toHaveAttribute('aria-label', `${STRINGS.cardAria}web`);
  const origin = new URL(stand!.url).origin;
  expect(origin, 'the process listens on the loopback').toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  expect(asked.length, 'the page asked its own address').toBeGreaterThan(0);
  expect(asked.filter((url) => new URL(url).origin !== origin), 'nothing else').toEqual([]);
});

test('L11: `crewload sessions --json` says the same bytes with or without the transcripts: the label is the page\'s, not the command\'s', async () => {
  const t = Date.now();
  home = tempDir();
  stuckWeb(home, t);
  const empty = tempDir();
  try {
    const run = (h: string): ReturnType<typeof runOnce> => runOnce({ home: h, sessions: stuckSessions(t), args: ['sessions', '--json'] });
    const bare = run(empty);
    const read = run(home);
    expect([bare.status, read.status], 'both runs end well').toEqual([0, 0]);
    expect(JSON.parse(bare.stdout), 'the two sessions of the stand').toHaveLength(2);
    expect(read.stdout, 'byte for byte the output with no transcript').toBe(bare.stdout);
    expect(read.stderr).toBe(bare.stderr);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
