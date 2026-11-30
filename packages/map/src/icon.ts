// The small marks of the lists and of the window of a branch, and the bars of the window. They are not the marks of the picture
// (`tmark` in marks.ts has a key disc and the light of the scene): these sit on the page next to the text, in the same colours
// by the same classes, so a state has one look in the picture, in the list of the branches and in the lines of a window.
// Every number that reaches the markup is rounded the way the mock rounds it (the circle keeps its radius as given), so the
// bytes are the bytes of the mock; the check of the card compares them (verify-port-icons).
import type { Shape } from './types.js';
import { need } from './marks.js';
import { esc, f1 } from './svg.js';

// A mark without a key: a shape and a colour (WCAG 1.4.1: the colour is never the only carrier). `waiting` has a ring round the
// shape, `failed` and `blocked` a cross, `burning` a dollar glyph, `idle` a dashed edge.
export function flatMark(x: number, y: number, st: string, shape: Shape | undefined = 'c', r = 6): string {
  const state = need(st);
  const sq = shape === 'q';
  const base = (cls: string): string => sq
    ? `<rect x="${f1(x - r)}" y="${f1(y - r)}" width="${f1(2 * r)}" height="${f1(2 * r)}" rx="${f1(r * 0.38)}" class="${cls}"/>`
    : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" class="${cls}"/>`;
  const ring = (cls: string, rr: number): string => sq
    ? `<rect x="${f1(x - rr)}" y="${f1(y - rr)}" width="${f1(2 * rr)}" height="${f1(2 * rr)}" rx="${f1(rr * 0.38)}" class="${cls}"/>`
    : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" class="${cls}"/>`;
  const k = r * 0.5;
  const cross = `<line class="x-bad" x1="${f1(x - k)}" y1="${f1(y - k)}" x2="${f1(x + k)}" y2="${f1(y + k)}"/><line class="x-bad" x1="${f1(x + k)}" y1="${f1(y - k)}" x2="${f1(x - k)}" y2="${f1(y + k)}"/>`;
  switch (state) {
    case 'working':
      return base('f-ok');
    case 'waiting':
      return base('f-wait') + ring('s-wait', r + 3.4);
    case 'done':
      return base('s-t2');
    case 'review':
      return base('s-run');
    case 'failed':
    case 'blocked':
      return base('s-bad') + cross;
    case 'burning':
      return base('s-bad') + `<text class="glyph" x="${f1(x)}" y="${f1(y + 0.5)}">$</text>`;
    case 'idle':
      return base('s-t2 dash');
  }
}

// The mark as an inline picture of its own: the size of a line of text (14) or a bit more (16, the list of the branches).
export function icon(st: string, shape: Shape | undefined = 'c', size = 16): string {
  const r = size <= 14 ? 4.5 : 5;
  return `<svg class="cl-ic cl-mapsvg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" style="display:inline-block;width:${size}px;height:${size}px">${flatMark(size / 2, size / 2, st, shape, r)}</svg>`;
}

// Everything the bars say in words comes from the caller, ready: the module has no word of its own (the caption, what "now" is
// called, its value as a text, the two ends of the axis, and the sentence a screen reader gets in place of the picture).
export interface BarsText {
  readonly caption: string;
  readonly nowLabel: string;
  // The last value as the caller wants it written (a sum, a count): the module never formats a number into words.
  readonly nowValue: string;
  readonly axis: readonly [string, string];
  readonly aria: string;
}

// One bar per value, the last one is "now". The heights are read from the values: the tallest bar fills the picture, a bar is never
// thinner than two units, so a zero is still seen.
export function bars(values: readonly number[], text: BarsText): string {
  const W = 280;
  const H = 46;
  const gap = 9;
  const bw = (W - gap * (values.length - 1)) / values.length;
  const mx = Math.max(1, ...values);
  const y0 = H - 1;
  const rects = values.map((n, i) => {
    const h = Math.max(2, (n / mx) * (H - 6));
    return `<rect class="bar${i === values.length - 1 ? ' now' : ''}" x="${(i * (bw + gap)).toFixed(1)}" y="${(y0 - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>`;
  }).join('');
  return `<div class="cl-bars"><div class="sh"><span>${esc(text.caption)}</span><span>${esc(text.nowLabel)} <b>${esc(text.nowValue)}</b></span></div>`
    + `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(text.aria)}">${rects}<line class="base" x1="0" y1="${y0 + 0.5}" x2="${W}" y2="${y0 + 0.5}"/></svg>`
    + `<div class="ax"><span>${esc(text.axis[0])}</span><span>${esc(text.axis[1])}</span></div></div>`;
}
