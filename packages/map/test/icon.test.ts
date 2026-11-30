// S1, S8e (slice 3a-ii, part v-ii-1 of N4): the small marks of the lists and the windows, and the bars of a window. The byte-for-byte match with
// the mock is checked by the script of the card (verify-port-icons); here each piece keeps its own promise.
import { describe, expect, it } from 'vitest';
import { bars, flatMark, icon } from '../src/icon.js';
import { STATES } from '../src/marks.js';

const classesOf = (markup: string): string[] => [...markup.matchAll(/class="([^"]+)"/g)].map((m) => m[1] ?? '');

describe('the flat mark of a state: a shape plus a colour, the same classes as the mock (S1)', () => {
  // state → the classes of the elements the mark is made of, in order.
  const expected: Record<string, string[]> = {
    working: ['f-ok'],
    review: ['s-run'],
    blocked: ['s-bad', 'x-bad', 'x-bad'],
    failed: ['s-bad', 'x-bad', 'x-bad'],
    idle: ['s-t2 dash'],
    done: ['s-t2'],
    waiting: ['f-wait', 's-wait'],
    burning: ['s-bad', 'glyph'],
  };

  it('knows exactly the states of the vocabulary', () => {
    expect(Object.keys(expected).sort()).toEqual([...STATES].sort());
  });

  for (const [state, want] of Object.entries(expected)) {
    it(`${state}: ${want.join(' + ')}, in both shapes`, () => {
      expect(classesOf(flatMark(10, 10, state, 'c', 5))).toEqual(want);
      expect(classesOf(flatMark(10, 10, state, 'q', 5))).toEqual(want);
    });
  }

  it('the exact bytes of the shapes: a circle keeps its radius as given, a square is rounded, the ring of a waiting mark is 3.4 wider', () => {
    expect(flatMark(10, 10, 'working', 'c', 5)).toBe('<circle cx="10" cy="10" r="5" class="f-ok"/>');
    expect(flatMark(10, 10, 'working', 'c', 4.55)).toBe('<circle cx="10" cy="10" r="4.55" class="f-ok"/>');
    expect(flatMark(10, 10, 'idle', 'q', 5)).toBe('<rect x="5" y="5" width="10" height="10" rx="1.9" class="s-t2 dash"/>');
    expect(flatMark(10, 10, 'waiting', 'c', 5)).toBe('<circle cx="10" cy="10" r="5" class="f-wait"/><circle cx="10" cy="10" r="8.4" class="s-wait"/>');
    expect(flatMark(10, 10, 'waiting', 'q', 5)).toBe('<rect x="5" y="5" width="10" height="10" rx="1.9" class="f-wait"/><rect x="1.6" y="1.6" width="16.8" height="16.8" rx="3.2" class="s-wait"/>');
    expect(flatMark(10, 10, 'burning', 'c', 5)).toBe('<circle cx="10" cy="10" r="5" class="s-bad"/><text class="glyph" x="10" y="10.5">$</text>');
    expect(flatMark(10, 10, 'failed', 'c', 5)).toBe('<circle cx="10" cy="10" r="5" class="s-bad"/><line class="x-bad" x1="7.5" y1="7.5" x2="12.5" y2="12.5"/><line class="x-bad" x1="12.5" y1="7.5" x2="7.5" y2="12.5"/>');
  });

  it('no shape is a circle', () => {
    expect(flatMark(10, 10, 'done', undefined, 5)).toBe(flatMark(10, 10, 'done', 'c', 5));
  });

  it('a state outside the vocabulary is an error that names it, not a quiet idle', () => {
    expect(() => flatMark(1, 1, 'sleeping', 'c', 5)).toThrow('unknown state "sleeping"');
    // the states the mock still carried for a chart with a range are not states of the map
    for (const gone of ['inrange', 'over', 'norange']) expect(() => flatMark(1, 1, gone, 'c', 5)).toThrow(`unknown state "${gone}"`);
  });
});

