import type { Page } from '@playwright/test';
import { ART_JS, WINDOW_JS } from '../packages/map/src/interact.js';
import { expect, test } from './fixtures.js';
import { SELECTORS } from './map-contract.js';

// E8 (D9 of N3): the page of the product swaps the map when the data change and starts the scripts of the map on the new one. The two scripts of
// the module are started again, either by a second run of their text (what a page without E8 would do: before E8 every run put its listeners on the
// document and the window once more) or by the starter they leave on the window, called with the element that holds the new map. Either way the
// listeners of the document and the window stay the ones of the load, a map that is already started is not started twice, and the focus that sat on
// a node of the old map comes back to the node with the same `data-node-id` in the picture that is shown (the wide one at 1440, the compact one at 390).
// The stand page is the one of map-behaviour.spec.ts; the fresh map is the markup the stand served, read again from the server, never the live tree
// (the scripts add the tip and the button «Whole map» to the live one).
const PAGE = '/default-dark.html';
const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

interface Counted {
  crewloadMap?: { window: (root: ParentNode) => void; picture: (root: ParentNode) => void };
  __listeners: number;
  __all: number;
}

// Counts the listeners put on the document or the window (`__listeners`) and on any target at all (`__all`), from before the first script of the page runs.
async function openCounted(page: Page, viewport: { width: number; height: number }): Promise<number> {
  await page.addInitScript(() => {
    const w = window as unknown as Counted;
    w.__listeners = 0;
    w.__all = 0;
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, ...args: Parameters<typeof add>): void {
      w.__all += 1;
      if (this === document || this === window) w.__listeners += 1;
      add.apply(this, args);
    };
  });
  await page.setViewportSize(viewport);
  await page.goto(PAGE);
  await expect(page.locator(SELECTORS.tip), 'the scripts of the load have started the map').toHaveCount(1);
  return listeners(page);
}

const listeners = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as Counted).__listeners);
const allListeners = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as Counted).__all);

// Runs the text of the two scripts again, window first, as the stand page holds them.
const runScriptsAgain = (page: Page): Promise<void> =>
  page.evaluate(([win, picture]) => {
    for (const text of [win, picture]) {
      const script = document.createElement('script');
      script.textContent = text;
      document.body.appendChild(script);
    }
  }, [WINDOW_JS, ART_JS] as const);

// Puts the map the stand served in place of the live one; `drop` takes the node with that id out of the fresh markup first.
async function swapMap(page: Page, drop?: string): Promise<void> {
  const html = await (await page.request.get(PAGE)).text();
  await page.evaluate(
    ({ html, drop, root }) => {
      const fresh = new DOMParser().parseFromString(html, 'text/html').querySelector(root);
      if (!fresh) throw new Error('the served page has no map');
      if (drop) fresh.querySelectorAll('[data-node-id]').forEach((n) => { if (n.getAttribute('data-node-id') === drop) n.remove(); });
      const live = document.querySelector(root);
      if (!live) throw new Error('the page has no map');
      live.replaceWith(document.importNode(fresh, true));
    },
    { html, drop, root: SELECTORS.root },
  );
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

test('a second run of the two scripts on the same map adds no tip, no button and no listener of the document, the window or any element (E8) @path:map-restart', async ({ page }) => {
  const afterLoad = await openCounted(page, DESKTOP);
  const allAfterLoad = await allListeners(page);
  await runScriptsAgain(page);
  await expect(page.locator(SELECTORS.tip), 'the map keeps one tip').toHaveCount(1);
  await expect(page.locator('.cl-zoomout'), 'the map keeps one button «Whole map»').toHaveCount(1);
  expect(await listeners(page), 'no new listener on the document or the window').toBe(afterLoad);
  expect(await allListeners(page), 'no new listener on any element: the branches and the windows of the map are started once').toBe(allAfterLoad);
});

test('two swaps of the map, started by a second run of the scripts and by the starter on the card, leave the listeners of the load, and the new map answers the pointer and Escape (E8) @path:map-restart', async ({ page }) => {
  const afterLoad = await openCounted(page, DESKTOP);
  await swapMap(page);
  await runScriptsAgain(page);
  await swapMap(page);
  await page.evaluate((card) => {
    const holder = document.querySelector(card);
    const starter = (window as unknown as Counted).crewloadMap;
    if (!holder || !starter) throw new Error('no card on the stand, or no starter on the window');
    starter.window(holder);
    starter.picture(holder);
  }, SELECTORS.card);
  expect(await listeners(page), 'the listeners of the document and the window are the ones of the load').toBe(afterLoad);
  await expect(page.locator(SELECTORS.tip), 'one tip, on the new map').toHaveCount(1);
  await expect(page.locator('.cl-zoomout'), 'one button «Whole map», on the new map').toHaveCount(1);

  const leaf = page.locator(SELECTORS.wideSvg).locator(SELECTORS.leaf).first();
  await leaf.hover();
  await expect(page.locator(SELECTORS.tip), 'the pointer on a leaf of the new map shows a tip').toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator(SELECTORS.tip), 'Escape on the document hides the tip of the new map').toBeHidden();
});

