// The one door of the module: a tree and the options in, the markup and the CSS of the picture out.
// The page puts `html` into the document and `css` into a style element; nothing else is needed to see the map.
import type { MapOptions, TreeModel } from './types.js';
import { ART_CSS } from './art.js';
import { bloomCore } from './core.js';
import { assertModel } from './validate.js';

export interface MapOutput {
  readonly html: string;
  readonly css: string;
}

export function renderMap(model: TreeModel, options: MapOptions): MapOutput {
  assertModel(model);
  const [root, ...rest] = model.nodes;
  // `assertModel` has proved there is exactly one root; with the one root alone the picture is the core.
  if (root === undefined) throw new Error('map: the model has no node');
  if (rest.length > 0) throw new Error('map: a tree with branches is drawn by the next slice of the module');
  return { html: bloomCore({ t: root.label, ...(root.sub === undefined ? {} : { s: root.sub }), aria: root.label, theme: options.theme }), css: ART_CSS };
}
