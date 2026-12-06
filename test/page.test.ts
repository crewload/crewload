import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderMap } from '#map';
import { FONT_FILES } from '../scripts/check-pack.mjs';
import { renderPage } from '../src/panel.js';
import { ASSETS } from '../src/server.js';
import { STRINGS } from '../src/strings.js';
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
    const html = renderPage(snapshot, 4760);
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
    const html = renderPage(snapshot, 4760);
    expect(html.indexOf(':focus-visible')).toBe(html.indexOf(RESET_CSS) + ring);
    expect(html.indexOf(renderMap(buildModel(snapshot), { theme: 'light' }).css)).toBeGreaterThan(html.indexOf(RESET_CSS));
  });
  it('the map comes after the sheets, its two scripts after it (the window first, then the picture), and the panel keeps its place', () => {
    const html = renderPage(snapshot, 4760);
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
    const html = renderPage({ sessions: [], waiting: [] }, 4760);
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
    const html = renderPage(snapshot, 4760);
    const urls = [...html.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)].map((m) => m[2]!).filter((u) => !u.startsWith('data:') && !u.startsWith('#'));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      for (const from of ['http://127.0.0.1:4760/', 'http://127.0.0.1:4760/waiting']) {
        expect(Object.keys(ASSETS), `${url} from ${from}`).toContain(new URL(url, from).pathname);
      }
    }
  });
});

// The header of the page (card N3, slice c, second part B2b): the one place where a person reads which port this machine answers on, and the
// one line that says what Crewload does not do. The port is the one the server was bound to, given to the page; the page holds no number of its own.
const header = (html: string): string => /<header class="header">.*?<\/header>/s.exec(html)?.[0] ?? '';

describe('H the header names the port it is given and says that nothing leaves the machine', () => {
  it('H1 prints the port of the argument and no other address with a port, for the first, a middle and the last port of the range', () => {
    expect(STRINGS.headerWhere, 'the table of words holds the line of the header').toBeTypeOf('string');
    for (const port of [4760, 4763, 4770]) {
      const html = renderPage(snapshot, port);
      expect(header(html)).toContain(`<span class="cl-where">${STRINGS.headerWhere} · 127.0.0.1:${port}</span>`);
      expect(html.match(/127\.0\.0\.1:\d+/g), `port ${port}`).toEqual([`127.0.0.1:${port}`]);
    }
  });
  it('H2 stands once, before the map and the panel, with the wordmark, the quiet line, and the tip that the quiet line points at by its id', () => {
    for (const shown of [snapshot, { sessions: [], waiting: [] }]) {
      const html = renderPage(shown, 4761);
      expect(html.match(/<header /g)).toHaveLength(1);
      expect(html.indexOf('<header class="header">')).toBeGreaterThan(html.indexOf('<body'));
      expect(html.indexOf('</header>')).toBeLessThan(html.indexOf('<main class="cl-shell">'));
      const head = header(html);
      expect(head).toContain('<span class="cl-wordmark">Crewload</span>');
      expect(head).toContain(`<button type="button" class="cl-quiet" aria-describedby="tip-local">${STRINGS.headerQuiet}</button>`);
      expect(head).toContain(`<span role="tooltip" id="tip-local" class="cl-tip">${STRINGS.headerTip}</span>`);
      expect(html.match(/id="tip-local"/g)).toHaveLength(1);
      expect(head).toContain('data-theme-switch');
    }
  });
  it('H3 keeps the tip to what this card shows: no sentence about spend (the founder took it out, 06.12), no word about Codex or money', () => {
    const head = header(renderPage(snapshot, 4760));
    expect(head).not.toContain('Spend is an estimate');
    for (const word of ['Codex', '$', 'API prices', 'bill']) expect(head, word).not.toContain(word);
    expect(STRINGS.headerTip).toContain('Nothing leaves the machine');
    expect(STRINGS.headerQuiet).toBe('Local only · nothing is sent · no telemetry');
  });
});
