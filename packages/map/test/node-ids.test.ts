// S1d, the second half (slice 5a of N4): the picture hands every node of the model out under the id the model gave it, `data-node-id`.
// The ids are read from the fixture (its nodes), never written here as literals of the picture. A small leaf keeps its `data-lf` of the form
// `<leaf>-s<k>` (the twigs and the lit path find it by that name) and gets `data-node-id` as a second, separate attribute.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderMap } from '../src/render.js';
import type { MapOptions, Theme, TreeModel } from '../src/types.js';
import { MAP_DIR } from './tsc-helper.js';

interface Fixture {
  readonly model: TreeModel;
  readonly options: Omit<MapOptions, 'theme'>;
}
const load = (name: string): Fixture => JSON.parse(readFileSync(join(MAP_DIR, 'fixtures', `${name}.json`), 'utf8')) as Fixture;
const NAMES = ['n1-default', 'many', 'busy', 'branch-window', 'empty'] as const;
const THEMES: readonly Theme[] = ['dark', 'light'];

// The part of the markup of one drawing: the wide svg or the compact one (a map with branches draws both, the nodes twice), or the whole page of a core alone.
const drawing = (html: string, kind: 'wide' | 'compact'): string => {
  const from = html.indexOf(`<svg class="cl-mapsvg cl-art ${kind}"`);
  if (from < 0) return html;
  return html.slice(from, html.indexOf('</svg>', from));
};
const nodeIds = (markup: string): string[] => [...markup.matchAll(/ data-node-id="([^"]*)"/g)].map((m) => m[1] ?? '');

describe.each(NAMES)('the picture of "%s" names every node by the id of the model', (name) => {
  const fx = load(name);
  const ids = fx.model.nodes.map((n) => n.id).sort();

  it.each(THEMES)('in the %s theme the wide drawing holds each id of the model once, and the compact drawing the same', (theme) => {
    const html = renderMap(fx.model, { ...fx.options, theme }).html;
    expect(nodeIds(drawing(html, 'wide')).sort(), 'the ids in the wide drawing').toEqual(ids);
    if (fx.model.nodes.length > 1) expect(nodeIds(drawing(html, 'compact')).sort(), 'the ids in the compact drawing').toEqual(ids);
  });
});

describe('a small leaf', () => {
  const fx = load('n1-default');
  const html = renderMap(fx.model, { ...fx.options, theme: 'dark' }).html;
  const wide = drawing(html, 'wide');
  const byId = new Map(fx.model.nodes.map((n) => [n.id, n]));
  const isLeaf = (id: string | undefined): boolean => {
    const parent = id === undefined ? undefined : byId.get(id)?.parent;
    const grand = parent === undefined ? undefined : byId.get(parent)?.parent;
    const root = grand === undefined ? undefined : byId.get(grand)?.parent;
    return grand !== undefined && root === undefined;
  };
  const smalls = fx.model.nodes.filter((n) => isLeaf(n.parent));

  it('has its own id in data-node-id and keeps `<leaf>-s<k>` in data-lf', () => {
    expect(smalls.length, 'the control: the fixture has small leaves').toBeGreaterThan(0);
    for (const s of smalls) {
      const leaf = s.parent ?? '';
      const k = fx.model.nodes.filter((n) => n.parent === leaf).findIndex((n) => n.id === s.id);
      expect(wide, `the small leaf ${s.id}`).toContain(`data-lf="${leaf}-s${k}" data-node-id="${s.id}"`);
    }
  });

  // The fixture names its small leaves `<leaf>-s<k>` — the same as the picture's own `data-lf` — so the test above cannot tell the id of the model from the
  // name the picture makes up. The twin of the fixture below gives every small leaf an id of its own and checks that the id of the model is what comes out.
  it('hands out the id the model gave, not the name the picture makes up (the twin of the fixture with its small leaves renamed)', () => {
    const rename = new Map(smalls.map((s) => [s.id, `helper_${s.id}`]));
    const twin: TreeModel = { ...fx.model, nodes: fx.model.nodes.map((n) => (rename.has(n.id) ? { ...n, id: rename.get(n.id) ?? n.id } : n)) };
    const out = drawing(renderMap(twin, { ...fx.options, theme: 'dark' }).html, 'wide');
    for (const s of smalls) {
      const leaf = s.parent ?? '';
      const k = fx.model.nodes.filter((n) => n.parent === leaf).findIndex((n) => n.id === s.id);
      expect(out, `the small leaf ${s.id} in the twin`).toContain(`data-lf="${leaf}-s${k}" data-node-id="helper_${s.id}"`);
    }
    expect(nodeIds(out).sort(), 'every id of the twin once').toEqual(twin.nodes.map((n) => n.id).sort());
  });
});
