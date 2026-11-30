// The one door of the module: a tree and the options in, the markup and the CSS of the picture out.
// The page puts `html` into the document and `css` into a style element; nothing else is needed to see the map.
import type { MapOptions, TreeModel } from './types.js';
import { toLayoutInput } from './adapter.js';
import { ART_CSS } from './art.js';
import { bloomCore } from './core.js';
import { layoutMap } from './geometry.js';
import { drawMap } from './layers.js';
import { MAP_CSS } from './map-css.js';

export interface MapOutput {
  readonly html: string;
  readonly css: string;
}

export function renderMap(model: TreeModel, options: MapOptions): MapOutput {
  const input = toLayoutInput(model, options);
  const { core, aria } = input;
  const named = aria === undefined ? {} : { aria };
  // A tree of the root alone is the core of the map: the sun and its words, the picture of a map with no data yet.
  const html = input.branches.length === 0
    ? bloomCore({ t: core.t, ...(core.s === undefined ? {} : { s: core.s }), ...named, theme: options.theme })
    : drawMap(layoutMap(input), { core, ...named, theme: options.theme, ...(options.open === undefined ? {} : { open: options.open }), ...(input.list === undefined ? {} : { list: input.list }) });
  // The order of the page of the mock: the base rules of the map first, then the CSS of the picture.
  return { html, css: MAP_CSS + ART_CSS };
}
