// K4: what the package holds after `npm run build`, and what its manifest says. Later slices add the styles, the theme
// and the tokens.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('layout of the kit (K4)', () => {
  it('has the built module, its types and the fonts after the build', () => {
    for (const file of ['dist/index.js', 'dist/index.d.ts', 'fonts/fonts.css', 'tokens/tokens.css', 'styles/reset.css', 'styles/base.css', 'theme.js']) expect(existsSync(join(KIT, file)), `${file}: missing (dist: run npm run build)`).toBe(true);
  });
  it('is a private module with no dependency of any kind', () => {
    const manifest = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')) as Record<string, unknown>;
    expect(manifest).toMatchObject({ private: true, type: 'module', main: 'dist/index.js', types: 'dist/index.d.ts' });
    expect(Object.keys(manifest).filter((k) => /dependencies/i.test(k))).toEqual([]);
  });
});
