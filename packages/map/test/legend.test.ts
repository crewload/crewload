// The legend of the map and the marks a page puts next to its own text (card N3, slice c, part B2c; C9 of the test design): the new doors of the
// module. The bytes of each mark are the bytes the generator of the accepted mock gives (legend.mock.json: `legIcon`, `legThreads`, `legBeads` of
// team-radar-mocks-show-v5/build/bloom.mjs, run on 07.12); a name of a state outside the vocabulary is refused; every word goes through `esc`.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { icon, legBeads, legIcon, legThreads, renderMap } from '../src/index.js';
import type { MapLegend, MapOptions, TreeModel } from '../src/index.js';

const MOCK = JSON.parse(readFileSync(new URL('./legend.mock.json', import.meta.url), 'utf8')) as Record<string, string>;

const tree: TreeModel = {
  tiers: [
    { id: 'core', label: 'Core', kind: 'radial' },
    { id: 'branch', label: 'Branch', kind: 'radial' },
    { id: 'leaf', label: 'Leaf', kind: 'radial' },
  ],
  nodes: [
    { id: 'root', tier: 'core', label: 'Core' },
    { id: 'b1', tier: 'branch', parent: 'root', label: 'one', active: 1 },
    { id: 'l1', tier: 'leaf', parent: 'b1', label: 'x', state: 'working' },
  ],
};
const rootAlone: TreeModel = { tiers: [{ id: 'core', label: 'Core', kind: 'radial' }], nodes: [{ id: 'root', tier: 'core', label: 'Core' }] };
const words: MapLegend = { aria: 'Legend', marks: [{ state: 'working', label: 'running' }, { state: 'failed', label: 'broke' }], threads: 'thicker thread:', beads: 'beads:' };
const draw = (options: Partial<MapOptions>, model: TreeModel = tree): string => renderMap(model, { theme: 'light', ...options }).html;

describe('C9 the marks of the legend are the marks of the mock, byte for byte, and leave through the one door of the module', () => {
  it('one mark per state of the legend, both shapes, the four threads and the beads', () => {
    for (const st of ['working', 'waiting', 'failed', 'done', 'idle']) expect(legIcon(st), st).toBe(MOCK[st]);
    expect(legIcon('working', 'q')).toBe(MOCK['workingQ']);
    expect(legThreads()).toBe(MOCK['threads']);
    expect(legBeads()).toBe(MOCK['beads']);
  });
  it('the flat mark of a line of text leaves the module too', () => {
    expect(icon('waiting')).toContain('class="f-wait"');
  });
});

describe('C9 a name of a state outside the vocabulary is refused, not drawn grey', () => {
  it('the mark of the legend, the flat mark, and a mark of the legend given to the map', () => {
    expect(() => legIcon('bogus')).toThrow('map: unknown state "bogus"');
    expect(() => icon('bogus')).toThrow('map: unknown state "bogus"');
    expect(() => draw({ legend: { ...words, marks: [{ state: 'bogus', label: 'x' }] } })).toThrow('map: unknown state "bogus"');
  });
});

describe('C9 every word of the legend goes through esc', () => {
  it('the name for a screen reader, a mark, both threads and the sentence above it', () => {
    const bad = '<b>"&';
    const html = draw({ legend: { aria: bad, marks: [{ state: 'done', label: bad }], threads: bad, beads: bad, note: bad } });
    expect(html).not.toContain('<b>');
    expect(html.split('&lt;b&gt;&quot;&amp;').length - 1).toBe(5);
  });
});

describe('the legend stands inside the root of the map, after the stage, so the colours of the root reach it (decision В14, Q-2)', () => {
  it('last inside the root: the root closes right after it, and the stage is closed before it begins', () => {
    const html = draw({ legend: words });
    expect(html.startsWith('<div class="cl-map cl-artmap')).toBe(true);
    const at = html.indexOf('<div class="cl-legend"');
    expect(at).toBeGreaterThan(html.indexOf('<div class="cl-stage">'));
    expect(html.endsWith('</span></div></div>')).toBe(true);
    expect(html.slice(at)).toBe(`<div class="cl-legend" aria-label="Legend"><span>${legIcon('working')}running</span><span>${legIcon('failed')}broke</span><span>${legThreads()}thicker thread: 1 · 2 · 3–4 · 5+</span><span>${legBeads()}beads:</span></div></div>`);
  });
  it('the sentence above it only when the caller gives one, as a paragraph of the same class', () => {
    expect(draw({ legend: words })).not.toContain('<p class="cl-legend">');
    expect(draw({ legend: { ...words, note: 'folded' } })).toContain('<p class="cl-legend">folded</p><div class="cl-legend"');
  });
  it('without a legend the map is the map it was, and a model of the root alone has none even when one is given', () => {
    expect(draw({})).not.toContain('cl-legend');
    expect(draw({ legend: words }, rootAlone)).not.toContain('cl-legend');
  });
});

describe('the steps after the words of the threads are the bins the picture used, not a literal', () => {
  it('other bins, other steps', () => {
    expect(draw({ legend: words, bins: [[1, 3], [4, Infinity]] })).toContain('thicker thread: 1–3 · 4+</span>');
  });
});
