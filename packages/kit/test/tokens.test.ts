// K6 (criterion 6): the tokens of the kit. The file is the one its provenance names; it knows the theme only as an attribute, on the
// page or on a part of it, with no query of the browser and no selector of one stand; the colour block answers :root and
// [data-theme="light"], the dark block comes after it and redefines only names the light one defines.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const TOKENS = join(dirname(fileURLToPath(import.meta.url)), '..', 'tokens');
const text = readFileSync(join(TOKENS, 'tokens.css'), 'utf8');
const provenance = JSON.parse(readFileSync(join(TOKENS, 'PROVENANCE.json'), 'utf8')) as {
  source: { export: string; sha256: string };
  rewrite: { from: string; to: string }[];
  file: string;
  sha256: string;
};
const LIGHT = ':root, [data-theme="light"]';
const DARK = '[data-theme="dark"]';
// The rules of the file, in order, as [selector, body]; there is no nesting once the comments are gone.
const rules = [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? '').trim(), m[2] ?? ''] as const);
const names = (...selectors: string[]): Set<string> =>
  new Set(rules.filter(([s]) => selectors.includes(s)).flatMap(([, body]) => [...body.matchAll(/(?:^|;)\s*(--[\w-]+)\s*:/g)].map((m) => String(m[1]))));

describe('the tokens of the kit (K6)', () => {
  it('is the file the provenance describes: hash, the export it comes from, five rewrites', () => {
    expect(createHash('sha256').update(readFileSync(join(TOKENS, 'tokens.css'))).digest('hex')).toBe(provenance.sha256);
    expect(provenance.file).toBe('tokens.css');
    expect(provenance.source.export).toBe('TOKENS_CSS');
    expect(provenance.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(provenance.rewrite).toHaveLength(5);
  });
  it('takes the theme only from the attribute: no query of the browser, no selector of a stand, no name of the map', () => {
    expect(text).not.toMatch(/prefers-color-scheme|:has\(|:root\[data-theme|--cl-/);
  });
  it('has the geometry, then the light colours on :root and [data-theme="light"], then the dark ones on the attribute', () => {
    expect(rules.map(([s]) => s)).toEqual([':root', LIGHT, DARK]);
  });
  it('redefines in dark only names that light defines, and redefines some', () => {
    const light = names(':root', LIGHT);
    const dark = names(DARK);
    expect(dark.size).toBeGreaterThan(10);
    expect([...dark].filter((name) => !light.has(name))).toEqual([]);
  });
});
