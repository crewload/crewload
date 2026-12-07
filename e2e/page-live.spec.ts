import { createHash } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { SELECTORS } from './map-contract.js';
import { agent, startStand, type Stand } from './server.js';

// The page redraws the map when the data change (card N3, slice c, part 2V-3; design L1-L4, decision D9). Every frame of `/events` carries the
// card of the map and its key; the page puts the card in place of the old one only when the key is not the one it shows, then gives the new map
// the theme of the page and starts the scripts of the map on it (E8): the listeners of the document and the window stay the ones of the load,
// and the focus that sat on a node comes back to the node with the same `data-node-id` in the picture that is shown. The source is polled every
// 10 s, so a change shows within one poll. Linux only: the container of scripts/e2e-linux.sh.

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;
const POLL = 15_000; // the poll of 10 s and the time to read the answer
const NO_NOTIFY = { CREWLOAD_NOTIFY: '0' };

// The id of the node of a folder (D11): `f-` and the first 16 hex of the sha256 of its name.
const folder = (name: string): string => `f-${createHash('sha256').update(name).digest('hex').slice(0, 16)}`;
const node = (picture: 'wide' | 'compact', id: string): string => `svg.cl-art.${picture} [data-node-id="${id}"]`;

const BASE = [agent('worker', 'busy', 1), agent('api', 'waiting', 2)];
const MORE = [...BASE, agent('docs', 'busy', 3)];

let stand: Stand | undefined;
test.afterEach(async () => {
  await stand?.stop();
  stand = undefined;
});

interface Counted {
  __listeners: number;
  __frames: number;
}

// Counts, from before the first script of the page runs, the listeners put on the document or the window and the frames `/events` delivers. When
// the page opens the stream, before any frame can come, the map the server drew gets a mark (`__mark`): a map that is redrawn loses it.
async function open(page: Page, sessions: unknown[], viewport: { width: number; height: number } = DESKTOP): Promise<Stand> {
  const started = await startStand({ env: NO_NOTIFY, sessions });
  stand = started;
  await page.addInitScript(() => {
    const w = window as unknown as Counted;
    w.__listeners = 0;
    w.__frames = 0;
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, ...args: Parameters<typeof add>): void {
      if (this === document || this === window) w.__listeners += 1;
      add.apply(this, args);
    };
    const Source = window.EventSource;
    window.EventSource = class extends Source {
      constructor(url: string | URL, init?: EventSourceInit) {
        super(url, init);
        const drawn = document.querySelector('.cl-artmap') as unknown as { __mark?: number } | null;
        if (drawn) drawn.__mark = 1;
        add.call(this, 'message', () => (w.__frames += 1));
      }
    };
  });
  await page.setViewportSize(viewport);
  await page.goto(started.url);
  await expect(page.locator(SELECTORS.tip), 'the scripts of the load have started the map').toHaveCount(1);
  await expect.poll(() => counted(page, '__frames'), { message: 'the first frame of `/events` came' }).toBe(1);
  return started;
}

const counted = (page: Page, name: keyof Counted): Promise<number> => page.evaluate((key) => (window as unknown as Counted)[key], name);

// Waits until the map shows the folder (or no longer shows it): the proof that the page drew the new map.
async function redrawn(page: Page, name: string, present = true): Promise<void> {
  await expect(page.locator(node('wide', folder(name))), `the map was redrawn ${present ? 'with' : 'without'} the folder ${name}`).toHaveCount(present ? 1 : 0, { timeout: POLL });
}

// What has the focus: a node of a branch or a leaf, the id of the node it belongs to, the picture it sits in, and whether it is in the document.
const focused = (page: Page): Promise<{ hub: boolean; leaf: boolean; node: string | null; compact: boolean; connected: boolean; tag: string }> =>
  page.evaluate(() => {
    const a = document.activeElement;
    return {
      tag: a ? a.tagName.toLowerCase() : '',
      hub: !!a?.matches('.hubb'),
      leaf: !!a?.matches('.lf'),
      node: a?.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null,
      compact: !!a?.closest('svg.compact'),
      connected: !!a?.isConnected,
    };
  });

