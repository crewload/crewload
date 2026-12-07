// S1, S8e, V6 (the part a unit test can hold): a map with nothing but the core. The theme comes in as an option and is
// written on the root of the picture, for both themes; the text goes in escaped; the page is never touched.
import { describe, expect, it } from 'vitest';
import { ART_CSS } from '../src/art.js';
import { bloomCore } from '../src/core.js';
import * as door from '../src/index.js';
import { MAP_CSS } from '../src/map-css.js';
import { renderMap } from '../src/render.js';
import { ModelError } from '../src/validate.js';
import type { Theme, TreeModel } from '../src/types.js';

const one = (label: string, sub?: string): TreeModel => ({
  tiers: [{ id: 'core', label: 'Core', kind: 'grouped' }],
  nodes: [{ id: 'root', tier: 'core', label, ...(sub === undefined ? {} : { sub }) }],
});

const THEMES: Theme[] = ['dark', 'light'];

describe('the theme is an option, written on the root of the picture (S1, V6)', () => {
  for (const theme of THEMES) {
    it(`${theme}: the root says ${theme}, the other theme is nowhere`, () => {
      const { html } = renderMap(one('Nothing running'), { theme });
      const other = theme === 'dark' ? 'light' : 'dark';
      expect(html.startsWith(`<div class="cl-artmap cl-artcore" data-theme="${theme}">`)).toBe(true);
      expect(html.match(/data-theme="/g)?.length).toBe(1);
      expect(html.includes(`data-theme="${other}"`)).toBe(false);
    });
  }

  it('the CSS answers to that attribute on the root and to nothing on the page', () => {
    const { css } = renderMap(one('x'), { theme: 'dark' });
    expect(css).toBe(MAP_CSS + ART_CSS);
    expect(css).toContain('.cl-artmap[data-theme="dark"]{');
  });
});

describe('the words of the core (S8e)', () => {
  it('goes in as text: a tag in the name is shown, not run', () => {
    const { html } = renderMap(one('<img src=x onerror=window.__x=1>', 'a "b" & c'), { theme: 'dark' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=window.__x=1&gt;');
    expect(html).toContain('a &quot;b&quot; &amp; c');
  });

  it('is read aloud as the name of the core, and the second line is drawn only when there is one', () => {
    const named = renderMap(one('Nothing running', 'Start one and it shows up here'), { theme: 'light' }).html;
    expect(named).toContain('role="img" aria-label="Nothing running"');
    expect(named).toContain('class="lb-core" x="300" y="136">Nothing running</text>');
    expect(named).toContain('class="lb-cores" x="300" y="154">Start one and it shows up here</text>');
    expect(renderMap(one('Nothing running'), { theme: 'light' }).html).not.toContain('lb-cores');
  });

  it('the name read aloud is the first line when the caller gives none or an empty one', () => {
    for (const aria of [undefined, '']) {
      const html = bloomCore({ t: 'Core', theme: 'dark', ...(aria === undefined ? {} : { aria }) });
      expect(html).toContain('aria-label="Core"');
    }
    expect(bloomCore({ t: 'Core', aria: 'Other', theme: 'dark' })).toContain('aria-label="Other"');
  });

  it('the sun breathes only when asked', () => {
    expect(bloomCore({ t: 'Core', theme: 'dark' })).toContain('class="cl-mapsvg cl-art"');
    expect(bloomCore({ t: 'Core', breathe: true, theme: 'dark' })).toContain('class="cl-mapsvg cl-art breathe"');
  });
});

describe('what the picture carries and does not carry (S1)', () => {
  it('has a stage, one picture with a viewBox, the shared definitions, and no colour of its own', () => {
    const { html } = renderMap(one('Core'), { theme: 'dark' });
    expect(html).toContain('<div class="cl-stage"><svg class="cl-mapsvg cl-art" viewBox="0 0 600 184"');
    expect(html).toContain('<svg class="cl-defs"');
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|rgba\(|hsl\(|style="[^"]*(color|fill|stroke)/i);
  });

  it('draws no node but the core: no branch, no leaf, no thread', () => {
    const { html } = renderMap(one('Core'), { theme: 'dark' });
    expect(html).not.toMatch(/class="[^"]*\b(br|lf|hubb|thr)\b/);
  });

  it('refuses a model that is not a tree and names the node at fault', () => {
    const broken: TreeModel = { tiers: one('x').tiers, nodes: [{ id: 'a', tier: 'core', label: 'A' }, { id: 'b', tier: 'core', label: 'B' }] };
    expect(() => renderMap(broken, { theme: 'dark' })).toThrow(ModelError);
    expect(() => renderMap(broken, { theme: 'dark' })).toThrow('node "b" is a second root');
  });
});

describe('the door of the module hands out the core (C9, N3 decision Q-4)', () => {
  it('a page draws the core alone in its own words through the index, the same function', () => {
    expect(door.bloomCore).toBe(bloomCore);
  });
});
