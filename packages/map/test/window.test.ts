// S8e (slice 3a-ii, part v-ii-2a of N4): the window of a branch, built from data. The byte-for-byte match with the mock is checked by the
// script of the card (verify-port-window); here each piece keeps its own promise.
import { describe, expect, it } from 'vitest';
import type { BranchWindow } from '../src/types.js';
import { windowHtml, type WindowLine } from '../src/window.js';

const barsChart = {
  kind: 'bars', values: [0, 4], caption: 'Cap', nowLabel: 'Now', nowValue: '$4', axis: ['Start', 'End'], aria: 'Chart for screen',
} as const;
const win = (over: Partial<BranchWindow> = {}): BranchWindow => ({
  title: 'North', sub: 'a · b', cells: [{ label: 'one', value: '1' }, { label: 'two', value: '2' }], chart: barsChart, closing: 'Close with Esc', ...over,
});
const lines: WindowLine[] = [
  { id: 'a1', state: 'working', shape: 'c', text: 'First line' },
  { id: 'a2', state: 'waiting', shape: 'q', text: 'Second line' },
];

describe('the window of a branch is made of the words of the caller (S8e)', () => {
  it('the exact bytes of a window with bars: title, sub, the facts, the chart, the lines, the closing line', () => {
    const html = windowHtml(win(), lines);
    expect(html).toBe('<h3>North</h3><div class="cl-sub">a · b</div>'
      + '<div class="cl-cells"><div><i>one</i><b>1</b></div><div><i>two</i><b>2</b></div></div>'
      + '<div class="cl-bars"><div class="sh"><span>Cap</span><span>Now <b>$4</b></span></div>'
      + '<svg viewBox="0 0 280 46" role="img" aria-label="Chart for screen"><rect class="bar" x="0.0" y="43.0" width="135.5" height="2.0" rx="2"/>'
      + '<rect class="bar now" x="144.5" y="5.0" width="135.5" height="40.0" rx="2"/><line class="base" x1="0" y1="45.5" x2="280" y2="45.5"/></svg>'
      + '<div class="ax"><span>Start</span><span>End</span></div></div>'
      + '<ul class="cl-acts">'
      + '<li><span class="m"><svg class="cl-ic cl-mapsvg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="display:inline-block;width:14px;height:14px"><circle cx="7" cy="7" r="4.5" class="f-ok"/></svg></span>'
      + '<button type="button" class="cl-lk" data-card="a1">First line</button></li>'
      + '<li><span class="m"><svg class="cl-ic cl-mapsvg" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style="display:inline-block;width:14px;height:14px">'
      + '<rect x="2.5" y="2.5" width="9" height="9" rx="1.7" class="f-wait"/><rect x="-0.9" y="-0.9" width="15.8" height="15.8" rx="3" class="s-wait"/></svg></span>'
      + '<button type="button" class="cl-lk" data-card="a2">Second line</button></li></ul>'
      + '<p class="cl-sub">Close with Esc</p>');
  });

  it('a window with nothing to chart says one sentence in place of the bars, and draws no bars', () => {
    const html = windowHtml(win({ chart: { kind: 'note', text: 'No chart here.' } }), lines);
    expect(html).toContain('</div><p class="cl-sub">No chart here.</p><ul class="cl-acts"');
    expect(html).not.toContain('cl-bars');
    expect(html).not.toContain('<svg viewBox');
  });

  it('the lines keep the order of the caller, one item each, with the id of the leaf on the button', () => {
    const html = windowHtml(win(), [...lines, { id: 'a3', state: 'done', text: 'Third' }]);
    expect([...html.matchAll(/data-card="([^"]*)"/g)].map((m) => m[1])).toEqual(['a1', 'a2', 'a3']);
    expect(html.match(/<li>/g)).toHaveLength(3);
    // no shape is a circle
    expect(html).toContain('class="s-t2"/></svg></span><button type="button" class="cl-lk" data-card="a3"');
  });

  it('the window carries no inline style of its own: spacing and weight are the rules of the CSS of the map (N4-23)', () => {
    const html = windowHtml(win(), lines);
    // The only inline styles left are the size of the marks of the lines (a number of the caller); the chart is an svg too.
    const outsideSvg = html.replace(/<svg[\s\S]*?<\/svg>/g, '');
    expect(outsideSvg).not.toContain('style=');
    expect(html.match(/style="/g)).toHaveLength(2); // the two marks of the lines, nothing else
    expect(windowHtml(win({ chart: { kind: 'note', text: 'No chart here.' } }), [])).not.toContain('style=');
  });

  it('no lines is an empty list, no facts is an empty row: nothing is made up', () => {
    const html = windowHtml(win({ cells: [] }), []);
    expect(html).toContain('<div class="cl-cells"></div>');
    expect(html).toContain('<ul class="cl-acts"></ul>');
  });

  it('a state of a line outside the vocabulary is an error that names it, not a quiet idle', () => {
    expect(() => windowHtml(win(), [{ id: 'x', state: 'sleeping' as never, text: 'T' }])).toThrow('unknown state "sleeping"');
  });

  it('every word of the caller goes through the escape: title, sub, facts, chart, note, lines, closing, ids (S8e)', () => {
    const evil = '<img src=x onerror=window.__x=1>';
    const html = windowHtml(
      { title: evil, sub: evil, cells: [{ label: evil, value: evil }], chart: { kind: 'bars', values: [1, 2], caption: evil, nowLabel: evil, nowValue: evil, axis: [evil, evil], aria: `"${evil}` }, closing: evil },
      [{ id: `"${evil}`, state: 'done', text: evil }],
    );
    expect(html).not.toContain('<img');
    // title, sub, label, value, caption, nowLabel, nowValue, two axis ends, the aria, the id, the line, the closing line
    expect(html.split('&lt;img src=x onerror=window.__x=1&gt;')).toHaveLength(14);
    expect(html).toContain('aria-label="&quot;&lt;img');
    expect(html).toContain('data-card="&quot;&lt;img');
    const note = windowHtml(win({ chart: { kind: 'note', text: evil } }), []);
    expect(note).not.toContain('<img');
    expect(note).toContain(`<p class="cl-sub">${evil.replace('<', '&lt;').replace('>', '&gt;')}</p>`);
  });

  it('has no word of its own: change every word and no word stays behind', () => {
    const html = windowHtml(
      { title: 'A', sub: 'B', cells: [{ label: 'C', value: 'D' }], chart: { kind: 'bars', values: [1], caption: 'E', nowLabel: 'F', nowValue: 'G', axis: ['H', 'I'], aria: 'J' }, closing: 'K' },
      [{ id: 'l', state: 'done', text: 'L' }],
    );
    // the one space is the bars' own: the name of "now" and its value are two words on one line
    expect(html.replace(/<[^>]*>/g, '')).toBe('ABCDEF GHILK');
  });
});