describe('the icon: the mark as a picture of its own, the size of a line of text (S1)', () => {
  it('the default is 16 with a mark of radius 5; at 14 and under the mark is 4.5', () => {
    expect(icon('working')).toBe('<svg class="cl-ic cl-mapsvg" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style="display:inline-block;width:16px;height:16px"><circle cx="8" cy="8" r="5" class="f-ok"/></svg>');
    expect(icon('working', 'c', 14)).toBe('<svg class="cl-ic cl-mapsvg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="display:inline-block;width:14px;height:14px"><circle cx="7" cy="7" r="4.5" class="f-ok"/></svg>');
    expect(icon('idle', 'q', 14)).toContain('<rect x="2.5" y="2.5" width="9" height="9" rx="1.7" class="s-t2 dash"/>');
  });

  it('is hidden from a screen reader: the line next to it says the state in words', () => {
    for (const state of STATES) expect(icon(state)).toContain('aria-hidden="true"');
  });
});

describe('the bars of a window (S1, S8e)', () => {
  const text = { caption: 'Spend per day', nowLabel: 'today', nowValue: '$3.1', axis: ['14 days ago', 'today'] as const, aria: 'Spend per day over 14 days' };

  it('the exact bytes of two bars: the tallest fills the picture, a zero keeps two units, the last one is "now"', () => {
    expect(bars([0, 4], text)).toBe('<div class="cl-bars"><div class="sh"><span>Spend per day</span><span>today <b>$3.1</b></span></div>'
      + '<svg viewBox="0 0 280 46" role="img" aria-label="Spend per day over 14 days"><rect class="bar" x="0.0" y="43.0" width="135.5" height="2.0" rx="2"/>'
      + '<rect class="bar now" x="144.5" y="5.0" width="135.5" height="40.0" rx="2"/><line class="base" x1="0" y1="45.5" x2="280" y2="45.5"/></svg>'
      + '<div class="ax"><span>14 days ago</span><span>today</span></div></div>');
  });

  it('the scale never goes below 1: values under 1 do not fill the picture (the floor is the mock\'s)', () => {
    // 0.5 of 1 is half the height of the picture (40 units): a floor of 0.5 would draw it full
    expect(bars([0, 0.5], text)).toContain('<rect class="bar now" x="144.5" y="25.0" width="135.5" height="20.0" rx="2"/>');
  });

  it('one bar for every value, only the last is "now", the bars do not run past the picture', () => {
    const values = Array.from({ length: 14 }, (_, i) => i * 0.7);
    const markup = bars(values, text);
    const rects = [...markup.matchAll(/<rect class="bar( now)?" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)];
    expect(rects).toHaveLength(14);
    expect(rects.filter((r) => r[1] !== undefined)).toHaveLength(1);
    expect(rects[13]?.[1]).toBe(' now');
    for (const r of rects) {
      expect(Number(r[2]) + Number(r[4])).toBeLessThanOrEqual(280.05);
      expect(Number(r[3]) + Number(r[5])).toBeLessThanOrEqual(45.05);
    }
  });

  it('every word on the bars comes from the caller, through the escape (S8e)', () => {
    const evil = '<img src=x onerror=window.__x=1>';
    const markup = bars([1, 2], { caption: evil, nowLabel: evil, nowValue: evil, axis: [evil, evil], aria: `"${evil}` });
    expect(markup).not.toContain('<img');
    expect(markup.split('&lt;img src=x onerror=window.__x=1&gt;')).toHaveLength(7);
    expect(markup).toContain('aria-label="&quot;&lt;img');
  });

  it('has no word of its own: change the text and no word stays behind', () => {
    const other = bars([1, 2], { caption: 'A', nowLabel: 'B', nowValue: 'C', axis: ['D', 'E'], aria: 'F' });
    expect(other.replace(/<[^>]*>/g, '')).toBe('AB CDE');
  });
});
