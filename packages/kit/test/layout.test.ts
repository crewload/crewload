// K4: what `npm run build` leaves in the package, and what its manifest says. Later slices add the styles, the theme,
// the tokens and the fonts to the built folder.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('layout of the kit (K4)', () => {
  it('has the built module and its types after the build', () => {
    for (const file of ['dist/index.js', 'dist/index.d.ts']) expect(existsSync(join(KIT, file)), `${file}: run npm run build`).toBe(true);
  });
  it('is a private module with no dependency of any kind', () => {
    const manifest = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest).toMatchObject({ private: true, type: 'module', main: 'dist/index.js', types: 'dist/index.d.ts' });
    expect(Object.keys(manifest).filter((k) => /dependencies/i.test(k))).toEqual([]);
  });
});
