// The window of a branch, built from data: the title, the line under it, a row of facts, bars or one sentence, the lines of the
// leaves of the branch and the closing line. Every word comes from the caller and goes through the escape; the module has no word
// of its own. The inline styles are the mock's: they are part of the bytes the picture is checked against, and move to the CSS of
// the map in the slice that writes it.
import type { BranchWindow, NodeState, Shape } from './types.js';
import { bars, icon } from './icon.js';
import { esc } from './svg.js';

// One leaf of the branch as a line of its window: the mark of its state next to the words, a button that opens its card.
export interface WindowLine {
  readonly id: string;
  readonly state: NodeState;
  readonly shape?: Shape;
  readonly text: string;
}

// What a branch carries to the layout: its window and the lines of its leaves, ready for `windowHtml`.
export interface BranchWin {
  readonly window: BranchWindow;
  readonly lines: readonly WindowLine[];
}

export function windowHtml(w: BranchWindow, lines: readonly WindowLine[]): string {
  const cells = w.cells.map((c) => `<div><i>${esc(c.label)}</i><b>${esc(c.value)}</b></div>`).join('');
  const chart = w.chart.kind === 'bars'
    ? bars(w.chart.values, { caption: w.chart.caption, nowLabel: w.chart.nowLabel, nowValue: w.chart.nowValue, axis: w.chart.axis, aria: w.chart.aria })
    : `<p class="cl-sub">${esc(w.chart.text)}</p>`;
  const items = lines
    .map((l) => `<li><span class="m">${icon(l.state, l.shape, 14)}</span><button type="button" class="cl-lk" data-card="${esc(l.id)}" style="font-weight:400">${esc(l.text)}</button></li>`)
    .join('');
  return `<h3>${esc(w.title)}</h3><div class="cl-sub">${esc(w.sub)}</div><div class="cl-cells">${cells}</div>${chart}`
    + `<ul class="cl-acts" style="margin-top:8px">${items}</ul><p class="cl-sub" style="margin-top:6px">${esc(w.closing)}</p>`;
}
