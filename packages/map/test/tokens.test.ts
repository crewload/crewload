// S1 (the host half): the stand draws the picture with the tokens of the Webappski design system, copied from the
// accepted mock and rewritten in three places so the theme comes from the root of the picture, not from the page.
// The copy is an exact file with a recorded hash; every token the picture reads is in it. The dark block also answers the page that holds a
// dark picture (rewrite 4, Q-1 of 01.12): the host of the stand follows the theme the module wrote on the root, with no second channel.
const DARK = '[data-theme="dark"], :root:has(.cl-artmap[data-theme="dark"])';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_RULES } from '../src/art.js';
import { MAP_DIR } from './tsc-helper.js';
import { declarations } from './css-helper.js';

const FILE = join(MAP_DIR, 'harness', 'tokens.css');
const text = readFileSync(FILE, 'utf8');
const provenance = JSON.parse(readFileSync(join(MAP_DIR, 'harness', 'tokens.PROVENANCE.json'), 'utf8')) as {
  source: { file: string; export: string; sha256: string; kitStamp: string };
  rewrite: { from: string; to: string }[];
  file: string;
  sha256: string;
};

// The rules of the file, in order, as [selector, body]; there is no nesting once the comments are gone.
const rules = [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? '').trim(), m[2] ?? ''] as const);
const names = (selector: string): Set<string> => new Set(rules.filter(([s]) => s === selector).flatMap(([, body]) => [...declarations(body).keys()]));

describe('the copy of the tokens of the design system (S1)', () => {
  it('is the file the provenance describes: hash, names without a path, four rewrites', () => {
    expect(createHash('sha256').update(readFileSync(FILE)).digest('hex')).toBe(provenance.sha256);
    expect(provenance.file).toBe('tokens.css');
    expect(provenance.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(provenance.source.export).toBe('TOKENS_CSS');
    expect(provenance.rewrite).toHaveLength(4);
    // Words of a private setup, built from pieces: this file must not contain them whole (S18).
    const private_ = ['/Us' + 'ers/', 'pending-' + 'review', 'resources' + '/', 'webappski' + '-ops'];
    for (const word of private_) expect(JSON.stringify(provenance).includes(word), word).toBe(false);
  });

  it('takes the theme from the root of the picture: light on :root, dark on the root of the picture and on the page that holds it, no page query', () => {
    expect(text).not.toMatch(/prefers-color-scheme|:root\[data-theme|data-theme="light"/);
    expect(rules.filter(([s]) => s === DARK)).toHaveLength(1);
    expect(text.match(/data-theme/g)).toHaveLength(2);
    expect(rules.some(([s]) => s === ':root')).toBe(true);
    expect(text).not.toMatch(/--cl-/);
  });

  it('redefines in dark only names that light defines, and redefines some', () => {
    const light = names(':root');
    const dark = names(DARK);
    expect(dark.size).toBeGreaterThan(10);
    expect([...dark].filter((name) => !light.has(name))).toEqual([]);
  });

  it('defines every token of the design system that the CSS of the picture reads', () => {
    // The glint reads its path from variables that the markup sets on each element (style="--x0:…"), not from tokens.
    const inline = /^--[xy][0-4]$/;
    const read = new Set([...ART_RULES.matchAll(/var\((--(?!cl-)[\w-]+)/g)].map((m) => m[1] ?? '').filter((name) => !inline.test(name)));
    expect(read.size).toBeGreaterThan(10);
    const light = names(':root');
    expect([...read].filter((name) => !light.has(name))).toEqual([]);
  });
});
