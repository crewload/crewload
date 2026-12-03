// Facts of the screen kit that the tests and the shots of the mock share: the fonts have one home, and the baselines of the specimen
// are shot from a page built from the accepted mock (scripts/e2e-linux.sh --shoot-mock <folder> e2e-mock/shoot-kit.spec.ts).
import { MOCK_BASELINES_DIR } from './map-contract.js';
import type { KitPicture } from './kit-capture.js';

export const KIT_FONTS_DIR = 'packages/kit/fonts';
export const KIT_CONTENT_FILE = 'packages/kit/harness/specimen/content.mjs';
export const KIT_PROVENANCE_FILE = `${MOCK_BASELINES_DIR}/KIT-PROVENANCE.json`;
// What the folder of the mock handed to the shot holds besides the pages of the mock: the page of the specimen and the facts of its build.
export const KIT_ORACLE_PAGE = 'kit-specimen.html';
export const KIT_ORACLE_FACTS = 'kit-oracle.json';

export interface KitShot {
  theme: 'light' | 'dark';
  viewport: { width: number; height: number };
}

export const KIT_SHOTS: readonly KitShot[] = (['light', 'dark'] as const).flatMap((theme) =>
  [{ width: 1440, height: 900 }, { width: 390, height: 844 }].map((viewport) => ({ theme, viewport })),
);
export const kitShotName = (shot: KitShot): string => `kit-${shot.theme}-${shot.viewport.width}`;

export interface KitOracleFacts {
  builder: string;
  builderSha256: string;
  libSha256: string;
  contentSha256: string;
}

export interface KitProvenanceShot extends KitShot {
  name: string;
  file: string;
  sha256: string;
  size: { width: number; height: number };
  picture: PackedPicture;
}

export interface KitProvenance {
  source: 'mock';
  playwright: { version: string; image: string };
  oracle: KitOracleFacts;
  // the page of the agent map the folder of the mock held, so that the folder is tied to the one the map was shot from
  mockDefault: { file: string; sha256: string };
  page: { file: string; sha256: string };
  // every value of a style row, once; a packed row names its value by index
  values: string[];
  shots: KitProvenanceShot[];
}

// The picture as stored: every row of styles is `name\tindex` into `values` (many elements look alike, in many states).
export type PackedPicture = KitPicture;

const SPLIT = / (?=[^ ]*\|)/;

// Packs the style rows of a picture against a growing list of values; the dom rows stay as they are.
export function packPicture(picture: KitPicture, values: string[]): PackedPicture {
  const index = (row: string): string => {
    const at = row.search(SPLIT);
    const value = row.slice(at + 1);
    let n = values.indexOf(value);
    if (n < 0) n = values.push(value) - 1;
    return `${row.slice(0, at)}\t${n}`;
  };
  return {
    dom: picture.dom,
    styles: picture.styles.map(index),
    hover: Object.fromEntries(Object.entries(picture.hover).map(([k, rows]) => [k, rows.map(index)])),
    focus: picture.focus.map(index),
    open: picture.open.map(index),
  };
}

export function unpackPicture(packed: PackedPicture, values: readonly string[]): KitPicture {
  const row = (line: string): string => {
    const [name, n] = line.split('\t');
    const value = values[Number(n)];
    if (value === undefined) throw new Error(`unpackPicture: no value ${n}`);
    return `${name} ${value}`;
  };
  return {
    dom: packed.dom,
    styles: packed.styles.map(row),
    hover: Object.fromEntries(Object.entries(packed.hover).map(([k, rows]) => [k, rows.map(row)])),
    focus: packed.focus.map(row),
    open: packed.open.map(row),
  };
}
