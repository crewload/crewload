// The legend under the picture: the mark of each state the caller names, the four steps of a thread and a thread of beads. The marks are the
// marks of the picture (`tmark` without its key disc), in the same classes, so the legend has the colours of the picture; it is drawn inside the
// root of the map, where those colours are declared. The words come from the caller and go through `esc`; the module only writes the steps of
// the thickness of a thread from the bins the picture used, so the legend never names a step the picture does not draw.
import type { MapLegend, Shape } from './types.js';
import { WID } from './geometry.js';
import { tmark } from './marks.js';
import { esc, f1 } from './svg.js';

// The mark of a state at the size of a line of text. A state outside the vocabulary is refused by `tmark` (via `need`), not drawn as a grey dot.
export function legIcon(st: string, shape: Shape = 'c'): string {
  return `<svg class="cl-art cl-leg" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${tmark(9, 9, st, shape, st === 'waiting' ? 3.6 : 5, false)}</svg>`;
}

// Four short threads, thin to thick: the widths of the steps of the picture (`WID`), at the scale of the legend.
export function legThreads(): string {
  const one = (x: number, w0: number): string => {
    const N = 12;
    const L: string[] = [];
    const R: string[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const px = x + t * 9;
      const py = 14 - t * 10;
      const w = (1.1 + (w0 - 1.1) * Math.pow(1 - t, 1.35)) / 2;
      L.push(`${f1(px - 0.74 * w)} ${f1(py - 0.67 * w)}`);
      R.push(`${f1(px + 0.74 * w)} ${f1(py + 0.67 * w)}`);
    }
    return `<path class="thr thr-leg" d="M${L.join('L')}L${R.reverse().join('L')}Z"/>`;
  };
  return `<svg class="cl-art cl-leg" width="50" height="16" viewBox="0 0 50 16" aria-hidden="true">${WID.map((w, i) => one(2 + i * 12, w * 1.18 * 0.8)).join('')}</svg>`;
}

// A thread of four beads, the picture of a branch where nothing runs.
export function legBeads(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += `<circle cx="${3 + i * 6.5}" cy="8" r="${f1(2.2 - i * 0.35)}"/>`;
  return `<svg class="cl-art cl-leg" width="28" height="16" viewBox="0 0 28 16" aria-hidden="true"><g class="thr bead thr-leg">${s}</g></svg>`;
}

// "1 · 2 · 3–4 · 5+": the steps of the bins, a step of one number once, an open end with a plus.
export const binSteps = (bins: readonly (readonly [number, number])[]): string =>
  bins.map(([lo, hi]) => (lo === hi ? `${lo}` : hi === Infinity ? `${lo}+` : `${lo}–${hi}`)).join(' · ');

// The whole legend: the sentence above it (when the caller has one), then a line of marks and the two threads.
export function legend(l: MapLegend, bins: readonly (readonly [number, number])[]): string {
  const marks = l.marks.map((m) => `<span>${legIcon(m.state, m.shape)}${esc(m.label)}</span>`).join('');
  const note = l.note === undefined ? '' : `<p class="cl-legend">${esc(l.note)}</p>`;
  return `${note}<div class="cl-legend" aria-label="${esc(l.aria)}">${marks}<span>${legThreads()}${esc(l.threads)} ${binSteps(bins)}</span><span>${legBeads()}${esc(l.beads)}</span></div>`;
}
