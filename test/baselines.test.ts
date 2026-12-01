import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import baselines from '../playwright.config.js';
import mockConfig from '../playwright.mock.config.js';
import { SNAPSHOT_DIR, SNAPSHOT_PATH_TEMPLATE } from '../e2e/baselines.js';
import {
  MOCK_BASELINES_DIR,
  MOCK_FILE,
  MOCK_MAX_PNG_BYTES,
  MOCK_PROVENANCE_FILE,
  MOCK_SHOTS,
  mockShotName,
  type MockProvenance,
} from '../e2e/map-contract.js';
import { readText, root } from './helpers.js';

// S8d: the baselines of the mock are the oracle of the stand (S1, S1b, S1d), so they are guarded like code: every PNG is the one the
// provenance names, shot in the image of the version the lock names, on linux, and nothing else lives in their folder.
const provenance = (): MockProvenance => JSON.parse(readText(MOCK_PROVENANCE_FILE)) as MockProvenance;
const sha256 = (path: string): string => createHash('sha256').update(readFileSync(join(root, path))).digest('hex');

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
  it('the folder holds the provenance and the PNGs the provenance names, no foreign file, no darwin shot', () => {
    const named = new Set(['PROVENANCE.json', ...provenance().shots.map((s) => s.file)]);
    const found = readdirSync(join(root, MOCK_BASELINES_DIR));
    expect(found.filter((f) => !named.has(f))).toEqual([]);
    expect(found.filter((f) => f.includes('-darwin'))).toEqual([]);
  });
  it('no PNG is larger than the limit', () => {
    for (const shot of provenance().shots) {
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
  it('the mock does not draw by the same name two ways: a shot of each theme differs (the theme was read)', () => {
    const p = provenance();
    const byName = new Map(p.shots.map((s) => [s.name, s.sha256]));
    for (const scene of ['default', 'branch-window', 'many', 'empty']) {
      expect(byName.get(`${scene}-dark-1440`), scene).not.toBe(byName.get(`${scene}-light-1440`));
    }
  });
});

describe('the fonts of the stand (S8d)', () => {
  const dir = join(root, 'packages/map/harness/fonts');
  it('every font file is at most 300 KB, and the licence of the fonts lies beside them', () => {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.woff2'))) expect(statSync(join(dir, file)).size, file).toBeLessThanOrEqual(300_000);
    expect(existsSync(join(dir, 'OFL.txt'))).toBe(true);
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