test('L1 @path:page-live: the same answer, and the same answer in another order, leave the map the page drew and bring no frame after the first', async ({ page }) => {
  test.setTimeout(60_000);
  const live = await open(page, BASE);
  live.setSessions([...BASE].reverse());
  const asked = live.calls();
  await expect.poll(() => live.calls(), { message: 'the source was asked twice more', timeout: 2 * POLL }).toBeGreaterThanOrEqual(asked + 2);
  await page.waitForTimeout(500);
  expect(await page.evaluate((root) => (document.querySelector(root) as unknown as { __mark?: number }).__mark, SELECTORS.root), 'the map is the element the server drew: the first frame and the later polls did not redraw it').toBe(1);
  expect(await counted(page, '__frames'), 'no frame after the first: the data did not change').toBe(1);
});

test('L2: a change of the data draws the new map without a reload, with one tip and one button «Whole map», and the new map answers the pointer and Escape', async ({ page }) => {
  test.setTimeout(60_000);
  const live = await open(page, BASE);
  let navigations = 0;
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) navigations += 1;
  });
  live.setSessions(MORE);
  await redrawn(page, 'docs');
  expect(navigations, 'the page was not reloaded').toBe(0);
  await expect(page.locator(SELECTORS.root), 'one map on the page').toHaveCount(1);
  await expect(page.locator(SELECTORS.tip), 'one tip, on the new map').toHaveCount(1);
  await expect(page.locator('.cl-zoomout'), 'one button «Whole map», on the new map').toHaveCount(1);
  const leaf = page.locator(SELECTORS.wideSvg).locator(SELECTORS.leaf).first();
  await expect(leaf.locator('.orb'), 'the leaf has no ring that circles it: its box stands still for the hover (Q-6)').toHaveCount(0);
  await leaf.hover();
  await expect(page.locator(SELECTORS.tip), 'the pointer on a leaf of the new map shows a tip').toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator(SELECTORS.tip), 'Escape hides the tip of the new map').toBeHidden();
});

test('L3: two redraws leave the listeners of the document and the window the ones of the load', async ({ page }) => {
  test.setTimeout(60_000);
  const live = await open(page, BASE);
  const afterLoad = await counted(page, '__listeners');
  live.setSessions(MORE);
  await redrawn(page, 'docs');
  live.setSessions(BASE);
  await redrawn(page, 'docs', false);
  expect(await counted(page, '__listeners'), 'no new listener on the document or the window').toBe(afterLoad);
});

const RETURNS = [
  { name: 'the node of a branch at 1440', viewport: DESKTOP, picture: 'wide', target: SELECTORS.hub },
  { name: 'a leaf at 1440', viewport: DESKTOP, picture: 'wide', target: SELECTORS.leaf },
  { name: 'the node of a branch at 390', viewport: PHONE, picture: 'compact', target: SELECTORS.hub },
] as const;

for (const row of RETURNS) {
  test(`L4 @path:page-keys-after-redraw: the focus on ${row.name} comes back to the same node of the picture that is shown when another folder comes`, async ({ page }) => {
    test.setTimeout(60_000);
    const live = await open(page, BASE, row.viewport);
    await page.locator(`svg.cl-art.${row.picture}`).locator(row.target).first().focus();
    const before = await focused(page);
    expect(before.node, 'the focus sits on a node of the map').not.toBeNull();
    expect(before.compact).toBe(row.picture === 'compact');
    live.setSessions(MORE);
    await redrawn(page, 'docs');
    expect(await focused(page), 'the same kind of element of the same node, in the same picture, in the new map').toEqual({ ...before, connected: true });
  });
}

test('L4 @path:page-keys-after-redraw: the focus on a folder that is gone leaves the page without an error, and the focus on the switch of the theme stays there', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const live = await open(page, MORE);
  await page.locator(node('wide', folder('docs'))).locator(SELECTORS.hub).focus();
  expect((await focused(page)).node).toBe(folder('docs'));
  live.setSessions(BASE);
  await redrawn(page, 'docs', false);
  expect((await focused(page)).node, 'no node of the gone folder has the focus').not.toBe(folder('docs'));
  expect(errors, 'no error on the page').toEqual([]);

  const toggle = page.locator('[data-theme-switch]');
  await toggle.focus();
  live.setSessions(MORE);
  await redrawn(page, 'docs');
  await expect(toggle, 'the redraw does not take the focus from the switch of the theme').toBeFocused();
  expect(errors, 'no error on the page').toEqual([]);
});
