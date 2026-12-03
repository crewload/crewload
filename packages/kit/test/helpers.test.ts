// K1: every branch of the markup helpers, against the literal output held in fixtures/helpers.json. The shell of a page
// has its own test (K2, page.test.ts).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as kit from '../src/index.js';

type Case = { fn: keyof typeof kit; args: unknown[]; expected: string };
const cases = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'helpers.json'), 'utf8')) as Case[];

describe('markup helpers (K1)', () => {
  it('covers every helper of the kit', () => {
    expect([...new Set(cases.map((c) => c.fn))].sort()).toEqual(Object.keys(kit).filter((k) => k !== 'esc' && k !== 'page').sort());
  });

  for (const [index, { fn, args, expected }] of cases.entries()) {
    it(`${index}: ${fn} ${JSON.stringify(args).slice(0, 80)}`, () => {
      expect((kit[fn] as (...a: unknown[]) => string)(...args)).toBe(expected);
    });
  }

  it('esc escapes the four characters of markup and leaves the apostrophe', () => {
    expect(kit.esc('a & b < c > d " e \' f')).toBe('a &amp; b &lt; c &gt; d &quot; e \' f');
  });
  it('esc turns nothing into an empty string and keeps a zero', () => {
    expect(kit.esc(null)).toBe('');
    expect(kit.esc(undefined)).toBe('');
    expect(kit.esc(0)).toBe('0');
  });
});
