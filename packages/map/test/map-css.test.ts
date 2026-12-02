// S1e (slice 4 of N4, commit 3): the CSS that `renderMap` hands out draws everything the module puts into its markup. The bytes against
// the mock are checked by the script of the card (verify-map-css-3b); here each piece keeps its own promise. Every check reads the
// CSS the way a page gets it, from `renderMap(...).css`, not from one constant: a rule that is not in that string is not on the page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_CSS, LIGHT } from '../src/art.js';
import { renderMap } from '../src/render.js';
import type { MapOptions, TreeModel } from '../src/types.js';
import { blockOf, declarations } from './css-helper.js';
import { MAP_DIR } from './tsc-helper.js';

interface Fixture {
  readonly model: TreeModel;
  readonly options: Omit<MapOptions, 'theme'>;
}
const fixture = (name: string): Fixture => JSON.parse(readFileSync(join(MAP_DIR, 'fixtures', `${name}.json`), 'utf8')) as Fixture;

const css = renderMap(fixture('empty').model, { theme: 'dark' }).css;
// The part of the CSS that is not the picture's own (`ART_CSS`): what the mock keeps in the base sheet of its pages.
const mapPart = css.endsWith(ART_CSS) ? css.slice(0, css.length - ART_CSS.length) : '';

// Every class the module can put into its markup: the four fixtures, both themes, the window of one branch open.
function classesInMarkup(): Set<string> {
  const found = new Set<string>();
  const inputs: [string, Partial<MapOptions>][] = [['n1-default', {}], ['many', {}], ['empty', {}], ['branch-window', { open: 'web-app' }]];
  for (const [name, extra] of inputs) {
    const fx = fixture(name);
    for (const theme of ['dark', 'light'] as const) {
      const { html } = renderMap(fx.model, { ...fx.options, ...extra, theme });
      for (const m of html.matchAll(/class="([^"]*)"/g)) for (const c of (m[1] ?? '').split(/\s+/)) if (c) found.add(c);
    }
  }
  return found;
}

// Classes that the mock draws with no rule of their own, either (marks for a script, groups): the inventory of the card
// (inventory-3b.log) found a rule for every other class in the markup of the module, in the mock's sheets.
const NO_RULE_IN_THE_MOCK = ['cl-proxy', 'gl', 'lb', 'lf-sub', 'sun', 'twigs'];

const hasRule = (sheet: string, cls: string): boolean => new RegExp(`\\.${cls.replace(/-/g, '\\-')}(?![\\w-])`).test(sheet);

describe('every class of the markup has a rule in the CSS of the module (S1e)', () => {
  const classes = classesInMarkup();

  it('the markup has the classes of the picture and of the window, the list and the buttons', () => {
    expect(classes.size).toBeGreaterThan(100);
    for (const c of ['cl-blist', 'cl-bl', 'cl-bx', 'cl-lk', 'cl-ic', 'cl-cells', 'cl-acts', 'cl-sub', 'cl-pop', 'cl-mapsvg', 'compact', 'wide']) expect(classes.has(c), c).toBe(true);
  });

  it('gives the CSS as the picture part after the map part, and the map part is there', () => {
    expect(css.endsWith(ART_CSS)).toBe(true);
    expect(mapPart.length).toBeGreaterThan(1500);
  });

  it('draws every class that the mock draws: a rule for each name, but the ones the mock leaves bare', () => {
    const bare = [...classes].filter((c) => !hasRule(css, c)).sort();
    expect(bare).toEqual([...NO_RULE_IN_THE_MOCK].sort());
  });
});

describe('the map part stays inside the picture (S1e)', () => {
  const rules = [...mapPart.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [(m[1] ?? '').trim(), m[2] ?? ''] as const);
  const selectors = rules.flatMap(([s]) => s.replace(/^@container[^{]*/, '').split(',').map((p) => p.trim())).filter(Boolean);

  it('reads no :root, html, body or universal selector, and no media query', () => {
    expect(mapPart).not.toMatch(/:root|prefers-color-scheme|@media|(^|[\s,}])(html|body)\b|(^|[\s,}])\*\s*\{/);
    expect(selectors.length).toBeGreaterThan(20);
  });

  it('every selector begins with a class of the module or with the root of the picture: nothing of the page is restyled', () => {
    expect(selectors.filter((s) => !/^(\.cl-|:where\(\.cl-artmap\)\s)/.test(s))).toEqual([]);
  });

  it('carries the two things the mock keeps on the whole page, the pointer of the click targets and the utility classes, but behind the root', () => {
    for (const s of [':where(.cl-artmap) [data-branch]', ':where(.cl-artmap) [data-card]', ':where(.cl-artmap) .t2', ':where(.cl-artmap) .sm']) expect(selectors, s).toContain(s);
  });
});

