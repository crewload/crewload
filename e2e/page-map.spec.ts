import { createServer, type Server } from 'node:net';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { FIRST_PORT } from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Source, type Stand, type StandOptions } from './server.js';

// The page of the map with sessions on it (card N3, slice c, part 2V-4b; design PG-1, PG-6, PG-7, PG-8): the page at 1440 and 390 in both
// themes, a folder folded into a number, names that break a tip, and the words no state of the page may say. Linux only: the container of
// scripts/e2e-linux.sh.

const POLL = 15_000; // the poll of 10 s and the time to read the answer
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };

let stand: Stand | undefined;
let held: Server | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
  await new Promise<void>((resolve) => (held ? held.close(() => resolve()) : resolve()));
  held = undefined;
});

async function open(page: Page, options: StandOptions): Promise<Stand> {
  stand = await startStand({ env: NO_NOTIFY, ...options });
  await page.goto(stand.url);
  return stand;
}

// The picture the viewport shows: the wide one at 1440, the compact one at 390.
const picture = (page: Page, width: number): Locator => page.locator(width > 600 ? SELECTORS.wideSvg : SELECTORS.compactSvg);

// The branch of the folder `name` in a picture: its group carries `aria-label` "Folder <name>", which the page reads back unescaped.
async function branch(svg: Locator, name: string): Promise<Locator> {
  const labels = await svg.locator('g.br').evaluateAll((groups) => groups.map((g) => g.getAttribute('aria-label')));
  const index = labels.indexOf(`Folder ${name}`);
  expect(index, `a branch for the folder ${JSON.stringify(name)}`).toBeGreaterThanOrEqual(0);
  return svg.locator('g.br').nth(index);
}

// PG-1: three folders, four sessions, one waiting (the panel has a row, so its place against the map means something).
const DEFAULT = [agent('worker', 'busy', 1), agent('worker', 'busy', 2), agent('api', 'waiting', 3), agent('docs', 'idle', 4)];

