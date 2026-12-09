import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import baselines from '../playwright.config.js';
import mockConfig from '../playwright.mock.config.js';
import {
  PRODUCT_BASELINES_DIR,
  PRODUCT_PROVENANCE_FILE,
  PRODUCT_SHOTS,
  PRODUCT_STATES,
  PRODUCT_WIDTH,
  README_MAP_SHOT,
  SNAPSHOT_DIR,
  SNAPSHOT_PATH_TEMPLATE,
  productShotName,
  type ProductProvenance,
} from '../e2e/baselines.js';
import {
  MOCK_BASELINES_DIR,
  MOCK_FILE,
  MOCK_MAX_PNG_BYTES,
  MOCK_PROVENANCE_FILE,
  MOCK_SHOTS,
  MOCK_WINDOW_SHOTS,
  mockShotName,
  mockWindowShotName,
  type FixtureFile,
  type MockProvenance,
} from '../e2e/map-contract.js';
import {
  KIT_CONTENT_FILE,
  KIT_FONTS_DIR,
  KIT_PROVENANCE_FILE,
  KIT_SHOTS,
  kitShotName,
  unpackPicture,
  type KitProvenance,
} from '../e2e/kit-contract.js';
import { readText, root } from './helpers.js';

// S8d: the baselines of the mock are the oracle of the stand (S1, S1b, S1d), so they are guarded like code: every PNG is the one the
// provenance names, shot in the image of the version the lock names, on linux, and nothing else lives in their folder.
const provenance = (): MockProvenance => JSON.parse(readText(MOCK_PROVENANCE_FILE)) as MockProvenance;
const kit = (): KitProvenance => JSON.parse(readText(KIT_PROVENANCE_FILE)) as KitProvenance;
const sha256 = (path: string): string => createHash('sha256').update(readFileSync(join(root, path))).digest('hex');
// The size a PNG says about itself (the IHDR chunk follows the 8-byte signature and the 8 bytes of the chunk head).
const pngSize = (path: string): { width: number; height: number } => {
  const head = readFileSync(join(root, path)).subarray(0, 24);
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
};
// Every PNG the provenance names, the shots of the pictures and the shots of the open windows.
const pictures = (p: MockProvenance): { name: string; file: string; sha256: string; box: { width: number; height: number } }[] => [...p.shots, ...p.windows];

