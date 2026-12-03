// N18: the page of the specimen of the screen kit (packages/kit/harness/out/specimen.html, built by `npm run build`) against the page
// of the accepted mock, as values (KIT-PROVENANCE.json) and as pictures (E1–E3), its fonts (E4), the theme attributes (E5, E8, E9, E11)
// and the behaviour theme.js gives the components (E6, E7, E10). The page is opened from file://, the way a host's page may be.
// The guard of e2e/fixtures.ts fails any test that asked the outside world for anything or logged a console.error.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.js';
import { captureKit } from './kit-capture.js';
import { KIT_PROVENANCE_FILE, KIT_SHOTS, kitShotName, unpackPicture, type KitProvenance } from './kit-contract.js';
import { FONT_SAMPLES } from './map-contract.js';

const SWITCH = '[data-theme-switch]';
const html = (page: Page) => page.locator('html');

// Read when a test runs: `playwright test --list` loads every spec before anything is built.
const specimenUrl = (query = ''): string => `${pathToFileURL(resolve('packages/kit/harness/out/specimen.html')).href}${query}`;
const open = async (page: Page, query = ''): Promise<void> => {
  await page.goto(specimenUrl(query));
  await page.evaluate(() => document.fonts.ready);
};
const expectTheme = async (page: Page, theme: 'light' | 'dark'): Promise<void> => {
  await expect(html(page)).toHaveAttribute('data-theme', theme);
  const switches = page.locator(SWITCH);
  await expect(switches).toHaveCount(2);
  for (const one of await switches.all()) await expect(one).toHaveAttribute('aria-checked', String(theme === 'dark'));
};
const keptThemes = (page: Page): Promise<(string | null)[]> =>
  page.locator('a[data-keep]').evaluateAll((links) => [...new Set(links.map((a) => new URL((a as HTMLAnchorElement).href).searchParams.get('theme')))]);
const bodyColour = (page: Page): Promise<string> => page.evaluate(() => getComputedStyle(document.body).backgroundColor);

for (const shot of KIT_SHOTS) {
  const name = kitShotName(shot);
  test.describe(name, () => {
    test.use({ viewport: shot.viewport, colorScheme: shot.theme });
    test(`E1–E3 ${name}: the DOM, the computed styles at rest and in states, and the picture are those of the mock @path:kit-specimen`, async ({ page }) => {
      const provenance = JSON.parse(readFileSync(KIT_PROVENANCE_FILE, 'utf8')) as KitProvenance;
      const recorded = provenance.shots.find((one) => one.name === name);
      if (!recorded) throw new Error(`no shot ${name} in ${KIT_PROVENANCE_FILE}`);
      const mock = unpackPicture(recorded.picture, provenance.values);
      await open(page, `?theme=${shot.theme}`);
      // the picture first: reading the states leaves marks on the page
      await expect.soft(page).toHaveScreenshot(['mock', `${name}.png`], { fullPage: true, animations: 'disabled', scale: 'css', maxDiffPixelRatio: 0.02 });
      const kit = await captureKit(page);
      expect.soft(kit.dom, 'E1: the DOM of the body').toEqual(mock.dom);
      expect.soft(kit.styles, 'E2: styles at rest').toEqual(mock.styles);
      expect.soft(kit.hover, 'E2: hover').toEqual(mock.hover);
      expect.soft(kit.focus, 'E2: focus-visible').toEqual(mock.focus);
      expect.soft(kit.open, 'E2: the opened disclosure').toEqual(mock.open);
    });
  });
}

test('E4: Montserrat and JetBrains Mono are drawn from the page itself @path:kit-specimen', async ({ page }) => {
  await open(page);
  for (const { family, weight } of FONT_SAMPLES) {
    const report = await page.evaluate(async ([f, w]) => {
      const faces = await document.fonts.load(`${w} 15px "${f}"`);
      const width = (font: string): number => {
        const span = document.createElement('span');
        span.textContent = 'Specimen 0123456789 mmmmm iiiii';
        span.style.cssText = `position:absolute;white-space:nowrap;font:${w} 15px ${font}`;
        document.body.append(span);
        const result = span.getBoundingClientRect().width;
        span.remove();
        return result;
      };
      return { faces: faces.length, own: width(`"${f}", serif`), fallback: width('serif') };
    }, [family, weight] as const);
    expect(report.faces, `${family}: load() returns a face`).toBeGreaterThan(0);
    expect(report.own, `${family}: the width differs from the fallback's`).not.toBe(report.fallback);
  }
});

