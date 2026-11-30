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

  it('lays the sheets in the order of the page of the mock: fonts, tokens, resets, then the CSS of the module', async () => {
    const { dir, pages } = await built();
    try {
      const html = readPage(dir, pages, 'default-dark');
      const first = (rule: string): number => html.indexOf(rule);
      const fonts = first('@font-face');
      const tokens = first(readFileSync(join(HARNESS, 'tokens.css'), 'utf8').trim());
      const resets = first(text.trim());
      const module_ = first('.cl-map{position:relative');
      expect([fonts, tokens, resets, module_].every((at) => at >= 0), String([fonts, tokens, resets, module_])).toBe(true);
      expect([fonts, tokens, resets, module_]).toEqual([fonts, tokens, resets, module_].sort((a, b) => a - b));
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