describe('the baselines of the mock (S8d)', () => {
  it('has the provenance of a shot of the mock, and one shot for every entry of the list', () => {
    const p = provenance();
    expect(p.source).toBe('mock');
    expect(p.shots.map((s) => s.name).sort()).toEqual(MOCK_SHOTS.map(mockShotName).sort());
  });
  it('every PNG is the file the provenance names: same sha256, linux only', () => {
    for (const shot of provenance().shots) {
      expect(shot.file, shot.name).toBe(`${shot.name}-linux.png`);
      const path = `${MOCK_BASELINES_DIR}/${shot.file}`;
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(sha256(path), path).toBe(shot.sha256);
    }
  });
  it('the folder holds exactly the two provenances and the PNGs they name: no foreign file, no darwin shot, nothing missing', () => {
    const named = ['PROVENANCE.json', 'KIT-PROVENANCE.json', ...pictures(provenance()).map((s) => s.file), ...kit().shots.map((s) => s.file)];
    const foreign = (found: string[]): string[] => found.filter((f) => !named.includes(f));
    const found = readdirSync(join(root, MOCK_BASELINES_DIR));
    expect(foreign(found)).toEqual([]);
    expect(foreign(['kit-x-linux.png']), 'the control: a shot no provenance names is foreign').toEqual(['kit-x-linux.png']);
    expect([...found].sort()).toEqual([...named].sort());
    expect(found.filter((f) => f.includes('-darwin'))).toEqual([]);
  });
  it('no PNG is larger than the limit', () => {
    for (const shot of pictures(provenance())) {
      const bytes = statSync(join(root, MOCK_BASELINES_DIR, shot.file)).size;
      expect(bytes, shot.file).toBeLessThanOrEqual(MOCK_MAX_PNG_BYTES);
    }
  });
  it('was shot by the Playwright of the lock, in the image of its version', () => {
    const lock = JSON.parse(readText('package-lock.json')) as { packages: Record<string, { version: string }> };
    const version = lock.packages['node_modules/@playwright/test']?.version;
    expect(provenance().playwright).toEqual({ version, image: `mcr.microsoft.com/playwright:v${version}-noble` });
  });
  it('names the pages of the mock by file and sha256, never by a path of a machine', () => {
    const p = provenance();
    for (const scene of new Set(MOCK_SHOTS.map((s) => s.scene))) {
      expect(p.pages[scene]?.file).toBe(MOCK_FILE(scene));
      expect(p.pages[scene]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(readText(MOCK_PROVENANCE_FILE)).not.toMatch(/\/Users\/|\/home\/|pending-review|team-radar/);
  });
  it('keeps the table of the DOM of every scene, and a hash of it for every shot', () => {
    const p = provenance();
    for (const scene of new Set(MOCK_SHOTS.map((s) => s.scene))) expect(p.dom[scene]?.length ?? 0, scene).toBeGreaterThan(0);
    for (const shot of p.shots) expect(shot.domSha256, shot.name).toMatch(/^[0-9a-f]{64}$/);
  });
  it('the table of the DOM of a scene does not depend on the theme or the viewport: one hash for every shot of a scene, the hash of the stored table', () => {
    const p = provenance();
    for (const scene of new Set(MOCK_SHOTS.map((s) => s.scene))) {
      const hashes = new Set(p.shots.filter((s) => s.scene === scene).map((s) => s.domSha256));
      expect([...hashes], scene).toEqual([createHash('sha256').update(JSON.stringify(p.dom[scene])).digest('hex')]);
    }
  });
  it('keeps where the picture started on the page of the mock, a number each way (the stand is put on the same fraction before the pixels are compared)', () => {
    for (const shot of provenance().shots) {
      expect(Number.isFinite(shot.origin?.x) && Number.isFinite(shot.origin?.y), shot.name).toBe(true);
    }
  });
  it('the mock does not draw by the same name two ways: a shot of each theme differs (the theme was read)', () => {
    const p = provenance();
    const byName = new Map(p.shots.map((s) => [s.name, s.sha256]));
    for (const scene of ['default', 'branch-window', 'many', 'empty']) {
      expect(byName.get(`${scene}-dark-1440`), scene).not.toBe(byName.get(`${scene}-light-1440`));
    }
  });
});

describe('the baselines of the specimen of the screen kit (G6)', () => {
  it('has one shot for every entry of the list, each PNG the file the provenance names: same sha256, linux, the width of its viewport, within the limit', () => {
    expect(kit().source).toBe('mock');
    expect(kit().shots.map((s) => s.name)).toEqual(KIT_SHOTS.map(kitShotName).sort());
    for (const shot of kit().shots) {
      expect(shot.file, shot.name).toBe(`${shot.name}-linux.png`);
      const path = `${MOCK_BASELINES_DIR}/${shot.file}`;
      expect(sha256(path), path).toBe(shot.sha256);
      expect(pngSize(path), path).toEqual(shot.size);
      expect(shot.size.width, shot.name).toBe(shot.viewport.width);
      expect(statSync(join(root, path)).size, shot.name).toBeLessThanOrEqual(MOCK_MAX_PNG_BYTES);
    }
    for (const width of [1440, 390]) {
      expect(new Set(kit().shots.filter((s) => s.viewport.width === width).map((s) => s.sha256)).size, `${width}: the two themes differ`).toBe(2);
    }
  });
  it('was shot in the same image as the map, from the same library of the mock and the same folder of its pages', () => {
    expect(kit().playwright).toEqual(provenance().playwright);
    const stamp = /MAP_CSS_STAMP = \{[\s\S]*?sha256: '([0-9a-f]{64})'/.exec(readText('packages/map/src/map-css.ts'))?.[1];
    expect(stamp).toBeDefined();
    expect(kit().oracle.libSha256).toBe(stamp);
    expect(kit().mockDefault).toEqual(provenance().pages['default']);
  });
  it('was built from the markup of the specimen that lies in the tree: an edit of the specimen asks for a new shot', () => {
    expect(kit().oracle.contentSha256).toBe(sha256(KIT_CONTENT_FILE));
  });
  it('keeps for every shot the DOM and the styles the mock drew, and every stored row names a value that exists', () => {
    for (const shot of kit().shots) {
      const picture = unpackPicture(shot.picture, kit().values);
      for (const key of ['dom', 'styles', 'focus', 'open'] as const) expect(picture[key].length, `${shot.name} ${key}`).toBeGreaterThan(0);
      expect(Object.keys(picture.hover).length, shot.name).toBeGreaterThan(0);
    }
  });
  it('never names a path of a machine', () => {
    expect(readText(KIT_PROVENANCE_FILE)).not.toMatch(/\/Users\/|\/home\/|file:\/|pending-review|team-radar/);
  });
});

describe('the open window of the mock (S8d, N4-29)', () => {
  // The picture of the mock is shot by the box of the picture and cuts the window that leaves it; the window has a shot of its own.
  const fixtureOpen = (): string => (JSON.parse(readText('packages/map/fixtures/branch-window.json')) as FixtureFile).options.open ?? '';

  it('has one shot of the window for every entry of the list, and none else', () => {
    expect(provenance().windows.map((w) => w.name).sort()).toEqual(MOCK_WINDOW_SHOTS.map(mockWindowShotName).sort());
  });
  it('every PNG of a window is the file the provenance names: same sha256, linux only', () => {
    for (const w of provenance().windows) {
      expect(w.file, w.name).toBe(`${w.name}-linux.png`);
      const path = `${MOCK_BASELINES_DIR}/${w.file}`;
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(sha256(path), path).toBe(w.sha256);
    }
  });
  it('the window the mock drew open is the window the fixture opens, in both themes', () => {
    for (const w of provenance().windows) expect(w.id, w.name).toBe(fixtureOpen());
    expect(fixtureOpen()).not.toBe('');
  });
  it('every PNG is as large as the box the provenance says, up to the pixel the fractional edge adds (a window is not cut by the box of the picture)', () => {
    for (const shot of pictures(provenance())) {
      const size = pngSize(`${MOCK_BASELINES_DIR}/${shot.file}`);
      expect(size.width - shot.box.width, `${shot.name} width ${size.width} against box ${shot.box.width}`).toBeGreaterThanOrEqual(0);
      expect(size.width - shot.box.width, `${shot.name} width ${size.width} against box ${shot.box.width}`).toBeLessThan(2);
      expect(size.height - shot.box.height, `${shot.name} height ${size.height} against box ${shot.box.height}`).toBeGreaterThanOrEqual(0);
      expect(size.height - shot.box.height, `${shot.name} height ${size.height} against box ${shot.box.height}`).toBeLessThan(2);
    }
  });
  it('the place of a window is a number inside the page, and the two themes shot it in the same place', () => {
    const [dark, light] = [provenance().windows.find((w) => w.theme === 'dark'), provenance().windows.find((w) => w.theme === 'light')];
    for (const w of [dark, light]) {
      expect(Number.isFinite(w?.offset.x) && Number.isFinite(w?.offset.y), w?.name).toBe(true);
      expect(w?.box.width ?? 0, w?.name).toBeGreaterThan(0);
      expect(w?.box.height ?? 0, w?.name).toBeGreaterThan(0);
    }
    expect(dark?.offset).toEqual(light?.offset);
    expect(dark?.sha256).not.toBe(light?.sha256);
  });
});

describe('the fonts of the stand (S8d)', () => {
  const dir = join(root, KIT_FONTS_DIR);
  it('every font file is at most 300 KB, and the licence of the fonts lies beside them', () => {
    expect(existsSync(dir), `${KIT_FONTS_DIR}: the fonts live in the screen kit`).toBe(true);
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.woff2'))) expect(statSync(join(dir, file)).size, file).toBeLessThanOrEqual(300_000);
    expect(existsSync(join(dir, 'OFL.txt'))).toBe(true);
  });
  it('the shots of the mock take the folder of the fonts from that constant, not from a path of their own (G5)', () => {
    for (const file of ['e2e-mock/shoot-mock.spec.ts', 'e2e-mock/shoot-kit.spec.ts']) {
      const spec = readText(file);
      expect(spec, file).toMatch(/import \{[^}]*KIT_FONTS_DIR[^}]*\} from '\.\.\/e2e\/kit-contract\.js'/);
      expect(spec, file).not.toMatch(/packages\/[\w/]*fonts/);
    }
  });
});

describe('the two Playwright configs (S8d)', () => {
  it('write and read a baseline in the same place whatever their testDir is', () => {
    expect(baselines.snapshotPathTemplate).toBe(SNAPSHOT_PATH_TEMPLATE);
    expect(mockConfig.snapshotPathTemplate).toBe(SNAPSHOT_PATH_TEMPLATE);
    expect(baselines.snapshotDir).toBe(SNAPSHOT_DIR);
    expect(mockConfig.snapshotDir).toBe(SNAPSHOT_DIR);
    expect(SNAPSHOT_PATH_TEMPLATE).toContain('{snapshotDir}');
    expect(SNAPSHOT_PATH_TEMPLATE).not.toContain('{testDir}');
  });
  it('the suite never writes a baseline, and the config of the shot never does it by itself (the script adds the flag)', () => {
    expect(baselines.updateSnapshots).toBe('none');
    expect(mockConfig.updateSnapshots).toBe('none');
    expect(mockConfig.workers).toBe(1);
    expect(mockConfig.testDir).toBe('./e2e-mock');
  });
});

describe('the config of the shot of the page of the product (G1)', () => {
  it('writes and reads a baseline where the suite does, in the same conditions, and matches the one spec of the snapshots', async () => {
    const { default: productConfig } = await import('../playwright.product.config.js');
    expect(productConfig.snapshotPathTemplate).toBe(SNAPSHOT_PATH_TEMPLATE);
    expect(productConfig.snapshotDir).toBe(SNAPSHOT_DIR);
    expect(productConfig.testDir).toBe('./e2e');
    expect(productConfig.testMatch).toBe('page-snapshot.spec.ts');
    // the shot and the compare are made in one window: a shot in another size or scale would never match
    expect(productConfig.use?.viewport).toEqual(baselines.use?.viewport);
    expect(productConfig.use?.deviceScaleFactor).toBe(baselines.use?.deviceScaleFactor);
    expect(productConfig.use?.locale).toBe(baselines.use?.locale);
  });
  it('never writes a baseline by itself (the script adds the flag), shoots with one worker and starts no stand', async () => {
    const { default: productConfig } = await import('../playwright.product.config.js');
    expect(productConfig.updateSnapshots).toBe('none');
    expect(productConfig.workers).toBe(1);
    expect(productConfig.webServer).toBeUndefined();
  });
});

describe('the baselines of the page of the product (G1)', () => {
  const product = (): ProductProvenance => JSON.parse(readText(PRODUCT_PROVENANCE_FILE)) as ProductProvenance;

  it('has the provenance of a shot of the product, one shot for every state and theme, and the mark of the founder as a yes or a no', () => {
    const p = product();
    expect(p.source).toBe('product');
    expect(typeof p.approved).toBe('boolean');
    expect(p.shots.map((s) => s.name)).toEqual([...PRODUCT_SHOTS].sort());
    expect(PRODUCT_SHOTS).toHaveLength(6);
  });
  // The founder looked at the six frames of 0.1.0 and accepted them on 09.12.2026 (after the header "sends nothing"). A shot again writes `approved: false`
  // (e2e/page-snapshot.spec.ts), and the sha256 test below holds each PNG to the provenance: so a frame that is not the one the founder saw turns this red.
  it('the six frames are the ones the founder accepted: the mark is a yes (R64)', () => {
    const p = product();
    expect(p.approved).toBe(true);
    expect(p.shots).toHaveLength(6);
  });
  it('every PNG is the file the provenance names: same sha256, linux only, as wide as the window it was shot in', () => {
    for (const shot of product().shots) {
      expect(shot.file, shot.name).toBe(`${shot.name}-linux.png`);
      const path = `${PRODUCT_BASELINES_DIR}/${shot.file}`;
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(sha256(path), path).toBe(shot.sha256);
      expect(pngSize(path).width, path).toBe(PRODUCT_WIDTH);
      expect(statSync(join(root, path)).size, path).toBeLessThanOrEqual(MOCK_MAX_PNG_BYTES);
    }
  });
  it('the folder holds exactly the provenance, the PNGs it names and the one baseline of the picture of the README: no foreign file, no darwin shot, nothing missing', () => {
    // N7 (slice B, Q-2): the shot of the README (G1r) is no state of the page and has no line in the provenance; the folder names it by this one file, never by a prefix.
    const named = ['PRODUCT-PROVENANCE.json', ...product().shots.map((s) => s.file), `${README_MAP_SHOT}-linux.png`];
    const foreign = (found: string[]): string[] => found.filter((f) => !named.includes(f));
    const found = readdirSync(join(root, PRODUCT_BASELINES_DIR));
    expect(foreign(found)).toEqual([]);
    expect(foreign(['readme-map-light-1440-linux.png']), 'the control: a sibling of the picture of the README is foreign').toEqual(['readme-map-light-1440-linux.png']);
    expect([...found].sort()).toEqual([...named].sort());
    expect(found.filter((f) => f.includes('-darwin'))).toEqual([]);
  });
  it('was shot by the Playwright of the lock, in the image of its version, and names no path of a machine', () => {
    const lock = JSON.parse(readText('package-lock.json')) as { packages: Record<string, { version: string }> };
    const version = lock.packages['node_modules/@playwright/test']?.version;
    expect(product().playwright).toEqual({ version, image: `mcr.microsoft.com/playwright:v${version}-noble` });
    expect(readText(PRODUCT_PROVENANCE_FILE)).not.toMatch(/\/Users\/|\/home\/|\/work\/|file:\/|pending-review/);
  });
  it('the page does not draw a state the same way in both themes: the theme was read', () => {
    const byName = new Map(product().shots.map((s) => [s.name, s.sha256]));
    for (const state of PRODUCT_STATES) {
      expect(byName.get(productShotName(state, 'dark')), state).not.toBe(byName.get(productShotName(state, 'light')));
    }
  });
});
