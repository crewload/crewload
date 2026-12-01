import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.js';
import { FIXTURES_DIR, FONT_SAMPLES, MANIFEST_FILE, OUTSIDE_URL, PAGES_FILE, RESET_RULES, SELECTORS, STAND_ORIGIN, STAND_OUT, WINDOW_RULES } from './map-contract.js';
import type { FixtureFile, Manifest, PageRow } from './map-contract.js';

// The stand draws with the repository's own fonts and reaches nothing outside (design S8f), and its pages that draw the
// map carry the sheets in the order the mock's page has them: tokens, resets, then the CSS of the module (S8c, N4-27). The pages are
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

// The table of the pages and the fixtures are files of the repository, so they are read when the spec is loaded (the
// listing of the tests needs no server and no built stand); the same table builds the pages.
const pages: PageRow[] = (JSON.parse(readFileSync(resolve(PAGES_FILE), 'utf8')) as { pages: PageRow[] }).pages;
const fixtureOf = (row: PageRow): FixtureFile => JSON.parse(readFileSync(resolve(FIXTURES_DIR, `${row.fixture}.json`), 'utf8')) as FixtureFile;
const hasBranches = (row: PageRow): boolean => fixtureOf(row).model.nodes.length > 1;
const windowPages = pages.filter((row) => fixtureOf(row).options.open !== undefined);

for (const row of pages) {
  for (const way of ways) {
    test(`the ${row.name} page draws the ${row.fixture} map in the ${row.theme} theme over ${way}, from the repository files @path:map-stand-offline`, async ({ page }) => {
      await page.goto(standPage(row.name)[way]);
      const root = page.locator(SELECTORS.root);
      await expect(root).toHaveCount(1);
      // The theme comes from the option of the caller, so it sits on the root of the picture and never on the page.
      await expect(root).toHaveAttribute('data-theme', row.theme);
      await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.*/);
      if (hasBranches(row)) {
        await expect(page.locator(SELECTORS.map)).toHaveCount(1);
        await expect(page.locator(SELECTORS.picture)).toBeVisible();
      }
      // The sheet of the tokens reached the page: a token the picture reads resolves on its root.
      const token = await root.evaluate((el) => getComputedStyle(el).getPropertyValue('--background-primary').trim());
      expect(token, 'the token --background-primary resolves on the root of the picture').not.toBe('');
    });
  }
}

test('the dark theme changes the tokens the picture reads, and only the option of the caller does it @path:map-stand-offline', async ({ page }) => {
  const light = pages.find((row) => row.theme === 'light');
  const dark = pages.find((row) => row.theme === 'dark' && row.fixture === light?.fixture);
  if (!light || !dark) throw new Error('pages.json has no light and dark page of one fixture');
  const read = async (row: PageRow): Promise<string> => {
    await page.goto(standPage(row.name).http);
    return page.locator(SELECTORS.root).evaluate((el) => getComputedStyle(el).getPropertyValue('--background-primary').trim());
  };
  const [lightValue, darkValue] = [await read(light), await read(dark)];
  expect(lightValue).not.toBe('');
  expect(darkValue).not.toBe('');
  expect(darkValue, 'the dark page gets its own value of the token').not.toBe(lightValue);
});

// The host follows the theme the module wrote (Q-1 of 01.12, FINDINGS Н4-28): the theme sits on the root of the picture and on nothing else,
// and the body and the card the map lies in take the colours of that theme. A token reads as text (`#0A1120`) and a background as a computed
// `rgb(…)`, so each token is turned into a colour by a probe inside the root of the picture: nothing is typed here, nothing is compared as text.
for (const row of pages) {
  test(`the ${row.name} page: the theme sits only on the root of the picture, and the body and the card follow it @path:map-stand-offline`, async ({ page }) => {
    await page.goto(standPage(row.name).http);
    await expect(page.locator(SELECTORS.themed), 'the theme is written on one element only').toHaveCount(1);
    await expect(page.locator(`${SELECTORS.themed}${SELECTORS.root}`), 'and that element is the root of the picture').toHaveCount(1);
    const colours = await page.locator(SELECTORS.root).evaluate((root, cardSelector) => {
      const colourOf = (token: string): string => {
        const probe = document.createElement('i');
        probe.style.backgroundColor = `var(${token})`;
        root.append(probe);
        const colour = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return colour;
      };
      const card = document.querySelector(cardSelector);
      return {
        primary: colourOf('--background-primary'),
        secondary: colourOf('--background-secondary'),
        body: getComputedStyle(document.body).backgroundColor,
        card: card ? getComputedStyle(card).backgroundColor : 'no card',
      };
    }, SELECTORS.card);
    expect(colours.primary, 'the two tokens differ, so the comparison below says something').not.toBe(colours.secondary);
    expect(colours.body, 'the body takes --background-primary of the theme of the root').toBe(colours.primary);
    await expect(page.locator(`${SELECTORS.card} ${SELECTORS.root}`), 'the map lies in the card of the host').toHaveCount(1);
    expect(colours.card, 'the card takes --background-secondary of the theme of the root').toBe(colours.secondary);
  });
}

// The window of the open branch: the three inline styles of the mock live in the CSS of the module (N4-23) and the resets of
// the page sit under them (N4-27). The window is found by the id the fixture opens, the rest of the windows are hidden.
for (const row of windowPages) {
  for (const way of ways) {
    test(`the open window of ${row.name} keeps the rules of the CSS of the module and the resets of the page, over ${way} @path:map-stand-offline`, async ({ page }) => {
      const open = fixtureOf(row).options.open as string;
      await page.goto(standPage(row.name)[way]);
      const pop = page.locator(SELECTORS.pop(open));
      await expect(pop).toHaveCount(1);
      await expect(pop).not.toHaveAttribute('hidden', /.*/);
      for (const rule of WINDOW_RULES) {
        await expect(pop.locator(rule.selector).first(), rule.name).toHaveCSS(rule.property, rule.value);
      }
      for (const rule of RESET_RULES) {
        const target = rule.selector === '' ? pop : pop.locator(rule.selector).first();
        await expect(target, rule.name).toHaveCSS(rule.property, rule.value);
      }
    });
  }
}
