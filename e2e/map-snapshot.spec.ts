import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { domTable } from './dom-table.js';
import { normalizeTables, type NodeIds } from './dom-normalize.js';
import { expect, test } from './fixtures.js';
import {
  FIXTURES_DIR,
  MOCK_PROVENANCE_FILE,
  MOCK_SHOTS,
  MOCK_WINDOW_SHOTS,
  PAGES_FILE,
  SELECTORS,
  mockShotName,
  mockWindowShotName,
  type MockProvenance,
  type MockShot,
  type PageRow,
} from './map-contract.js';

// S1, S1b, S1d (test-design A, slice 3b): the stand draws what the accepted mock draws. The mock was shot by `--shoot-mock`
// (e2e/__baselines__/mock); here the page of the stand for the same scene and theme opens at the same viewport, with the width of the
// picture taken from the box of that shot (?w=), and is compared three ways, in this order: the box (±0.5 px, so a missing leaf or another
// height is told before the pixels), the table of the DOM (the function of the shot, e2e/dom-table.ts, with the three named differences of
// e2e/dom-normalize.ts) and the pixels (a budget of 300 pixels at the colour threshold 0.02 for a picture, 100 at 0.2 for a window; see PICTURE_PIXELS).
// The window the mock opens on load leaves the box of the picture, so it has a shot of its own, compared by its place, its size and its pixels.
// The browser asks for the dark scheme in every test (the config): a light page that passes was drawn by the option of the caller, not by the browser.
const provenance = JSON.parse(readFileSync(resolve(MOCK_PROVENANCE_FILE), 'utf8')) as MockProvenance;
const pages = (JSON.parse(readFileSync(resolve(PAGES_FILE), 'utf8')) as { pages: PageRow[] }).pages;
const BOX_TOLERANCE = 0.5;
// The pixels are held by a count, not by a share of the picture: a share of 0.02 is about 8 000 pixels of a 946 x 418 picture, and the stand and the mock differ by
// a few dozen (measured 01.12, e2e/probe logs of the card N4, Q-2). So a mutant that changes the colour of the marks (V4: 825-1070 pixels on the pictures of 1440)
// or the colour of the stage in the light theme (V2: 789 to 11 425 on the light shots) passed under it. Two budgets, each with its own colour threshold:
//  - a picture: 300 pixels at the colour threshold 0.02. The noise of a clean stand at that threshold is 0-128 pixels (anti-aliasing of edges; budget x2.3); V2 is only
//    seen at that threshold: the stage token moves the colour by 13.5 (YIQ delta of pixelmatch, the allowed delta is 35215 x threshold squared: 14.1 at 0.02, 1408 at 0.2),
//    and what the thin threshold catches are the pixels where the stage colour is mixed with the other layers.
//  - a window: 100 pixels at the default threshold 0.2. The noise is 9-10 pixels (budget x10); at 0.02 the text of a window grows to 126-134 pixels of noise and no
//    mutant needs the thin threshold there.
// The two numbers hold on this machine (the Linux image under emulation); the shots of the mock were taken the same way, and the first run of the e2e job on CI
// (native amd64) is the one proof the noise is the same there. A red on a clean tree there is a question to the director with the number and the diff PNG, not a raise.
const PICTURE_PIXELS = { maxDiffPixels: 300, threshold: 0.02, animations: 'disabled', scale: 'css' } as const;
const WINDOW_PIXELS = { maxDiffPixels: 100, threshold: 0.2, animations: 'disabled', scale: 'css' } as const;

const pageOf = (shot: MockShot): string => {
  const row = pages.find((page) => page.name === `${shot.scene}-${shot.theme}`);
  if (!row) throw new Error(`${shot.scene}-${shot.theme}: no such page in ${PAGES_FILE}`);
  return `/${row.name}.html`;
};

// The ids the fixture of a page gives its nodes (S1d, second half): all of them, the root, and each small leaf under the name its `data-lf` has
// (`<leaf>-s<k>`, k = its place among the children of the leaf). Read from the fixture file, the one source the stand and the table of the mock share.
const nodeIdsOf = (shot: MockShot): NodeIds & { all: string[] } => {
  const row = pages.find((page) => page.name === `${shot.scene}-${shot.theme}`);
  if (!row) throw new Error(`${shot.scene}-${shot.theme}: no such page in ${PAGES_FILE}`);
  const { model } = JSON.parse(readFileSync(resolve(FIXTURES_DIR, `${row.fixture}.json`), 'utf8')) as { model: { nodes: { id: string; parent?: string }[] } };
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  const depth = (id: string): number => {
    const parent = byId.get(id)?.parent;
    return parent === undefined ? 1 : 1 + depth(parent);
  };
  const root = model.nodes.find((n) => n.parent === undefined);
  if (!root) throw new Error(`${row.fixture}: the fixture has no root`);
  const small: Record<string, string> = {};
  for (const n of model.nodes) {
    if (depth(n.id) !== 4 || n.parent === undefined) continue;
    small[`${n.parent}-s${model.nodes.filter((c) => c.parent === n.parent).findIndex((c) => c.id === n.id)}`] = n.id;
  }
  return { root: root.id, small, all: model.nodes.map((n) => n.id) };
};

