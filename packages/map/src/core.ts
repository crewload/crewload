// A core with no branches: the same scene and the same sun as a full map, with the words of the core under it.
// It draws an empty tree and the waiting state of a map that has no data yet.
import type { QueueNumbers, Theme } from './types.js';
import { defs, sun } from './marks.js';
import { esc, nodeAttr } from './svg.js';

export interface CoreInput {
  // The first line under the sun.
  readonly t: string;
  // The second line, smaller.
  readonly s?: string;
  // The sun breathes (a map that waits for data).
  readonly breathe?: boolean;
  // The name read aloud; the first line when it is missing or empty.
  readonly aria?: string;
  // The id of the root in the model, written on the svg as `data-node-id`.
  readonly id?: string;
  // The numbers of the queue of the root, written next to its id as two attributes.
  readonly queue?: QueueNumbers;
  readonly theme: Theme;
}

export function bloomCore({ t, s = '', breathe = false, aria, id, queue, theme }: CoreInput): string {
  const W = 600;
  const H = 184;
  const cx = 300;
  const cy = 78;
  return `<div class="cl-artmap cl-artcore" data-theme="${theme}">${defs()}<div class="cl-stage"><svg class="cl-mapsvg cl-art${breathe ? ' breathe' : ''}" viewBox="0 0 ${W} ${H}"${nodeAttr(id, queue)} role="img" aria-label="${esc(aria || t)}">`
    + sun(cx, cy, 22, { xl: 190, mid: 58 })
    + `<text class="lb-core" x="${cx}" y="${cy + 58}">${esc(t)}</text>${s ? `<text class="lb-cores" x="${cx}" y="${cy + 76}">${esc(s)}</text>` : ''}</svg></div></div>`;
}
