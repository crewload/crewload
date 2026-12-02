// S1 (the host half): the stand draws the picture with the tokens of the screen kit (packages/kit/tokens; the file itself is held
// by the tests of the kit). Every token the CSS of the picture reads is defined there.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_RULES } from '../src/art.js';
import { MAP_DIR } from './tsc-helper.js';
import { declarations } from './css-helper.js';

const text = readFileSync(join(MAP_DIR, '..', 'kit', 'tokens', 'tokens.css'), 'utf8');
// The rules of the file, in order, as [selector, body]; there is no nesting once the comments are gone.
const rules = [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? '').trim(), m[2] ?? ''] as const);
const light = new Set(rules.filter(([s]) => s === ':root' || s === ':root, [data-theme="light"]').flatMap(([, body]) => [...declarations(body).keys()]));

describe('the tokens the picture reads (S1)', () => {
  it('defines every token of the design system that the CSS of the picture reads', () => {
    // The glint reads its path from variables that the markup sets on each element (style="--x0:…"), not from tokens.
    const inline = /^--[xy][0-4]$/;
    const read = new Set([...ART_RULES.matchAll(/var\((--(?!cl-)[\w-]+)/g)].map((m) => m[1] ?? '').filter((name) => !inline.test(name)));
    expect(read.size).toBeGreaterThan(10);
    expect([...read].filter((name) => !light.has(name))).toEqual([]);
  });
});
