// S1, S8e (the part a unit test can hold before a browser draws the map): the pieces of the picture that do not depend on
// the shape of the tree. The byte-for-byte match with the mock is checked by the script of the card (verify-port); here
// each piece keeps its own promise.
import { describe, expect, it } from 'vitest';
import { ART_CSS } from '../src/art.js';
import { defs, glow, need, STATES, tmark } from '../src/marks.js';
import { esc, f1, rng } from '../src/svg.js';

const classesOf = (markup: string): string[] => [...markup.matchAll(/class="([^"]+)"/g)].map((m) => m[1] ?? '');

describe('the tools of the picture (S1)', () => {
  it('f1 rounds to one decimal', () => {
    expect([f1(1.04), f1(1.05), f1(-0.26), f1(100)]).toEqual([1, 1.1, -0.3, 100]);
  });

  it('esc escapes the four characters once, in one pass, and a missing value is the empty text (S8e)', () => {
    expect(esc('<img src=x onerror=window.__x=1> & "q"')).toBe('&lt;img src=x onerror=window.__x=1&gt; &amp; &quot;q&quot;');
    expect(esc('&lt;')).toBe('&amp;lt;');
    expect([esc(undefined), esc(null), esc(0), esc(12.5)]).toEqual(['', '', '0', '12.5']);
  });

  it('rng gives the same stream for the same seed, a different stream for another seed, and stays in [0, 1)', () => {
    const take = (seed: string): number[] => {
      const next = rng(seed);
      return Array.from({ length: 200 }, () => next());
    };
    expect(take('bloom-a')).toEqual(take('bloom-a'));
    expect(take('bloom-a')).not.toEqual(take('bloom-b'));
    expect(take('bloom-a').every((v) => v >= 0 && v < 1)).toBe(true);
    expect(new Set(take('bloom-a')).size).toBe(200);
  });
});

describe('the mark of a state is a shape plus a colour (S1)', () => {
  // state → the classes that make the mark; the key disc sits under every mark unless asked not to.
  const expected: Record<string, string[]> = {
    working: ['m-ok'],
    review: ['m-run'],
    blocked: ['m-bad', 'm-x'],
    failed: ['m-bad', 'm-x'],
    idle: ['m-idle'],
    done: ['m-done'],
    waiting: ['m-wring', 'm-wait'],
    burning: ['m-bad', 'm-glyph'],
  };

  it('knows exactly the states of the vocabulary', () => {
    expect([...STATES].sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [state, want] of Object.entries(expected)) {
    it(`${state}: ${want.join(' + ')}, over the key disc`, () => {
      expect(classesOf(tmark(10, 10, state, 'c', 5))).toEqual(['m-key', ...want]);
      expect(classesOf(tmark(10, 10, state, 'c', 5, false))).toEqual(want);
    });
  }

  it('a blocked or failed mark carries the cross, a burning mark carries the glyph $, nothing else does', () => {
    for (const state of STATES) {
      const markup = tmark(10, 10, state, 'c', 5);
      expect(markup.includes('m-x')).toBe(state === 'blocked' || state === 'failed');
      expect(markup.includes('m-glyph')).toBe(state === 'burning');
    }
    expect(tmark(10, 10, 'burning', 'c', 5)).toContain('>$</text>');
  });

  it('the key disc is 1.8 wider than the mark, and than the ring of a waiting mark', () => {
    expect(tmark(10, 10, 'working', 'c', 5)).toContain('<circle cx="10" cy="10" r="6.8" class="m-key"/>');
    expect(tmark(10, 10, 'waiting', 'c', 5)).toContain('<circle cx="10" cy="10" r="10.2" class="m-key"/>');
  });

  it('shape q is a rounded square, shape c and no shape are a circle', () => {
    expect(tmark(10, 10, 'idle', 'q', 5, false)).toBe('<rect x="5" y="5" width="10" height="10" rx="1.9" class="m-idle"/>');
    expect(tmark(10, 10, 'idle', 'c', 5, false)).toBe('<circle cx="10" cy="10" r="5" class="m-idle"/>');
    expect(tmark(10, 10, 'idle', undefined, 5, false)).toBe('<circle cx="10" cy="10" r="5" class="m-idle"/>');
  });

  it('a state outside the vocabulary is an error that names it, not a quiet idle', () => {
    expect(() => tmark(1, 1, 'sleeping', 'c', 5)).toThrow('unknown state "sleeping"');
    expect(() => need('')).toThrow('unknown state ""');
  });

  it('only a node that moves has a light: working, review, blocked, waiting, burning', () => {
    const lit = STATES.filter((state) => glow(1, 1, state, 6) !== '');
    expect(lit.sort()).toEqual(['blocked', 'burning', 'review', 'waiting', 'working']);
    expect(glow(10, 20, 'working', 6)).toBe('<circle class="gl gl-ok" cx="10" cy="20" r="18.6"/>');
    expect(glow(10, 20, 'working', 6, 3.6)).toBe('<circle class="gl gl-ok" cx="10" cy="20" r="21.6"/>');
  });
});

describe('the shared definitions (S1)', () => {
  const markup = defs();
  const ids = [...markup.matchAll(/id="([^"]+)"/g)].map((m) => m[1] ?? '');

  it('defines each id once', () => {
    // 11 gradients of states and scene, 5 pools, 5 petals, 4 more (lift shadow, glint, two pearls), 3 filters.
    expect(ids.length).toBe(28);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('defines every gradient and filter that the CSS of the picture asks for by url(#id)', () => {
    const asked = new Set([...ART_CSS.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1] ?? ''));
    expect(asked.size).toBeGreaterThan(5);
    expect([...asked].filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('puts what one picture adds inside the definitions, after the shared ones', () => {
    const out = defs('<linearGradient id="cl-th-x"/>');
    expect(out.endsWith('<linearGradient id="cl-th-x"/></defs></svg>')).toBe(true);
    expect(out.indexOf('cl-th-x')).toBeGreaterThan(out.indexOf('id="cl-blur"'));
  });

  it('is hidden from the reader and carries no colour of its own: the colour comes from CSS classes', () => {
    expect(markup.startsWith('<svg class="cl-defs" width="0" height="0" aria-hidden="true" focusable="false">')).toBe(true);
    expect(markup).not.toMatch(/#[0-9a-f]{3,8}\b(?!\))|rgb\(|rgba\(|hsl\(|stop-color|flood-color/i);
  });
});
