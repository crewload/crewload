import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.js';
import { FONT_SAMPLES, MANIFEST_FILE, OUTSIDE_URL, SELECTORS, STAND_ORIGIN, STAND_OUT } from './map-contract.js';
import type { Manifest } from './map-contract.js';

// The stand draws with the repository's own fonts and reaches nothing outside (design S8f). The pages are
// opened both over http (what the stand command serves) and from file:// (what a founder opens by hand).
// The guard of e2e/fixtures.ts (an auto fixture) fails any test that asked the outside world for anything
// or logged a console.error.

// Read when a test runs, never when the file is loaded: `playwright test --list` loads every spec without
// a server, and the manifest exists only once the stand is built.
function standPage(name: string): { http: string; file: string } {
  const manifest = JSON.parse(readFileSync(resolve(STAND_OUT, MANIFEST_FILE), 'utf8')) as Manifest;
  const entry = manifest.pages.find((page) => page.name === name);
  if (!entry) throw new Error(`the stand manifest names no ${name} page`);
  return { http: `${STAND_ORIGIN}/${entry.file}`, file: pathToFileURL(resolve(STAND_OUT, entry.file)).href };
}

const ways = ['http', 'file'] as const;

interface FontReport {
  family: string;
  loadedByCall: number;
  loadedFaces: number;
  computedFamily: string;
  widthWithFont: number;
  widthWithoutFont: number;
}

// document.fonts.check() is true for a family nothing declares, so it proves nothing: the evidence is a
// load() that returns a face, a face the document holds as loaded, and a width the fallback does not give.
async function readFonts(page: Page): Promise<FontReport[]> {
  return page.evaluate(async (samples) => {
    const reports: FontReport[] = [];
    for (const { family, weight } of samples) {
      const faces = await document.fonts.load(`${weight} 15px "${family}"`);
      await document.fonts.ready;
      const sample = document.querySelector<HTMLElement>(`[data-font-sample="${family}"]`);
      if (!sample) throw new Error(`no sample for ${family}`);
      const clone = sample.cloneNode(true) as HTMLElement;
      clone.style.fontFamily = 'serif';
      clone.style.position = 'absolute';
      document.body.append(clone);
      reports.push({
        family,
        loadedByCall: faces.length,
        loadedFaces: [...document.fonts].filter((face) => face.family.replace(/"/g, '') === family && face.status === 'loaded').length,
        computedFamily: getComputedStyle(sample).fontFamily,
        widthWithFont: sample.getBoundingClientRect().width,
        widthWithoutFont: clone.getBoundingClientRect().width,
      });
      clone.remove();
    }
    return reports;
  }, [...FONT_SAMPLES]);
}

for (const way of ways) {
  test(`the fonts page draws with Montserrat and JetBrains Mono from the repository files, over ${way} @path:map-stand-offline`, async ({ page }) => {
    await page.goto(standPage('fonts')[way]);
    await expect(page.locator(SELECTORS.fontSample)).toHaveCount(FONT_SAMPLES.length);
    for (const report of await readFonts(page)) {
      expect(report.loadedByCall, `${report.family}: document.fonts.load() returns a face`).toBeGreaterThan(0);
      expect(report.loadedFaces, `${report.family}: the document holds a loaded face`).toBeGreaterThan(0);
      expect(report.computedFamily, `${report.family}: the sample asks for it first`).toMatch(new RegExp(`^"?${report.family}"?,`));
      expect(report.widthWithFont, `${report.family}: the width differs from the fallback's`).not.toBe(report.widthWithoutFont);
    }
  });
}

test('a request to the outside world is blocked and named by the guard (the decoy)', async ({ page, guard }) => {
  guard.expectBlocked();
  await page.goto(standPage('fonts').http);
  const outcome = await page.evaluate((target) => fetch(target, { mode: 'no-cors' }).then(() => 'went out', () => 'blocked'), OUTSIDE_URL);
  expect(outcome).toBe('blocked');
  expect(guard.blocked).toEqual([OUTSIDE_URL]);
});
