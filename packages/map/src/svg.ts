// The small tools every part of the picture uses: the rounding, the escape of text, the seeded random.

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