test('E5: the theme is on <html> before there is a body: the address wins, else the system @path:kit-specimen', async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (document.body) return observer.disconnect();
      const theme = document.documentElement?.getAttribute('data-theme');
      if (theme) (window as unknown as { early: string }).early = theme;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  const cases = [
    ['dark', '', 'dark'], ['light', '', 'light'], ['dark', '?theme=light', 'light'], ['light', '?theme=dark', 'dark'],
    ['dark', '?theme=foo', 'dark'], ['light', '?theme=foo', 'light'],
  ] as const;
  for (const [system, query, theme] of cases) {
    await page.emulateMedia({ colorScheme: system });
    await open(page, query);
    await expect(html(page), `system ${system}, address "${query}"`).toHaveAttribute('data-theme', theme);
    expect(await page.evaluate(() => (window as unknown as { early?: string }).early ?? null), `before the body: system ${system}, "${query}"`).toBe(theme);
  }
});

test('E6: a click changes the theme, both switches, the address and the kept links, and a reload holds it @path:kit-theme-pointer', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await expectTheme(page, 'light');
  const light = await bodyColour(page);
  await page.locator(`.header ${SWITCH}`).click();
  await expectTheme(page, 'dark');
  expect(new URL(page.url()).searchParams.get('theme')).toBe('dark');
  expect(await keptThemes(page)).toEqual(['dark']);
  await expect.poll(() => bodyColour(page)).not.toBe(light);
  await page.reload();
  await expectTheme(page, 'dark');
  await page.locator(`.header ${SWITCH}`).click();
  await expectTheme(page, 'light');
  expect(new URL(page.url()).searchParams.get('theme')).toBe('light');
  expect(await keptThemes(page)).toEqual(['light']);
});

test('E7: the keyboard reaches the switch, Space and Enter change the theme @path:kit-theme-keyboard', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  const first = page.locator(SWITCH).first();
  for (let step = 0; step < 20 && !(await first.evaluate((el) => el === document.activeElement)); step++) await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Space');
  await expectTheme(page, 'dark');
  await page.keyboard.press('Enter');
  await expectTheme(page, 'light');
});

test('E8: with no theme chosen the kept links carry no theme; a theme of the address is carried @path:kit-specimen', async ({ page }) => {
  await open(page);
  await expectTheme(page, 'dark');
  expect(await keptThemes(page)).toEqual([null]);
  await open(page, '?theme=light');
  expect(await keptThemes(page)).toEqual(['light']);
});

test('E9: a subtree takes the tokens of its own theme inside a page of the other one @path:kit-specimen', async ({ page }) => {
  await open(page);
  const read = (root: string, inner: string) =>
    page.evaluate(([r, i]) => {
      document.documentElement.setAttribute('data-theme', r);
      const box = document.createElement('div');
      box.setAttribute('data-theme', i);
      document.body.append(box);
      const value = (el: Element): string => getComputedStyle(el).getPropertyValue('--text-primary').trim();
      const result = { root: value(document.documentElement), inner: value(box) };
      box.remove();
      return result;
    }, [root, inner] as const);
  const light = (await read('light', 'light')).root;
  const dark = (await read('dark', 'dark')).root;
  expect(light).not.toBe(dark);
  expect(await read('dark', 'light')).toEqual({ root: dark, inner: light });
  expect(await read('light', 'dark')).toEqual({ root: light, inner: dark });
});

test('E10: Copy puts the prompt in the clipboard and says so, a switch toggles, Esc closes the quiet lines @path:kit-theme-pointer @path:kit-theme-keyboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const clipboard = (): Promise<string> => page.evaluate(() => navigator.clipboard.readText());
  await page.evaluate(() => navigator.clipboard.writeText('probe'));
  expect(await clipboard(), 'control: the clipboard of this page can be read back').toBe('probe');

  await page.locator('summary').first().click();
  const copy = page.locator('[data-copy="prompt-1"]');
  await copy.click();
  await expect(copy).toHaveText('Copied');
  await expect.poll(clipboard).toBe('I see <an error> when I start "crewload". What do I check?');

  const toggle = page.locator('.cl-switch[role=switch]').first();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');

  const line = page.locator('.cl-qw').first();
  const tip = line.locator('.cl-tip');
  await line.locator('button').focus();
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(line).toHaveClass('cl-qw off');
  await expect(tip).toBeHidden();
  await line.locator('button').blur();
  await expect(line).toHaveClass('cl-qw');
  await line.locator('button').hover();
  await page.keyboard.press('Escape');
  await expect(line).toHaveClass('cl-qw off');
  await page.mouse.move(0, 0);
  await expect(line).toHaveClass('cl-qw');
});

test('E11: the page follows the system until a theme is chosen by the address or by a click @path:kit-specimen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'light');
  // chosen by a click: light -> dark, and the system no longer moves it
  await page.locator(`.header ${SWITCH}`).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.emulateMedia({ colorScheme: 'light' });
  await expectTheme(page, 'dark');
  // chosen by the address
  await open(page, '?theme=light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectTheme(page, 'light');
});
