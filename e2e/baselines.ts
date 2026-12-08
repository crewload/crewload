// Where a baseline PNG lives. Both the Playwright config and the mode that shoots the mock read this one
// template and this one directory, so the file a shot writes is exactly the file a spec reads back, whatever the
// testDir of the config that runs is (the shot of the mock has its own testDir, e2e-mock/).
//
// {snapshotDir} is SNAPSHOT_DIR, {arg} is the name a spec passes to toHaveScreenshot, {platform} is process.platform:
// the Playwright image runs linux, so only *-linux.png exists in git (the darwin ones are ignored).
export const SNAPSHOT_DIR = './e2e';
export const SNAPSHOT_PATH_TEMPLATE = '{snapshotDir}/__baselines__/{arg}-{platform}{ext}';

// G1: the baselines of the page the product serves (scripts/e2e-linux.sh --shoot-product writes them, e2e/page-snapshot.spec.ts compares).
// The provenance says which PNG was shot by which Playwright; `approved` stays false until the founder has looked at the shots.
export const PRODUCT_BASELINES_DIR = 'e2e/__baselines__/product';
export const PRODUCT_PROVENANCE_FILE = `${PRODUCT_BASELINES_DIR}/PRODUCT-PROVENANCE.json`;
export const PRODUCT_STATES = ['default', 'empty', 'stuck'] as const;
export const PRODUCT_THEMES = ['light', 'dark'] as const;
export const PRODUCT_WIDTH = 1440;
// The name of a shot: the spec passes ['product', `${name}.png`] to toHaveScreenshot, the file is `${name}-linux.png` in PRODUCT_BASELINES_DIR.
export const productShotName = (state: (typeof PRODUCT_STATES)[number], theme: (typeof PRODUCT_THEMES)[number]): string =>
  `${state}-${theme}-${PRODUCT_WIDTH}`;
export const PRODUCT_SHOTS: string[] = PRODUCT_STATES.flatMap((state) => PRODUCT_THEMES.map((theme) => productShotName(state, theme)));
// N7 (slice B): the picture of the README, `docs/map.png`, is a copy of this baseline (G1r shoots it, R18 compares the copy with it). It is not one of
// PRODUCT_SHOTS: no state and theme pair, no line in the provenance; the folder of the baselines names it on its own.
export const README_MAP_SHOT = 'readme-map-dark-1440';

export interface ProductProvenance {
  source: 'product';
  approved: boolean;
  playwright: { version: string; image: string };
  shots: { name: string; file: string; sha256: string }[];
}
