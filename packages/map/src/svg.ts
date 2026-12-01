// The small tools every part of the picture uses: the rounding, the escape of text, the seeded random, the attributes that name a node.
import type { QueueNumbers } from './types.js';

// One decimal, the rounding of every number that reaches the markup.
export const f1 = (n: number): number => Math.round(n * 10) / 10;

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

// Text goes into the markup only through this. A missing value is the empty text.
export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);

// The same seed always draws the same picture: the jitter of the geometry comes from here, never from the clock.
export function rng(seed: string): () => number {
  let s = 11;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// The id the node has in the model: the one handle a page and a test use to find a node, whatever the picture calls it inside (a small leaf is
// `<leaf>-s<k>` in `data-lf`, that name stays: the twigs and the lit path find it by that). The numbers of the queue of the node go on the same element,
// as two attributes and nothing else: the two fields are read by name (a key a caller adds to `queue` is never copied), a zero is a number and goes through `esc` like every value that reaches the markup, a node without
// an id writes none (a number with no node to belong to), and no word or digit of them reaches a text, an aria or a tip.
export const nodeAttr = (id: string | undefined, queue?: QueueNumbers): string =>
  id === undefined ? '' : ` data-node-id="${esc(id)}"${queue === undefined ? '' : ` data-queue-open="${esc(queue.open)}" data-queue-unassigned="${esc(queue.unassigned)}"`}`;
