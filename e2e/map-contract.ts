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

export const SELECTORS = {
  fontSample: '[data-font-sample]',
} as const;

// An address no stand page may ever reach; the guard of e2e/fixtures.ts blocks it and names it.
export const OUTSIDE_URL = 'https://fonts.googleapis.com/css2?family=Montserrat';

export interface ManifestPage {
  name: string;
  file: string;
}

export interface Manifest {
  pages: ManifestPage[];
}