for (const [width, height, tag] of [[1440, 900, '@path:page-default'], [390, 844, '@path:page-compact']] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`PG-1 ${tag}: ${width} ${theme}: a branch per folder, the core and its counts, the sums, the printed port, the fonts of the package from the page's origin, the place of the panel, a coloured legend`, async ({ page }) => {
      test.setTimeout(60_000);
      // The first port of the product is taken before it starts, so the port it prints is not the first one: a header with a literal port shows the wrong one.
      // A neighbour's stand may hold the port already (two workers): the port is taken either way.
      // The holder answers nothing (the whoami of N3b meets silence: a foreign port) but reads what it is sent, or its close waits for the socket (decision Q-2 of N3b).
      held = createServer((socket) => socket.resume());
      const ours = await new Promise<boolean>((resolve, reject) => {
        held!.once('error', (error: Error) => ((error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? resolve(false) : reject(error)));
        held!.listen(FIRST_PORT, '127.0.0.1', () => resolve(true));
      });
      if (!ours) held = undefined;
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      const requests: string[] = [];
      page.on('request', (request) => requests.push(request.url()));
      const live = await open(page, { sessions: DEFAULT });
      const svg = picture(page, width);
      await expect(svg, 'the picture of this width is shown').toBeVisible();
      await expect(svg.locator(SELECTORS.hub), 'a branch for each folder').toHaveCount(3);
      if (width > 600) {
        await expect(svg, 'the core names the machine').toContainText(STRINGS.machine);
        await expect(svg, 'the core counts the sessions and the folders').toContainText('4 sessions · 3 folders');
      } else {
        // The compact picture has no words (packages/map/src/layers.ts: "`compact` without them"): it is named by its label, and the list under it names the folders.
        await expect(svg, 'the picture is named with its count').toHaveAttribute('aria-label', 'Map of 4 agent sessions');
        await expect(page.locator('.cl-blist'), 'the list under the picture is shown').toBeVisible();
        expect((await page.locator('.cl-blist .cl-lk').allTextContents()).sort(), 'the list names a folder per line').toEqual(['api', 'docs', 'worker']);
      }
      await expect(page.locator('.cl-sumline .tfu-badge'), 'the sums are the counts of the answer').toHaveText(['4 sessions', '2 working', '1 waiting for you']);
      expect(live.port, 'the product did not take the port held before it started').not.toBe(FIRST_PORT);
      await expect(page.locator('.cl-where'), 'the header names the port the product printed').toHaveText(`${STRINGS.headerWhere} · 127.0.0.1:${live.port}`);

      const faces = await page.evaluate(async () => {
        await document.fonts.load('600 16px Montserrat');
        await document.fonts.load('500 16px "JetBrains Mono"');
        return Array.from(document.fonts, (face) => `${face.family.replace(/"/g, '')} ${face.status}`);
      });
      expect(faces, 'the two faces of the package loaded').toEqual(expect.arrayContaining(['Montserrat loaded', 'JetBrains Mono loaded']));
      expect(requests.filter((url) => !url.startsWith(`http://127.0.0.1:${live.port}/`)), 'every request goes to the page\'s own origin').toEqual([]);

      const side = await page.locator('.cl-side').boundingBox();
      const card = await page.locator('#card').boundingBox();
      if (!side || !card) throw new Error('the panel or the card has no box');
      await expect(page.locator('#wf'), 'the panel has the waiting session').toContainText('api');
      if (width > 600) {
        expect(side.x, 'two columns: the panel stands right of the map').toBeGreaterThanOrEqual(card.x + card.width - 1);
      } else {
        expect(side.x, 'one column').toBeCloseTo(card.x, 0);
        expect(side.y + side.height, 'on a phone the panel stands above the map').toBeLessThanOrEqual(card.y + 1);
      }

      const fills = await page.evaluate(() => {
        const fill = (el: Element | null): string | null => (el ? getComputedStyle(el).fill : null);
        return { legend: fill(document.querySelector('.cl-legend svg.cl-leg .m-ok')), picture: fill(document.querySelector('svg.cl-art .lf .m-ok')) };
      });
      expect(fills.legend, 'the mark of «working» in the legend has a colour').not.toMatch(/^(none|rgb\(0, 0, 0\))$/);
      expect(fills.legend, 'the legend has the colour of the same mark in the picture').toBe(fills.picture);
    });
  }
}

test('PG-6 @path:page-many: eight folders, one of six sessions: its branch shows the one that needs you and the number of the rest; no sideways scroll on a phone', async ({ page }) => {
  test.setTimeout(60_000);
  const small = Array.from({ length: 7 }, (_, i) => agent(`folder-${i + 1}`, 'busy', i + 1));
  const big = [agent('big', 'waiting', 20), ...Array.from({ length: 5 }, (_, i) => agent('big', 'busy', 21 + i))];
  await open(page, { sessions: [...small, ...big] });
  const wide = picture(page, 1440);
  await expect(wide.locator(SELECTORS.hub), 'a branch for each of the eight folders').toHaveCount(8, { timeout: POLL });
  const folded = await branch(wide, 'big');
  await expect(folded.locator('.more text'), 'the five that do not need you are a number').toHaveText('+5');
  await expect(folded.locator(SELECTORS.leaf), 'the one that waits is a leaf').toHaveCount(1);
  await expect(wide.locator('.more'), 'no other folder is folded').toHaveCount(1);
  await expect(page.locator('#card'), 'the sentence of the fold').toContainText(STRINGS.foldNote(4));
  await page.setViewportSize({ width: 390, height: 844 });
  const compact = picture(page, 390);
  await expect(compact).toBeVisible();
  await expect((await branch(compact, 'big')).locator('.more text'), 'the number on the phone too').toHaveText('+5');
  const scroll = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(scroll.width, 'no sideways scroll at 390').toBeLessThanOrEqual(scroll.client);
});

