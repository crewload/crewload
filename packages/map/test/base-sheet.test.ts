// N4-27 (the host half): the stand puts the resets of the page of the accepted mock between the tokens and the CSS of the picture.
// The copy is a file with a recorded hash and a recorded cut; this test proves the file is the one described, holds the resets the window
// and the list need, holds nothing of the picture (that is MAP_CSS), and comes from the same file of the mock as MAP_CSS does.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAP_CSS_STAMP } from '../src/map-css.js';
import { MAP_DIR } from './tsc-helper.js';

const HARNESS = join(MAP_DIR, 'harness');
const FILE = join(HARNESS, 'base.css');
const text = readFileSync(FILE, 'utf8');
const provenance = JSON.parse(readFileSync(join(HARNESS, 'base.PROVENANCE.json'), 'utf8')) as {
  source: { file: string; export: string; sha256: string; fileSha256: string };
  rewrite: { from: string; to: string }[];
  file: string;
  sha256: string;
};

describe('the copy of the resets of the page (N4-27)', () => {
  it('is the file the provenance describes: hash, one cut, names without a path', () => {
    expect(createHash('sha256').update(readFileSync(FILE)).digest('hex')).toBe(provenance.sha256);
    expect(provenance.file).toBe('base.css');
    expect(provenance.source.export).toBe('BASE_CSS');
    expect(provenance.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(provenance.rewrite).toHaveLength(1);
    // Words of a private setup, built from pieces: this file must not contain them whole (S18).
    const private_ = ['/Us' + 'ers/', 'pending-' + 'review', 'resources' + '/', 'webappski' + '-ops'];
    for (const word of private_) expect(JSON.stringify(provenance).includes(word), word).toBe(false);
  });

  it('comes from the same file of the mock as the CSS of the module (one lib.mjs, one hash)', () => {
    expect(provenance.source.fileSha256).toBe(MAP_CSS_STAMP.sha256);
  });

  it('holds the resets the window, the list and the title read, and nothing of the picture or of the page components', () => {
    for (const reset of ['*{box-sizing:border-box}', 'body{margin:0', 'h1,h2,h3,h4{margin:0', 'p{margin:0}', ':focus-visible{outline', 'a{color:var(--link-color)']) {
      expect(text, reset).toContain(reset);
    }
    expect(text).not.toMatch(/\.wa-btn|\.cl-|prefers-color-scheme|@import|url\(/);
  });
});

describe('a page of the stand, built (N4-27)', () => {
  // The stand is built the way the server builds it, from the built module; the pages are read back as text.
  const built = async (): Promise<{ dir: string; pages: { name: string; file: string }[] }> => {
    const { buildStand } = (await import(pathToFileURL(join(HARNESS, 'build.mjs')).href)) as {
      buildStand: (options: { outDir: string }) => Promise<{ pages: { name: string; file: string }[] }>;
    };
    const dir = mkdtempSync(join(tmpdir(), 'crewload-stand-'));
    return { dir, pages: (await buildStand({ outDir: dir })).pages };
  };
  const readPage = (dir: string, pages: { name: string; file: string }[], name: string): string => {
    const entry = pages.find((page) => page.name === name);
    if (!entry) throw new Error(`no ${name} page in the built stand`);
    return readFileSync(join(dir, entry.file), 'utf8');
  };

  it('lays the sheets in the order of the page of the mock: fonts, tokens, resets, the card of the host, then the CSS of the module', async () => {
    const { dir, pages } = await built();
    try {
      const html = readPage(dir, pages, 'default-dark');
      const first = (rule: string): number => html.indexOf(rule);
      const fonts = first('@font-face');
      const tokens = first(readFileSync(join(HARNESS, 'tokens.css'), 'utf8').trim());
      const resets = first(text.trim());
      const host = first(readFileSync(join(HARNESS, 'host.css'), 'utf8').trim());
      const module_ = first('.cl-map{position:relative');
      const order = [fonts, tokens, resets, host, module_];
      expect(order.every((at) => at >= 0), String(order)).toBe(true);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives the theme only as the option of renderMap: the page carries no attribute, the root of the picture carries it', async () => {
    const { dir, pages } = await built();
    try {
      for (const name of ['default-dark', 'default-light', 'empty-dark', 'empty-light']) {
        const html = readPage(dir, pages, name);
        const theme = name.endsWith('dark') ? 'dark' : 'light';
        expect(html, name).not.toMatch(/<html[^>]*data-theme/);
        expect(html, name).not.toMatch(/<body[^>]*data-theme/);
        const classes = name.startsWith('empty') ? 'cl-artmap cl-artcore' : 'cl-map cl-artmap';
        expect(html, name).toContain(`class="${classes}" data-theme="${theme}"`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('is self-contained: no address of the outside world in a page, a sheet or a font rule', async () => {
    const { dir, pages } = await built();
    try {
      for (const { name } of pages) {
        const html = readPage(dir, pages, name);
        expect(html, name).not.toMatch(/@import|url\(\s*['"]?(https?:)?\/\/|(src|href)=["'](https?:)?\/\//);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Q-1 of 01.12 (FINDINGS Н4-28): the card the mock puts the map in. The copy is three whole lines of the mock with a recorded hash; the
// tokens it reads must exist (a missing one would turn the padding into nothing without a word), and it carries no channel of the theme.
describe('the copy of the card of the host (Q-1, N4-28)', () => {
  const hostText = readFileSync(join(HARNESS, 'host.css'), 'utf8');
  const hostProvenance = JSON.parse(readFileSync(join(HARNESS, 'host.PROVENANCE.json'), 'utf8')) as {
    source: { file: string; lines: string; linesSha256: string; fileSha256: string };
    tokensRead: string[];
    rewrite: unknown[];
    file: string;
    sha256: string;
  };

  it('is the file the provenance describes: hash, three whole lines, no rewrite, names without a path', () => {
    expect(createHash('sha256').update(readFileSync(join(HARNESS, 'host.css'))).digest('hex')).toBe(hostProvenance.sha256);
    expect(hostProvenance.file).toBe('host.css');
    expect(hostProvenance.source.lines).toBe('122-124');
    expect(hostProvenance.source.linesSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(hostProvenance.source.fileSha256).toBe(provenance.source.fileSha256);
    expect(hostProvenance.rewrite).toEqual([]);
    expect(hostText.trim().split('\n')).toHaveLength(3);
    const private_ = ['/Us' + 'ers/', 'pending-' + 'review', 'resources' + '/', 'webappski' + '-ops'];
    for (const word of private_) expect(JSON.stringify(hostProvenance).includes(word), word).toBe(false);
  });

  it('reads only tokens the copy of the tokens defines, and carries no channel of the theme', () => {
    const tokens = readFileSync(join(HARNESS, 'tokens.css'), 'utf8');
    const light = tokens.slice(0, tokens.indexOf('[data-theme="dark"]'));
    const read = [...new Set([...hostText.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1] ?? ''))];
    expect(read.sort()).toEqual([...hostProvenance.tokensRead].sort());
    expect(read.length).toBeGreaterThan(2);
    expect(read.filter((name) => !light.includes(`${name}:`))).toEqual([]);
    expect(hostText).not.toMatch(/data-theme|prefers-color-scheme|\.cl-/);
  });
});
