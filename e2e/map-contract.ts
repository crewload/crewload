// The one place that names the stand of the map module: where it listens, where its pages are written and
// what a spec reads on them. A spec never spells a port, a path or a selector on its own.

export const STAND_HOST = '127.0.0.1';
export const STAND_PORT = 4318;
export const STAND_ORIGIN = `http://${STAND_HOST}:${STAND_PORT}`;

// Written by packages/map/harness/build.mjs; the server builds before it listens.
export const STAND_OUT = 'packages/map/harness/out';
export const MANIFEST_FILE = 'manifest.json';

// The fonts page: one sample per family the stand draws with, in the weight the map uses.
export const FONT_SAMPLES = [
  { family: 'Montserrat', weight: 600 },
  { family: 'JetBrains Mono', weight: 500 },
] as const;

// The table of the pages that draw the map (a fixture and a theme each) and the folder of the fixtures. Both are files of
// the repository, so a spec reads them when it is loaded; the manifest is not, it exists only once the stand is built.
export const PAGES_FILE = 'packages/map/harness/pages.json';
export const FIXTURES_DIR = 'packages/map/fixtures';

export const SELECTORS = {
  fontSample: '[data-font-sample]',
  // The root of the picture (the core alone carries `.cl-artcore` on it; a map with branches carries `.cl-map`) and the picture itself.
  root: '.cl-artmap',
  // The card of the host the stand draws the map in (harness/host.css, Q-1 of 01.12): the page and the card follow the theme of the root.
  card: '.portal-card',
  themed: '[data-theme]',
  map: '.cl-map',
  picture: '.cl-mapsvg.wide',
  // The window of one branch, by the id the caller opens; the others are hidden and so are never matched by it.
  pop: (id: string): string => `.cl-pop[data-pop="${id}"]`,
  popTitle: 'h3',
  popFirstSub: 'div.cl-sub',
  popList: 'ul.cl-acts',
  popLineButton: 'ul.cl-acts .cl-lk',
  popClosing: 'p.cl-sub',
} as const;

// The four styles of the window that the mock wrote inline and that the CSS of the module carries as rules (N4-23): what the
// computed style of the open window must say. The resets are the host's (harness/base.css): the three below hold only with them.
export const WINDOW_RULES = [
  { name: 'the list of lines sits 8px under the facts', selector: SELECTORS.popList, property: 'margin-top', value: '8px' },
  { name: 'the button of a line is regular, not the 600 of a link', selector: SELECTORS.popLineButton, property: 'font-weight', value: '400' },
  { name: 'the closing line sits 6px under the list', selector: SELECTORS.popClosing, property: 'margin-top', value: '6px' },
  { name: 'the line under the title sits 2px under it (the rule of the closing line did not leak to its neighbour)', selector: SELECTORS.popFirstSub, property: 'margin-top', value: '2px' },
] as const;

export const RESET_RULES = [
  { name: 'the title of the window has no margin of its own (h3 reset)', selector: SELECTORS.popTitle, property: 'margin-top', value: '0px' },
  { name: 'the closing line has no margin under it (p reset)', selector: SELECTORS.popClosing, property: 'margin-bottom', value: '0px' },
  { name: 'the window counts its padding inside its width (box-sizing reset)', selector: '', property: 'box-sizing', value: 'border-box' },
] as const;

export type Theme = 'light' | 'dark';

export interface PageRow {
  name: string;
  fixture: string;
  theme: Theme;
}

export interface FixtureFile {
  model: { nodes: { id: string }[] };
  options: { open?: string };
}

// An address no stand page may ever reach; the guard of e2e/fixtures.ts blocks it and names it.
export const OUTSIDE_URL = 'https://fonts.googleapis.com/css2?family=Montserrat';

export interface ManifestPage {
  name: string;
  file: string;
}

export interface Manifest {
  pages: ManifestPage[];
}
