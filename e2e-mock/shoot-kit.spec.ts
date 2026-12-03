import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { captureKit } from '../e2e/kit-capture.js';
import {
  KIT_CONTENT_FILE,
  KIT_FONTS_DIR,
  KIT_ORACLE_FACTS,
  KIT_ORACLE_PAGE,
  KIT_PROVENANCE_FILE,
  KIT_SHOTS,
  kitShotName,
  packPicture,
  type KitOracleFacts,
  type KitProvenance,
  type KitProvenanceShot,
} from '../e2e/kit-contract.js';
import { MOCK_DIR_ENV, MOCK_FILE } from '../e2e/map-contract.js';

// The mode `--shoot-mock` of scripts/e2e-linux.sh with this spec: it shoots the page of the specimen that was built from the accepted
// mock, in both themes and two widths, and writes the baselines the kit page is compared with (e2e/__baselines__/mock/kit-*) and
// KIT-PROVENANCE.json beside them. The mock is read-only in the container; any request outside is blocked and red.
const mockDir = process.env[MOCK_DIR_ENV] ?? '';
const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');
const inMock = (name: string): Buffer => readFileSync(join(mockDir, name));

const shots: KitProvenanceShot[] = [];
const values: string[] = [];

test.describe('shoot the specimen of the kit from the mock', () => {
  test.beforeAll(() => {
    if (!mockDir) throw new Error(`${MOCK_DIR_ENV} is not set: run it as \`bash scripts/e2e-linux.sh --shoot-mock <folder of the mock> e2e-mock/shoot-kit.spec.ts\``);
    const facts = JSON.parse(inMock(KIT_ORACLE_FACTS).toString('utf8')) as KitOracleFacts;
    expect(facts.contentSha256, 'the page of the mock was built from the markup of this tree').toBe(sha256(readFileSync(KIT_CONTENT_FILE)));
    const page = inMock(KIT_ORACLE_PAGE).toString('utf8');
    const fonts = readdirSync(KIT_FONTS_DIR).filter((f) => f.endsWith('.woff2'));
    expect(fonts.length).toBeGreaterThan(0);
    for (const font of fonts) {
      expect(page.includes(readFileSync(join(KIT_FONTS_DIR, font)).toString('base64')), `the page of the mock carries ${font} of the kit`).toBe(true);
    }
  });

  for (const shot of KIT_SHOTS) {
    const name = kitShotName(shot);
    test(name, async ({ browser }, testInfo) => {
      const context = await browser.newContext({ viewport: shot.viewport, colorScheme: shot.theme, locale: 'en-US', deviceScaleFactor: 1 });
      const outside: string[] = [];
      await context.route(/^https?:/, (route) => {
        outside.push(route.request().url());
        return route.abort('blockedbyclient');
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(`file://${join(mockDir, KIT_ORACLE_PAGE)}?theme=${shot.theme}`);
      await page.evaluate(() => document.fonts.ready);
      for (const font of ["600 15px 'Montserrat'", "400 13px 'JetBrains Mono'"]) {
        expect(await page.evaluate((f) => document.fonts.check(f), font), font).toBe(true);
      }
      const png = ['mock', `${name}.png`];
      await expect(page).toHaveScreenshot(png, { fullPage: true, animations: 'disabled', scale: 'css' });
      const path = testInfo.snapshotPath(...png);
      const file = readFileSync(path);
      // the size a PNG says about itself: the IHDR chunk follows the 8-byte signature and the 8 bytes of the chunk head
      const size = { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
      const picture = packPicture(await captureKit(page), values);
      shots.push({ ...shot, name, file: path.slice(path.lastIndexOf('/') + 1), sha256: sha256(file), size, picture });
      expect(outside, 'requests outside the mock').toEqual([]);
      expect(errors, 'uncaught page errors').toEqual([]);
      await context.close();
    });
  }

  test.afterAll(() => {
    if (shots.length !== KIT_SHOTS.length) return; // a red shot leaves no provenance: the mode fails, nothing half-written is kept
    const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, { version: string }> };
    const version = lock.packages['node_modules/@playwright/test']?.version ?? '';
    const mockDefault = MOCK_FILE('default');
    const provenance: KitProvenance = {
      source: 'mock',
      playwright: { version, image: `mcr.microsoft.com/playwright:v${version}-noble` },
      oracle: JSON.parse(inMock(KIT_ORACLE_FACTS).toString('utf8')) as KitOracleFacts,
      mockDefault: { file: mockDefault, sha256: sha256(inMock(mockDefault)) },
      page: { file: KIT_ORACLE_PAGE, sha256: sha256(inMock(KIT_ORACLE_PAGE)) },
      values,
      shots: [...shots].sort((a, b) => a.name.localeCompare(b.name)),
    };
    mkdirSync(dirname(KIT_PROVENANCE_FILE), { recursive: true });
    writeFileSync(KIT_PROVENANCE_FILE, `${JSON.stringify(provenance, null, 1)}\n`);
  });
});
