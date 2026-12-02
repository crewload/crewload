// M2 (N18, Q-1.2): the stand, and only the stand, lets the page that holds a dark picture take the dark values. It rewrites the
// heading of the dark rule of the tokens of the kit, once, and refuses a sheet where that heading is not there exactly once.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAP_DIR } from './tsc-helper.js';

const { standTokens, buildStand } = (await import(pathToFileURL(join(MAP_DIR, 'harness', 'build.mjs')).href)) as {
  standTokens: (css: string) => string;
  buildStand: (options: { outDir: string }) => Promise<unknown>;
};
const HEAD = '[data-theme="dark"]';
const STAND = `${HEAD}, :root:has(.cl-artmap[data-theme="dark"])`;

describe('the dark rule of the stand (M2)', () => {
  it('rewrites the heading of the dark rule and nothing else, not the same words in a comment or in a value', () => {
    const css = `/* ${HEAD} { in a comment */\n:root, [data-theme="light"] { --note: '${HEAD}'; }\n${HEAD} {\n  color-scheme: dark;\n}\n`;
    expect(standTokens(css)).toBe(css.replace(`\n${HEAD} {`, `\n${STAND} {`));
  });
  it('refuses a sheet with no dark rule, and one with two', () => {
    expect(() => standTokens(':root { }\n')).toThrow(/exactly once, found 0/);
    expect(() => standTokens(`${HEAD} { }\n${HEAD} { }\n`)).toThrow(/exactly once, found 2/);
  });
  it('builds a page that carries the selector of the stand exactly once, with no theme on html', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload-stand-'));
    try {
      await buildStand({ outDir: dir });
      const html = readFileSync(join(dir, 'default-dark.html'), 'utf8');
      expect(html.match(/:has\(/g)).toHaveLength(1);
      expect(html).toContain(`\n${STAND} {`);
      expect(html).not.toMatch(/<html[^>]*data-theme/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