// The scene of PG-7 and PG-9: six folders, a working session in each, named to break a tip or a tag.
// `x%7Cy` holds what the encoding writes for `|`, `%257C` what it writes for `%7C`: a `%` left as it is or a part decoded twice shows another name (Q-5).
const TIP_NAMES = ['<img src=x onerror=window.__x=1>', 'a\n\nevent: x\ndata: 1', 'a"b\'c&amp;', 'a|Working|zzz', 'x%7Cy', '%257C'];

test('PG-7: a name that holds the separator of a tip or a tag shows whole in the tip of its branch, and the tip of a leaf is three lines: the kind of agent, the state, the name whole', async ({ page }) => {
  test.setTimeout(90_000);
  // The words of the tips are the subject here, not the motion. With motion a ring circles every working leaf inside the group of the leaf
  // (`.orb`, `cl-orbit`), so the box of the leaf changes on almost every frame and Playwright's "stable" (the same box on two frames running)
  // is met only by chance; under reduce the ring is not drawn. The disc a hand aims at stands still: PG-9 (Q-6).
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const names = TIP_NAMES;
  await open(page, { sessions: names.map((name, i) => agent(name, 'busy', i + 1)) });
  const wide = picture(page, 1440);
  await expect(wide.locator(SELECTORS.hub)).toHaveCount(names.length, { timeout: POLL });
  const tip = page.locator(SELECTORS.tip);
  const head = (): Promise<string | null> => tip.locator(SELECTORS.tipHead).evaluate((b) => b.textContent);
  // The lines are read as text: toHaveText squeezes the spaces and the line breaks of a name.
  const lines = (): Promise<(string | null)[]> => tip.locator(SELECTORS.tipLines).evaluateAll((els) => els.map((e) => e.textContent));
  // The pointer leaves the map before each mark: the tip of the last one would stand over the next.
  const away = async (): Promise<void> => {
    await page.mouse.move(1, 1);
    await expect(tip, 'the tip goes when the pointer leaves the map').toBeHidden();
  };
  for (const name of names) {
    await away();
    await (await branch(wide, name)).locator(SELECTORS.hub).hover();
    await expect(tip, `the tip of the branch of ${JSON.stringify(name)}`).toBeVisible();
    await expect.poll(head, `the first line is the name of ${JSON.stringify(name)}, whole`).toBe(name);
    expect(await lines(), `the one other line of ${JSON.stringify(name)} is its sum`).toEqual(['1 working']);
    await away();
    await (await branch(wide, name)).locator(SELECTORS.leaf).hover();
    await expect.poll(head, `the tip of the leaf under ${JSON.stringify(name)}: the kind of agent`).toBe(STRINGS.provider);
    expect(await lines(), `then the word of its state and the name of its folder, whole`).toEqual([STRINGS.stateWord.working, name]);
  }
  await expect(page.locator('img'), 'no name became a tag').toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x), 'no name ran').toBeUndefined();
});

