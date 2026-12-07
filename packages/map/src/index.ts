// The map module: a tree of any depth drawn as a map. Plain browser code; what the nodes mean comes in as data.
export * from './types.js';
export * from './validate.js';
export * from './render.js';
// The marks a page puts next to its own text (a line of sums) and the legend under the picture.
export { icon } from './icon.js';
export { legBeads, legIcon, legThreads } from './legend.js';
// The core alone, for a page that shows a map with no data yet in its own words (the sun breathes while the data are read).
export { bloomCore, type CoreInput } from './core.js';
