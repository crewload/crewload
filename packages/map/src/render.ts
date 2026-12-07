// The one door of the module: a tree and the options in, the markup, the CSS and the behaviour of the picture out.
// The page puts `html` into the document, `css` into a style element and the two scripts of `js` into two script elements after the markup, in
// this order: the window first, then the picture (the order of the mock's page; the listeners of the two scripts meet on the document).
import type { MapOptions, TreeModel } from './types.js';
import { toLayoutInput } from './adapter.js';
import { ART_CSS } from './art.js';
import { bloomCore } from './core.js';
import { layoutMap } from './geometry.js';
import { ART_JS, WINDOW_JS } from './interact.js';
import { drawMap } from './layers.js';
import { legend } from './legend.js';
import { MAP_CSS } from './map-css.js';

export interface MapOutput {
  readonly html: string;
  readonly css: string;
  // Two scripts, not one string: the order of their listeners is the order of the page, and a caller that joins them must say so.
  readonly js: { readonly window: string; readonly picture: string };
}

export function renderMap(model: TreeModel, options: MapOptions): MapOutput {
  const input = toLayoutInput(model, options);
  const { core, aria } = input;
  const named = aria === undefined ? {} : { aria };
  // A tree of the root alone is the core of the map: the sun and its words, the picture of a map with no data yet.
  const html = input.branches.length === 0
    ? bloomCore({ t: core.t, ...(core.s === undefined ? {} : { s: core.s }), ...(core.id === undefined ? {} : { id: core.id }), ...(core.queue === undefined ? {} : { queue: core.queue }), ...named, theme: options.theme })
    : drawMap(layoutMap(input), { core, ...named, theme: options.theme, ...(options.open === undefined ? {} : { open: options.open }), ...(input.list === undefined ? {} : { list: input.list }), ...(options.legend === undefined ? {} : { legend: legend(options.legend, input.bins) }) });
  // The order of the page of the mock: the base rules of the map first, then the CSS of the picture.
  return { html, css: MAP_CSS + ART_CSS, js: { window: WINDOW_JS, picture: ART_JS } };
}
