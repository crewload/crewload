import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { domTable } from '../e2e/dom-table.js';
import {
  MOCK_DIR_ENV,
  MOCK_FILE,
  MOCK_PROVENANCE_FILE,
  MOCK_SHOTS,
  MOCK_WINDOW_SHOTS,
  SELECTORS,
  mockShotName,
  mockWindowShotName,
  type MockProvenance,
  type MockProvenanceShot,
  type MockProvenanceWindow,
  type MockShot,
  type MockWindowShot,
} from '../e2e/map-contract.js';
import { KIT_FONTS_DIR } from '../e2e/kit-contract.js';

// The mode `--shoot-mock` of scripts/e2e-linux.sh: it shoots the picture of every page of the accepted mock in both themes and writes
// the baselines the stand is compared with (e2e/__baselines__/mock) and PROVENANCE.json beside them. The mock is read-only in the
// container; its Google font request is answered with the font files of the repository, and any other request outside is blocked and red.
const FONTS_DIR = KIT_FONTS_DIR;
const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

const mockDir = process.env[MOCK_DIR_ENV];
const fontsCss = (): string => {
  const css = readFileSync(join(FONTS_DIR, 'fonts.css'), 'utf8');
  const inlined = css.replace(/url\(\.\/([\w.-]+\.woff2)\)/g, (_, name: string) => `url(data:font/woff2;base64,${readFileSync(join(FONTS_DIR, name)).toString('base64')})`);
  if (inlined === css || /url\(\./.test(inlined)) throw new Error('fonts.css: every font file must be inlined');
  return inlined;
};

const shots: MockProvenanceShot[] = [];
const windows: MockProvenanceWindow[] = [];
const dom: Record<string, string[]> = {};

// One page of the mock in one theme: the font request is answered from the repository, any other request outside is blocked and listed, an
// uncaught error is listed; the caller asserts both lists are empty before it closes the context.
async function openScene(browser: Browser, shot: MockShot | MockWindowShot) {
  const context = await browser.newContext({ viewport: shot.viewport, colorScheme: shot.theme, locale: 'en-US', deviceScaleFactor: 1 });
  const outside: string[] = [];
  await context.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url.startsWith('https://fonts.googleapis.com/')) return route.fulfill({ status: 200, contentType: 'text/css', body: fontsCss() });
    outside.push(url);
    return route.abort('blockedbyclient');
  });
  const page: Page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  const file = join(mockDir ?? '', MOCK_FILE(shot.scene));
  await page.goto(`file://${file}?theme=${shot.theme}`);
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check("600 15px 'Montserrat'")), 'the font of the labels is drawn from the repository files').toBe(true);
  return { context, page, outside, errors };
}

test.describe('shoot the mock', () => {
  test.beforeAll(() => {
    if (!mockDir) throw new Error(`${MOCK_DIR_ENV} is not set: run it as \`bash scripts/e2e-linux.sh --shoot-mock <folder of the mock>\``);
  });

  for (const shot of MOCK_SHOTS) {
    const name = mockShotName(shot);
    test(name, async ({ browser }, testInfo) => {
      const { context, page, outside, errors } = await openScene(browser, shot);
      const root = page.locator(SELECTORS.root);
      await expect(root).toHaveCount(1);
      const box = await root.boundingBox();
      if (!box) throw new Error(`${name}: the picture has no box`);
      const animations = await root.evaluate((el) => el.getAnimations({ subtree: true }).length);
      const rows = await page.evaluate(domTable, SELECTORS.root);
      const png = ['mock', `${name}.png`];
      await expect(root).toHaveScreenshot(png, { animations: 'disabled', scale: 'css' });
      const path = testInfo.snapshotPath(...png);
      shots.push({
        name,
        scene: shot.scene,
        theme: shot.theme,
        viewport: shot.viewport,
        file: path.slice(path.lastIndexOf('/') + 1),
        sha256: sha256(readFileSync(path)),
        box: { width: box.width, height: box.height },
        origin: { x: box.x, y: box.y },
        animations,
        domSha256: sha256(JSON.stringify(rows)),
      });
      if (shot.theme === 'dark' && shot.viewport.width === 1440) dom[shot.scene] = rows;
      expect(outside, 'requests outside the repository and the mock').toEqual([]);
      expect(errors, 'uncaught page errors').toEqual([]);
      await context.close();
    });
  }

  // N4-29: the picture is shot by its box and the open window leaves that box, so the window is shot by itself. The mock opens exactly one window on
  // load; its `data-pop` is the id the stand opens, its place is the offset of its box from the box of the picture.
  for (const shot of MOCK_WINDOW_SHOTS) {
    const name = mockWindowShotName(shot);
    test(name, async ({ browser }, testInfo) => {
      const { context, page, outside, errors } = await openScene(browser, shot);
      const root = page.locator(SELECTORS.root);
      await expect(root).toHaveCount(1);
      const open = page.locator(SELECTORS.openPop);
      await expect(open, 'the mock draws exactly one window open').toHaveCount(1);
      const id = await open.getAttribute('data-pop');
      if (!id) throw new Error(`${name}: the open window carries no data-pop`);
      const rootBox = await root.boundingBox();
      const box = await open.boundingBox();
      if (!rootBox || !box) throw new Error(`${name}: the picture or the window has no box`);
      const png = ['mock', `${name}.png`];
      await expect(open).toHaveScreenshot(png, { animations: 'disabled', scale: 'css' });
      const path = testInfo.snapshotPath(...png);
      windows.push({
        name,
        scene: shot.scene,
        theme: shot.theme,
        viewport: shot.viewport,
        file: path.slice(path.lastIndexOf('/') + 1),
        sha256: sha256(readFileSync(path)),
        id,
        box: { width: box.width, height: box.height },
        offset: { x: box.x - rootBox.x, y: box.y - rootBox.y },
      });
      expect(outside, 'requests outside the repository and the mock').toEqual([]);
      expect(errors, 'uncaught page errors').toEqual([]);
      await context.close();
    });
  }

  test.afterAll(() => {
    if (shots.length !== MOCK_SHOTS.length || windows.length !== MOCK_WINDOW_SHOTS.length) return; // a red shot leaves no provenance: the mode fails, nothing half-written is kept
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
    const version = lock.packages['node_modules/@playwright/test']?.version ?? '';
    const pages: MockProvenance['pages'] = {};
    for (const scene of new Set(MOCK_SHOTS.map((s) => s.scene))) {
      const name = MOCK_FILE(scene);
      pages[scene] = { file: name, sha256: sha256(readFileSync(join(mockDir ?? '', name))) };
    }
    const provenance: MockProvenance = {
      source: 'mock',
      playwright: { version, image: `mcr.microsoft.com/playwright:v${version}-noble` },
      pages,
      dom,
      shots: [...shots].sort((a, b) => a.name.localeCompare(b.name)),
      windows: [...windows].sort((a, b) => a.name.localeCompare(b.name)),
    };
    mkdirSync(dirname(MOCK_PROVENANCE_FILE), { recursive: true });
    writeFileSync(MOCK_PROVENANCE_FILE, `${JSON.stringify(provenance, null, 2)}\n`);
  });
});
