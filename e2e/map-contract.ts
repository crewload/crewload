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
  // The window the mock draws open on load (one at most; the others carry `hidden`). Its id is the `data-pop` it carries.
  openPop: '.cl-pop:not([hidden])',
  // The button of a branch in the list under a narrow picture (the list is `display: none` at the wide one): the pointer and the focus on it show the window of the branch.
  branchButton: (id: string): string => `.cl-blist button[data-branch="${id}"]`,
  // What the pointer must not be over when it has left a window: a branch (the button, the hidden proxy) or a window; the next branch would show its own window.
  branchOrWindow: '[data-branch], .cl-pop',
  // The branch of the wide picture by its id (the compact one is drawn too, hidden at the wide width), its hub (the one stop of the branch for Tab) and the leaves; the tip of a leaf (one per map).
  wideBranch: (id: string): string => `svg.cl-art.wide [data-cl-branch="${id}"]`,
  hub: '.hubb',
  leaf: '.lf',
  tip: '.cl-ltip',
  // The wide picture itself, and what the script lights on it (S2a): the lit leaf, its twigs, the lit branch, the lit threads to the core (one per branch, `data-b` names the branch),
  // the class of the picture while anything is lit, the stops of Tab (the roving tabindex keeps one per branch) and the leaves of a branch with the twig each one hangs on.
  wideSvg: 'svg.cl-art.wide',
  // The root svg of the wide and of the compact picture, in the order of the markup (the wide one first).
  rootSvgs: 'svg.cl-art',
  litLeaf: '.lf.on',
  litTwig: '.twg.on',
  litBranch: '.br.act',
  litThread: '.lit-thr.act',
  thread: (id: string): string => `.lit-thr[data-b="${id}"]`,
  // The root svg of the compact picture (the one a phone shows), the pad of a leaf that the script grows to 24.8 px on an open cluster, and the button that gives the whole map back (S2f, S2g).
  compactSvg: 'svg.cl-art.compact',
  hit: '.lhit',
  zoomOut: '.cl-zoomout',
  tabStops: '[tabindex="0"]',
  tipHead: '.hd b',
  tipLines: 'div:not(.hd) > span',
} as const;

// The four styles of the window that the mock wrote inline and that the CSS of the module carries as rules (N4-23): what the
// computed style of the open window must say. The resets are the host's (packages/kit/styles/reset.css): the three below hold only with them.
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
  model: { nodes: { id: string; parent?: string; state?: string }[] };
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

// The shots of the mock (S1, S1b, S1d; test-design A): the pages of the accepted mock, shot by the mode `--shoot-mock` of
// scripts/e2e-linux.sh, are the baselines the stand is compared with. The folder, the provenance and the list of shots live here, so the
// mode that writes them (e2e-mock/shoot-mock.spec.ts), the specs that read them and the test that guards them (test/baselines.test.ts) agree.
export const MOCK_BASELINES_DIR = 'e2e/__baselines__/mock';
export const MOCK_PROVENANCE_FILE = `${MOCK_BASELINES_DIR}/PROVENANCE.json`;
// The environment variable the mode sets to the folder of the mock inside the container (mounted read-only); a path of this machine is never
// written into the repository (test/repo.test.ts, S18).
export const MOCK_DIR_ENV = 'CREWLOAD_MOCK_DIR';
export const MOCK_FILE = (scene: string): string => `n1-agent-map--${scene}.html`;
export const MOCK_MAX_PNG_BYTES = 2_500_000;

export interface MockShot {
  scene: 'default' | 'branch-window' | 'many' | 'empty';
  theme: Theme;
  viewport: { width: number; height: number };
}

const DESKTOP = { width: 1440, height: 900 } as const;
const PHONE = { width: 390, height: 844 } as const;

// The four scenes of the stand in both themes at 1440; `default` also at 390 (the compact picture and the list of branches under it).
export const MOCK_SHOTS: readonly MockShot[] = [
  ...(['default', 'branch-window', 'many', 'empty'] as const).flatMap((scene) =>
    (['dark', 'light'] as const).map((theme): MockShot => ({ scene, theme, viewport: DESKTOP })),
  ),
  ...(['dark', 'light'] as const).map((theme): MockShot => ({ scene: 'default', theme, viewport: PHONE })),
];

export const mockShotName = (shot: MockShot): string => `${shot.scene}-${shot.theme}-${shot.viewport.width}`;

// The open window of the mock (N4-29): it leaves the box of the picture, so the shot of the picture cuts it. The window is shot by itself, beside
// the picture, in the scene that draws it open, and its place is kept as the offset of its box from the box of the picture.
export interface MockWindowShot {
  scene: 'branch-window';
  theme: Theme;
  viewport: { width: number; height: number };
}

export const MOCK_WINDOW_SHOTS: readonly MockWindowShot[] = (['dark', 'light'] as const).map((theme): MockWindowShot => ({ scene: 'branch-window', theme, viewport: DESKTOP }));

export const mockWindowShotName = (shot: MockWindowShot): string => `${shot.scene}-${shot.theme}-${shot.viewport.width}-window`;

export interface MockProvenanceShot {
  name: string;
  scene: MockShot['scene'];
  theme: Theme;
  viewport: { width: number; height: number };
  file: string;
  sha256: string;
  box: { width: number; height: number };
  // Where the box of the picture started on the page of the mock (px from the corner of the viewport). The raster of a picture depends on the
  // fraction of its place, so the stand puts its picture on the same fraction before it is compared pixel by pixel (S1).
  origin: { x: number; y: number };
  animations: number;
  domSha256: string;
}

export interface MockProvenanceWindow {
  name: string;
  scene: MockWindowShot['scene'];
  theme: Theme;
  viewport: { width: number; height: number };
  file: string;
  sha256: string;
  // The `data-pop` of the window the mock drew open; it is the `options.open` of the fixture of the scene.
  id: string;
  box: { width: number; height: number };
  // Where the box of the window starts, from the corner of the box of the picture (the window may start left of it or above it).
  offset: { x: number; y: number };
}

export interface MockProvenance {
  source: 'mock';
  playwright: { version: string; image: string };
  pages: Record<string, { file: string; sha256: string }>;
  // The table of the DOM of a scene (dark theme, 1440): see e2e/dom-table.ts.
  dom: Record<string, string[]>;
  shots: MockProvenanceShot[];
  windows: MockProvenanceWindow[];
}
