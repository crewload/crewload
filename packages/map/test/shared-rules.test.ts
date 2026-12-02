// M1: some rules live in two places for now: the picture and the stand carry their own copy of rules the screen kit has. The two
// copies stay the same text, so that a change of one side alone is seen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP_CSS } from '../src/map-css.js';
import { MAP_DIR } from './tsc-helper.js';

const kit = (name: string): string => readFileSync(join(MAP_DIR, '..', 'kit', 'styles', name), 'utf8');
const base = kit('base.css');
const reset = kit('reset.css');
const host = readFileSync(join(MAP_DIR, 'harness', 'host.css'), 'utf8');

const lines = (css: string, rule: RegExp): string[] => css.split('\n').filter((line) => rule.test(line));
const body = (css: string, selector: RegExp): string | undefined => selector.exec(css)?.[1];

describe('rules the screen kit shares with the picture and the stand (M1)', () => {
  it.each(['.cl-lk', '.cl-ic'])('%s: the rule of the kit is the rule of the picture, byte for byte', (name) => {
    const rule = new RegExp(`^\\${name}\\{`);
    expect(lines(base, rule)).toHaveLength(1);
    expect(lines(base, rule)).toEqual(lines(MAP_CSS, rule));
  });
  it.each(['t2', 'sm'])('.%s: the declarations of the resets are the declarations under the picture', (name) => {
    const mine = body(reset, new RegExp(`(?:^|[\\s}])\\.${name}\\{([^}]*)\\}`, 'm'));
    expect(mine).toBeDefined();
    expect(mine).toBe(body(MAP_CSS, new RegExp(`:where\\(\\.cl-artmap\\) \\.${name}\\{([^}]*)\\}`)));
  });
  it('.portal-card: the card of the kit is the card of the stand, the narrow screen included', () => {
    const card = /(^|\{)\.portal-card\{/;
    expect(lines(host, card)).toHaveLength(2);
    expect(lines(base, card)).toEqual(lines(host, card));
  });
});