const RETURNS = [
  { name: 'the node of a branch at 1440', viewport: DESKTOP, picture: 'svg.cl-art.wide', target: SELECTORS.hub, compact: false },
  { name: 'the node of a branch at 390', viewport: PHONE, picture: 'svg.cl-art.compact', target: SELECTORS.hub, compact: true },
  { name: 'a leaf at 1440', viewport: DESKTOP, picture: 'svg.cl-art.wide', target: SELECTORS.leaf, compact: false },
] as const;

for (const row of RETURNS) {
  test(`the focus on ${row.name} comes back to the node with the same data-node-id in the picture that is shown, after the swap (E8) @path:map-restart`, async ({ page }) => {
    await openCounted(page, row.viewport);
    await page.locator(row.picture).locator(row.target).first().focus();
    const before = await focused(page);
    expect(before.node, 'the focus sits on a node of the map').not.toBeNull();
    expect(before.compact).toBe(row.compact);

    await swapMap(page);
    await runScriptsAgain(page);
    const after = await focused(page);
    expect(after, 'the same kind of element of the same node, in the same picture, in the new map').toEqual({ ...before, connected: true });
  });
}

test('a focus that left the map, by the focus or by a press beside it, stays where it went, and a node that is gone leaves the focus on the page without an error (E8) @path:map-restart', async ({ page }) => {
  await openCounted(page, DESKTOP);
  await page.evaluate(() => {
    const out = document.createElement('button');
    out.id = 'outside';
    out.textContent = 'outside';
    document.body.appendChild(out);
  });
  const hub = page.locator(SELECTORS.wideSvg).locator(SELECTORS.hub).first();
  await hub.focus();
  await page.locator('#outside').focus();
  await swapMap(page);
  await runScriptsAgain(page);
  expect((await focused(page)).tag, 'the focus stays on the button it went to').toBe('button');

  await hub.focus();
  const blank = await page.evaluate((root) => {
    for (const [x, y] of [[2, 2], [window.innerWidth - 2, 2], [2, window.innerHeight - 2], [window.innerWidth - 2, window.innerHeight - 2]] as const) {
      const hit = document.elementFromPoint(x, y);
      if (hit && !hit.closest(root) && !hit.closest('button')) return { x, y };
    }
    return null;
  }, SELECTORS.root);
  if (!blank) throw new Error('every corner of the viewport is over the map or a button');
  await page.mouse.click(blank.x, blank.y);
  expect((await focused(page)).tag, 'a press beside the map leaves the focus on the page').toBe('body');
  await swapMap(page);
  await runScriptsAgain(page);
  expect((await focused(page)).tag, 'the focus the press took away does not come back to the map').toBe('body');

  await hub.focus();
  const gone = (await focused(page)).node;
  if (!gone) throw new Error('the hub of the first branch belongs to no node');
  await swapMap(page, gone);
  await runScriptsAgain(page);
  const after = await focused(page);
  expect(after.tag, 'the node is gone: the focus stays on the page').toBe('body');
  await expect(page.locator(SELECTORS.tip), 'the new map is started').toHaveCount(1);
});