// What a frame shows of a leaf: the box of the disc a hand aims at, the `transform` of its branch, whether the tip is shown and whether the leaf is lit.
type Frame = { hit: string; transform: string | null; tipShown: boolean; lit: boolean };
const framesOf = (leaf: Locator, count: number): Promise<Frame[]> =>
  leaf.evaluate(
    (lf, [n, tipSelector]) =>
      new Promise<Frame[]>((resolve) => {
        const out: Frame[] = [];
        const step = (): void => {
          const r = lf.querySelector('.lhit')!.getBoundingClientRect();
          const tip = document.querySelector<HTMLElement>(tipSelector);
          out.push({ hit: `${r.x},${r.y},${r.width},${r.height}`, transform: lf.closest('[data-cl-branch]')!.getAttribute('transform'), tipShown: tip !== null && !tip.hidden, lit: lf.classList.contains('on') });
          if (out.length === n) resolve(out);
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [count, SELECTORS.tip] as const,
  );

test('PG-9 @path:page-leaf-pointer-motion: with motion on, a ring circling every leaf, a person\'s pointer brought to the still disc of a leaf gets the tip of that leaf, and the leaf stays lit under the pointer', async ({ page }) => {
  test.setTimeout(90_000);
  // The subject is a hand, not Playwright's `hover()`: no check of "stable" and no `force`; the tip of the leaf proves the pointer hit it (Q-6).
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page, { sessions: TIP_NAMES.map((name, i) => agent(name, 'busy', i + 1)) });
  await page.mouse.move(1, 1);
  const wide = picture(page, 1440);
  await expect(wide.locator(SELECTORS.hub)).toHaveCount(TIP_NAMES.length, { timeout: POLL });
  const tip = page.locator(SELECTORS.tip);
  const head = (): Promise<string | null> => tip.locator(SELECTORS.tipHead).evaluate((b) => b.textContent);
  const lines = (): Promise<(string | null)[]> => tip.locator(SELECTORS.tipLines).evaluateAll((els) => els.map((e) => e.textContent));
  for (const name of TIP_NAMES) {
    const orb = (await branch(wide, name)).locator(SELECTORS.leaf).locator('.orb');
    await expect(orb, `a ring belongs to the leaf under ${JSON.stringify(name)}: the worst case`).toHaveCount(1);
    expect(await orb.evaluate((el) => getComputedStyle(el).display), `the ring of the leaf under ${JSON.stringify(name)} is drawn`).toBe('inline');
  }
  for (const name of TIP_NAMES) {
    await page.mouse.move(1, 1);
    await expect(tip, 'the tip goes when the pointer leaves the map').toBeHidden();
    // The leaf by its own id: the pointer raises its branch (the groups after it move before it), so `g.br` at an index names another branch then.
    const id = await (await branch(wide, name)).locator(SELECTORS.leaf).getAttribute('data-lf');
    const leaf = wide.locator(`${SELECTORS.leaf}[data-lf="${id}"]`);
    const before = await framesOf(leaf, 30);
    expect(new Set(before.map((f) => f.hit)).size, `the disc of the leaf under ${JSON.stringify(name)} stands still 30 frames running`).toBe(1);
    const [x, y, w, h] = (before[0]?.hit ?? '').split(',').map(Number) as [number, number, number, number];
    await page.mouse.move(x + w / 2, y + h / 2);
    await expect.poll(head, `the pointer on the disc of the leaf under ${JSON.stringify(name)} shows the tip of the leaf: the kind of agent`).toBe(STRINGS.provider);
    expect(await lines(), `then the word of its state and the name of its folder, whole`).toEqual([STRINGS.stateWord.working, name]);
    const after = await framesOf(leaf, 60);
    expect(after.every((f) => f.tipShown), `the tip of the leaf under ${JSON.stringify(name)} stays 60 frames`).toBe(true);
    expect(after.every((f) => f.lit), `the leaf under ${JSON.stringify(name)} stays lit 60 frames`).toBe(true);
    expect([...new Set(after.map((f) => f.transform))], `the branch of ${JSON.stringify(name)} keeps its place under the pointer: the one transform it had before`).toEqual([before[0]?.transform ?? null]);
  }
});

// PG-8: each state of the page is first shown to be itself, then read whole: the text a person sees and every `aria-label`, `data-tip`, `title`.
// Card N6a (decision Q-2 D4 of the director): "session card" is a word of the product now, but only in the three phrases of the mock, and `$` is
// the glyph of the mark of the label "spending, no edits", allowed only inside a picture hidden from the reader (the legend has it always).
const FORBIDDEN = ['~/work', 'Windows', 'folder window', 'folder details', 'undefined', 'NaN', '[object'];
const CARD_PHRASES = /Opens session card\.|Open session card|Session card: /g;
const BANNER = '.portal-banner--error';

const STATES: { name: string; options: StandOptions; shown: (page: Page) => Promise<void> }[] = [
  { name: 'map', options: { sessions: DEFAULT }, shown: (page) => expect(page.locator(SELECTORS.wideSvg).locator(SELECTORS.hub)).toHaveCount(3) },
  {
    name: 'many',
    options: { sessions: [...Array.from({ length: 7 }, (_, i) => agent(`f${i}`, 'busy', i + 1)), ...Array.from({ length: 6 }, (_, i) => agent('big', i === 0 ? 'waiting' : 'busy', 20 + i))] },
    shown: (page) => expect(page.locator(SELECTORS.wideSvg).locator('.more')).toHaveCount(1),
  },
  { name: 'empty', options: { sessions: [] }, shown: (page) => expect(page.locator('#card .cl-artcore')).toHaveCount(1) },
  { name: 'loading', options: { sessions: DEFAULT, source: 'gate' }, shown: (page) => expect(page.locator('#card [aria-busy="true"]')).toHaveCount(1) },
  ...(['not-found', 'timeout', 'version-too-old', 'bad-output', 'stopped'] as const satisfies readonly Source[]).map((source) => ({
    name: `source ${source}`,
    options: { sessions: DEFAULT, source },
    shown: (page: Page) => expect(page.locator(BANNER)).toBeVisible({ timeout: POLL }),
  })),
  { name: 'unknown format', options: { sessions: [{ newKey: 1 }] }, shown: (page) => expect(page.getByRole('link', { name: 'Report this' })).toBeVisible({ timeout: POLL }) },
];

for (const state of STATES) {
  test(`PG-8: the page in the state «${state.name}» says no word of what this version does not do and nothing a program left unfilled`, async ({ page }) => {
    test.setTimeout(60_000);
    await open(page, state.options);
    await state.shown(page);
    const said = await page.evaluate(() => [
      document.body.innerText,
      ...Array.from(document.querySelectorAll('[aria-label], [data-tip], [title]'), (el) => ['aria-label', 'data-tip', 'title'].map((a) => el.getAttribute(a) ?? '').join('\n')),
    ].join('\n'));
    expect(said, 'the page said something').not.toBe('');
    expect(FORBIDDEN.filter((word) => said.includes(word)), 'no word of the list').toEqual([]);
    expect(said, 'no Codex').not.toMatch(/codex/i);
    expect(said.replace(CARD_PHRASES, ''), '"session card" only in the three phrases of the mock').not.toMatch(/session card/i);
    const read = await page.evaluate(() => {
      const body = document.body.cloneNode(true) as HTMLElement;
      body.querySelectorAll('[aria-hidden="true"], script, style').forEach((el) => el.remove());
      return [body.textContent ?? '', ...Array.from(body.querySelectorAll('[aria-label], [data-tip], [title]'), (el) => ['aria-label', 'data-tip', 'title'].map((a) => el.getAttribute(a) ?? '').join('\n'))].join('\n');
    });
    expect(read, '`$` only inside a picture hidden from the reader').not.toContain('$');
    // PG-8′ (card N3c): the one switch of the sound is the one of the panel, and only when the panel is drawn; none in the header.
    const panel = await page.locator('#wf section').count();
    await expect(page.locator('#wf .cl-switch[role=switch]'), 'the switch of the sound sits in the panel, when there is one').toHaveCount(panel === 0 ? 0 : 1);
    await expect(page.locator('.cl-switch'), 'no other switch of the sound on the page').toHaveCount(panel === 0 ? 0 : 1);
    await expect(page.locator('header .cl-switch'), 'none in the header').toHaveCount(0);
    await expect(page.locator('[data-theme-switch]'), 'the switch of the theme is there').toHaveCount(1);
  });
}
