import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as helpers from '../src/index.js';

// K9: the specimen is the page the look of the kit is compared on, so what it does not draw is compared by nothing.
const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
type Specimen = (h: typeof helpers) => string;
const load = async (): Promise<Specimen> =>
  ((await import(pathToFileURL(join(KIT, 'harness/specimen/content.mjs')).href)) as { default: Specimen }).default;
const classesOfSheet = (css: string): string[] => [
  ...new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((m) => m[1] ?? '')),
];
const classesOfMarkup = (html: string): Set<string> => new Set([...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => (m[1] ?? '').split(/\s+/)));

describe('the specimen of the screen kit (K9)', () => {
  it('reads the classes of the selectors, not of a comment or a number (control)', () => {
    expect(classesOfSheet('/* .gone */ .a-1{margin:.5em}\n.b__c--d:hover>.e{}')).toEqual(['a-1', 'b__c--d', 'e']);
  });
  it('draws every class of the two sheets', async () => {
    const drawn = classesOfMarkup((await load())(helpers));
    const wanted = ['base.css', 'reset.css'].flatMap((f) => classesOfSheet(readFileSync(join(KIT, 'styles', f), 'utf8')));
    expect(wanted.length).toBeGreaterThan(60);
    expect(wanted.filter((c) => !drawn.has(c))).toEqual([]);
  });
  it('draws with every markup helper it is given, so that another implementation of them is compared too', async () => {
    const called = new Set<string>();
    const spied = Object.fromEntries(
      Object.entries(helpers).map(([name, fn]) => [
        name,
        (...args: unknown[]) => {
          called.add(name);
          return (fn as (...a: unknown[]) => string)(...args);
        },
      ]),
    ) as unknown as typeof helpers;
    (await load())(spied);
    // the specimen is the body of a page: the shell around it is not a thing it draws
    expect([...called].sort()).toEqual(Object.keys(helpers).filter((k) => k !== 'page').sort());
  });
});