describe('every variable that the map part reads resolves (S1e)', () => {
  const read = [...new Set([...mapPart.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1] ?? ''))];
  // The tokens file has more than one :root block (type and space, then colour): the names of all of them, as tokens.test.ts reads them.
  const tokenText = readFileSync(join(MAP_DIR, '..', 'kit', 'tokens', 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = new Map([...tokenText.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => [':root', ':root, [data-theme="light"]'].includes((m[1] ?? '').trim())).flatMap((m) => [...declarations(m[2] ?? '')]));
  const light = declarations(LIGHT);

  it('reads variables of the design system and of the picture', () => {
    expect(read.length).toBeGreaterThan(10);
  });

  it('defines each --cl-* name in the light set of the picture and each other name in the tokens of the design system', () => {
    const missing = read.filter((name) => (name.startsWith('--cl-') ? !light.has(name) : !tokens.has(name)));
    expect(missing).toEqual([]);
  });
});

describe('the narrow screen shows the list and hides the picture, the wide one the other way (S1e)', () => {
  it('by default the compact picture and the list are hidden', () => {
    expect(mapPart).toMatch(/\.cl-mapsvg\.compact\{display:none\}/);
    expect(mapPart).toMatch(/\.cl-blist\{display:none;/);
  });

  it('inside the container of 720 px or less the wide picture is hidden, the compact one and the list are shown, the window falls into the flow', () => {
    const queries = [...mapPart.matchAll(/@container[^{]*/g)].map((m) => m[0].trim());
    expect(queries).toEqual(['@container (max-width:720px)']);
    const body = blockOf(mapPart, '@container (max-width:720px)') ?? '';
    expect(body).toContain('.cl-mapsvg.wide{display:none}');
    expect(body).toContain('.cl-mapsvg.compact{display:block}');
    expect(body).toContain('.cl-blist{display:block}');
    expect(body).toMatch(/\.cl-pop\{position:static!important;transform:none!important;/);
  });

  it('makes the root of the picture the container', () => {
    expect(mapPart).toMatch(/\.cl-map\{position:relative;container-type:inline-size\}/);
  });
});

// The three inline styles the mock's window carries (N4-23) are rules here, under `.cl-pop`: the window is the only place the inline style acted in.
// Each rule has to beat the rule it replaces by weight, not by place in the sheet (the sheet is the host's to reorder).
const MOVED = [
  { rule: '.cl-pop .cl-acts{margin-top:8px}', over: '.cl-acts' },
  { rule: '.cl-pop .cl-acts .cl-lk{font-weight:400}', over: '.cl-lk' },
  { rule: '.cl-pop .cl-acts + .cl-sub{margin-top:6px}', over: '.cl-pop .cl-sub' },
] as const;
// Weight of a selector made of classes and combinators: the number of classes (the module's selectors have no ids, attributes or tags that count here).
const weight = (selector: string): number => (selector.replace(/:where\([^)]*\)/g, '').match(/\./g) ?? []).length;
const ruleLines = mapPart.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').flatMap((l) => l.split(/(?<=\})\s+(?=[.:@])/)).map((l) => l.trim()).filter(Boolean);

describe('the three inline styles of the window live in the CSS of the map (S1f, N4-23)', () => {
  it('each is a rule of the map part, once, written as the card says', () => {
    for (const { rule } of MOVED) expect(ruleLines.filter((l) => l === rule), rule).toHaveLength(1);
  });

  it('each stays inside the window: its selector begins with .cl-pop, so a link or a line outside it is not touched', () => {
    // Found by what they set, not by the text the card gives: any rule of the sheet that sets just one of these three values.
    const bodies = ['{margin-top:8px}', '{font-weight:400}', '{margin-top:6px}'];
    const found = ruleLines.filter((l) => bodies.some((b) => l.endsWith(b)));
    expect(found).toHaveLength(3);
    for (const l of found) expect(l.startsWith('.cl-pop '), l).toBe(true);
  });

  it('each outweighs the rule it replaces the inline style of, so the sheet can be reordered without changing the window', () => {
    for (const { rule, over } of MOVED) {
      const selectorOf = (l: string): string => l.slice(0, l.indexOf('{'));
      expect(ruleLines.filter((l) => l === rule), rule).toHaveLength(1);
      const theirs = ruleLines.filter((l) => selectorOf(l) === over);
      expect(theirs, over).toHaveLength(1);
      expect(weight(selectorOf(rule)), rule).toBeGreaterThan(weight(over));
    }
  });

  it('the closing line is the one right after the list of lines: the sentence in place of the chart is not moved', () => {
    expect(mapPart).toContain('.cl-pop .cl-acts + .cl-sub{');
    expect(mapPart).not.toMatch(/\.cl-pop \.cl-sub\{[^}]*margin-top:6px/);
    expect(mapPart).not.toMatch(/\.cl-pop \.cl-acts \.cl-sub\{/);
  });

  it('no inline style of the whole picture sets a margin or a weight: the window\'s three are gone from the markup, in every fixture and both themes', () => {
    for (const [name, extra] of [['n1-default', {}], ['many', {}], ['empty', {}], ['branch-window', { open: 'web-app' }]] as [string, Partial<MapOptions>][]) {
      const fx = fixture(name);
      for (const theme of ['dark', 'light'] as const) {
        const { html } = renderMap(fx.model, { ...fx.options, ...extra, theme });
        expect([...html.matchAll(/style="([^"]*)"/g)].map((m) => m[1] ?? '').filter((v) => /margin|font-weight/.test(v)), `${name} ${theme}`).toEqual([]);
      }
    }
  });
});

describe('the stamp of the source (S1e)', () => {
  it('names the sheet the rules were carried from and its hash, and the lines that were left behind', async () => {
    const mod = (await import('../src/map-css.js')) as { MAP_CSS_STAMP: { sha256: string; carried: string; left: string } };
    expect(mod.MAP_CSS_STAMP.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(mod.MAP_CSS_STAMP.carried).toMatch(/^\d+(-\d+)?(,\d+(-\d+)?)*$/);
    expect(mod.MAP_CSS_STAMP.left.length).toBeGreaterThan(10);
  });

  it('names the three rules that are not lines of the mock, so a reader of the stamp knows what the byte-for-byte check lets through (N4-23)', async () => {
    const mod = (await import('../src/map-css.js')) as { MAP_CSS_STAMP: { moved?: string } };
    expect(mod.MAP_CSS_STAMP.moved ?? '').toContain('N4-23');
    expect(mod.MAP_CSS_STAMP.moved ?? '').toContain('.cl-pop .cl-acts');
  });
});