// The raster of a picture depends on the fraction of its place on the page (the mock's picture started at y = 311.78, so its PNG is one pixel
// higher than the same picture on an integer row). The box is compared as the stand lays it out; then the card of the host is moved by the
// difference of the two fractions (`position: relative`, a layout offset, not a transform), so both rasters sit on the same grid and the pixels
// compared are those of the picture, not of the place the page gave it. The two annotations carry what was moved.
async function alignToFraction(page: Page, want: { x: number; y: number }): Promise<{ dx: number; dy: number }> {
  const box = await page.locator(SELECTORS.root).boundingBox();
  if (!box) throw new Error('the picture has no box');
  const fraction = (n: number): number => n - Math.floor(n);
  const gap = (a: number, b: number): number => {
    const d = fraction(a) - fraction(b);
    return d > 0.5 ? d - 1 : d <= -0.5 ? d + 1 : d;
  };
  const dx = gap(want.x, box.x);
  const dy = gap(want.y, box.y);
  await page.locator(SELECTORS.card).evaluate(
    (card, [left, top]) => {
      card.style.position = 'relative';
      card.style.left = `${left}px`;
      card.style.top = `${top}px`;
    },
    [dx, dy] as const,
  );
  return { dx, dy };
}

// S1 for `default` and `branch-window`, S1b for `many` and `empty`, S1d in every test; `default` at 390 is the compact picture.
const pathOf = (shot: MockShot): string => (shot.scene === 'default' && shot.viewport.width === 390 ? 'map-render-compact' : `map-render-${shot.scene}`);

for (const shot of MOCK_SHOTS) {
  const name = mockShotName(shot);
  const taken = provenance.shots.find((s) => s.name === name);
  test(`the ${shot.scene} page in the ${shot.theme} theme at ${shot.viewport.width} px is the picture of the mock: box, DOM and pixels @path:${pathOf(shot)}`, async ({ page }) => {
    if (!taken) throw new Error(`${name}: the provenance of the mock has no such shot`);
    await page.setViewportSize(shot.viewport);
    await page.goto(`${pageOf(shot)}?w=${taken.box.width}`);
    await page.evaluate(() => document.fonts.ready);
    const root = page.locator(SELECTORS.root);
    await expect(root).toHaveCount(1);

    const box = await root.boundingBox();
    if (!box) throw new Error(`${name}: the picture has no box`);
    expect(Math.abs(box.width - taken.box.width), `width ${box.width} against the box of the mock ${taken.box.width}`).toBeLessThanOrEqual(BOX_TOLERANCE);
    expect(Math.abs(box.height - taken.box.height), `height ${box.height} against the box of the mock ${taken.box.height}`).toBeLessThanOrEqual(BOX_TOLERANCE);

    // The table of the DOM does not depend on the theme or the viewport (S8d keeps one hash for every shot of a scene), so every shot of a scene
    // is compared with the one table of the scene, after the three named differences (e2e/dom-normalize.ts) and with their counts in the report.
    const rows = await page.evaluate(domTable, SELECTORS.root);
    const ids = nodeIdsOf(shot);
    const tables = normalizeTables(provenance.dom[shot.scene] ?? [], rows, ids);
    test.info().annotations.push({ type: 'dom-normalised', description: JSON.stringify(tables.counts) });
    expect(tables.stand, 'the table of the DOM against the mock').toEqual(tables.mock);
    // S1d, the second half: the ids the picture hands out are the ids of the fixture, each once (the wide drawing only: the compact one repeats them).
    const handed = await page.evaluate(
      (sel) => Array.from(document.querySelectorAll(sel)).map((el) => el.getAttribute('data-node-id') ?? ''),
      `${SELECTORS.root} svg.cl-art:not(.compact)[data-node-id], ${SELECTORS.root} svg.cl-art:not(.compact) [data-node-id]`,
    );
    expect(handed.sort(), 'the data-node-id of the wide drawing against the ids of the fixture').toEqual([...ids.all].sort());

    const moved = await alignToFraction(page, taken.origin);
    test.info().annotations.push({ type: 'fraction-moved', description: JSON.stringify(moved) });
    await expect(root).toHaveScreenshot(['mock', `${name}.png`], PICTURE_PIXELS);
  });
}

for (const shot of MOCK_WINDOW_SHOTS) {
  const name = mockWindowShotName(shot);
  const taken = provenance.windows.find((w) => w.name === name);
  const picture = provenance.shots.find((s) => s.name === mockShotName(shot));
  test(`the open window of the ${shot.scene} page in the ${shot.theme} theme is the window of the mock: id, place, size and pixels @path:map-render-branch-window`, async ({ page }) => {
    if (!taken || !picture) throw new Error(`${name}: the provenance of the mock has no such shot`);
    await page.setViewportSize(shot.viewport);
    await page.goto(`${pageOf(shot)}?w=${picture.box.width}`);
    await page.evaluate(() => document.fonts.ready);
    const open = page.locator(SELECTORS.openPop);
    await expect(open, 'the stand draws exactly one window open').toHaveCount(1);
    await expect(open).toHaveAttribute('data-pop', taken.id);

    const rootBox = await page.locator(SELECTORS.root).boundingBox();
    const box = await open.boundingBox();
    if (!rootBox || !box) throw new Error(`${name}: the picture or the window has no box`);
    const near = (got: number, want: number, what: string): void => {
      expect(Math.abs(got - want), `${what} ${got} against the mock ${want}`).toBeLessThanOrEqual(BOX_TOLERANCE);
    };
    near(box.width, taken.box.width, 'window width');
    near(box.height, taken.box.height, 'window height');
    near(box.x - rootBox.x, taken.offset.x, 'window left from the picture');
    near(box.y - rootBox.y, taken.offset.y, 'window top from the picture');

    const moved = await alignToFraction(page, picture.origin);
    test.info().annotations.push({ type: 'fraction-moved', description: JSON.stringify(moved) });
    await expect(open).toHaveScreenshot(['mock', `${name}.png`], WINDOW_PIXELS);
  });
}
