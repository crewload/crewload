import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderMap } from '#map';
import { FONT_FILES } from '../scripts/check-pack.mjs';
import { renderPage } from '../src/panel.js';
import { ASSETS } from '../src/server.js';
import { buildModel } from '../src/view.js';
import type { Row, Snapshot } from '../src/watch.js';

// The page of this machine as the text the server gives (card N3, slice c, second part B2: C6 and C8 of the test design). What the page looks
// like is the business of the e2e specs; here the order of its parts and the table of its addresses are read in the text, where the browser
// would only show a page that happens to work.
const rows: Row[] = [
  { id: 's1', state: 'waiting', project: 'api' },
  { id: 's2', state: 'working', project: 'web' },
];
const snapshot: Snapshot = { sessions: rows, waiting: rows.filter((r) => r.state === 'waiting') };

// The specifier is a variable: a literal that does not resolve fails the load of the whole file (the same as C7 in view.test.ts).
const SHEETS = '#kit/sheets';
const sheets = (): Promise<Record<'FONTS_CSS' | 'TOKENS_CSS' | 'RESET_CSS' | 'BASE_CSS' | 'THEME_JS', string>> => import(/* @vite-ignore */ SHEETS);

describe('C6 the parts of the page stand in the order of the stand that passed the mock (D8)', () => {
  it('the theme script, then the sheets: fonts, tokens, reset, base, and only then the CSS of the map', async () => {
    const { FONTS_CSS, TOKENS_CSS, RESET_CSS, BASE_CSS, THEME_JS } = await sheets();
    const html = renderPage(snapshot);
    const map = renderMap(buildModel(snapshot), { theme: 'light' });
    // Each part is looked up as its whole text, taken from the file of the kit or from the module, not from a marker of ours.
    const at = (name: string, text: string): number => {
      const found = html.indexOf(text);
      expect(found, `${name} is in the page`).toBeGreaterThan(-1);
      return found;
    };
    const order = [at('THEME_JS', THEME_JS), at('FONTS_CSS', FONTS_CSS), at('TOKENS_CSS', TOKENS_CSS), at('RESET_CSS', RESET_CSS), at('BASE_CSS', BASE_CSS), at('the CSS of the map', map.css)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
  it('the focus ring of reset.css stands before the CSS of the map, or the ring of the mock returns on the branches (Н4-27)', async () => {
    const { RESET_CSS } = await sheets();
    const ring = RESET_CSS.indexOf(':focus-visible');
    expect(ring).toBeGreaterThan(-1);
    const html = renderPage(snapshot);
    expect(html.indexOf(':focus-visible')).toBe(html.indexOf(RESET_CSS) + ring);
    expect(html.indexOf(renderMap(buildModel(snapshot), { theme: 'light' }).css)).toBeGreaterThan(html.indexOf(RESET_CSS));
  });
  it('the map comes after the sheets, its two scripts after it (the window first, then the picture), and the panel keeps its place', () => {
    const html = renderPage(snapshot);
    const map = renderMap(buildModel(snapshot), { theme: 'light' });
    const picture = html.indexOf(map.html);
    expect(picture).toBeGreaterThan(html.indexOf('</style>'));
    const win = html.indexOf(`<script>${map.js.window}</script>`);
    const art = html.indexOf(`<script>${map.js.picture}</script>`);
    expect(win).toBeGreaterThan(picture);
    expect(art).toBeGreaterThan(win);
    expect(html.match(/<div id="wf">/g)).toHaveLength(1);
    expect(html.match(/new EventSource\(/g)).toHaveLength(1);
  });
  it('draws the map of an empty machine too: the core and no branch', () => {
    const html = renderPage({ sessions: [], waiting: [] });
    expect(html).toContain('cl-artmap');
    expect(html).toContain('<div id="wf"></div>');
  });
});

describe('C8 the table of addresses of the server is the list of the package, and every url() of the page is in the table', () => {
  it('has one address for each file of check-pack and no other, each the file `dist/` holds', () => {
    // Both lists are literals: the table in src/server.ts and FONT_FILES in scripts/check-pack.mjs. A face added to one and not to the other fails here.
    expect(Object.keys(ASSETS).sort()).toEqual(FONT_FILES.map((file) => `/${basename(file)}`).sort());
    expect(Object.values(ASSETS).map((asset) => `dist/${asset.file}`).sort()).toEqual([...FONT_FILES].sort());
  });
  it('types the faces as fonts and the licence as text', () => {
    for (const [address, asset] of Object.entries(ASSETS)) {
      expect(asset.type, address).toBe(address.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8');
    }
  });
  it('every url() of the sheets of the page leads, from `/` and from `/waiting` alike, to an address of the table', async () => {
    const html = renderPage(snapshot);
    const urls = [...html.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)].map((m) => m[2]!).filter((u) => !u.startsWith('data:') && !u.startsWith('#'));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      for (const from of ['http://127.0.0.1:4760/', 'http://127.0.0.1:4760/waiting']) {
        expect(Object.keys(ASSETS), `${url} from ${from}`).toContain(new URL(url, from).pathname);
      }
    }
  });
});
