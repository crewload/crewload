// The parts of the picture that do not depend on the shape of the tree: the mark of a state, the shared definitions
// (gradients and filters), the sun at the core. Colour is only a CSS class here; the values live in art.ts.
import type { NodeState, Shape } from './types.js';
import { f1 } from './svg.js';

export const STATES: readonly NodeState[] = ['blocked', 'review', 'working', 'idle', 'waiting', 'burning', 'failed', 'done'];

// A state outside the vocabulary is an error of the build, not a quiet "idle".
export function need(st: string): NodeState {
  const found = STATES.find((s) => s === st);
  if (found === undefined) throw new Error(`map: unknown state "${st}"`);
  return found;
}

// Only a node that moves has a light around it.
const GLOW: Readonly<Partial<Record<NodeState, string>>> = {
  working: 'gl-ok',
  review: 'gl-run',
  blocked: 'gl-bad',
  waiting: 'gl-warn',
  burning: 'gl-bad',
};

// The colour name of the pool of light under a state: the same name finishes the class of the pool, the petal and the fork.
export const POOL: Readonly<Record<NodeState, string>> = {
  working: 'ok',
  review: 'run',
  blocked: 'bad',
  idle: 'mute',
  waiting: 'warn',
  burning: 'bad',
  failed: 'bad',
  done: 'mute',
};

// A mark is a shape plus a colour (WCAG 1.4.1). Under each mark sits a "key": a disc in the colour of the scene,
// 1.8 wider, so the colour next to a mark is always the scene and never the haze (WCAG 1.4.11).
function shp(x: number, y: number, r: number, shape: Shape | undefined, cls: string): string {
  return shape === 'q'
    ? `<rect x="${f1(x - r)}" y="${f1(y - r)}" width="${f1(2 * r)}" height="${f1(2 * r)}" rx="${f1(r * 0.38)}" class="${cls}"/>`
    : `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" class="${cls}"/>`;
}

export function tmark(x: number, y: number, st: string, shape: Shape | undefined, r: number, key = true): string {
  const state = need(st);
  const k = r * 0.48;
  const cross = `<path class="m-x" d="M${f1(x - k)} ${f1(y - k)}L${f1(x + k)} ${f1(y + k)}M${f1(x + k)} ${f1(y - k)}L${f1(x - k)} ${f1(y + k)}"/>`;
  const outer = state === 'waiting' ? r + 3.4 : r;
  const s = key ? shp(x, y, outer + 1.8, shape, 'm-key') : '';
  switch (state) {
    case 'working':
      return s + shp(x, y, r, shape, 'm-ok');
    case 'review':
      return s + shp(x, y, r, shape, 'm-run');
    case 'blocked':
    case 'failed':
      return s + shp(x, y, r, shape, 'm-bad') + cross;
    case 'idle':
      return s + shp(x, y, r, shape, 'm-idle');
    case 'done':
      return s + shp(x, y, r, shape, 'm-done');
    case 'waiting':
      return s + shp(x, y, outer, shape, 'm-wring') + shp(x, y, r, shape, 'm-wait');
    case 'burning':
      return s + shp(x, y, r, shape, 'm-bad') + `<text class="m-glyph" x="${f1(x)}" y="${f1(y + r * 0.06)}" style="font-size:${f1(r * 1.3)}px">$</text>`;
  }
}

export const glow = (x: number, y: number, st: NodeState, r: number, k = 3.1): string => {
  const cls = GLOW[st];
  return cls === undefined ? '' : `<circle class="gl ${cls}" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * k)}"/>`;
};

// The definitions every picture shares. The colours come from CSS (stop-color and flood-color through var()), `extra` is
// what one picture adds (the gradient of each thread).
export function defs(extra = ''): string {
  const rad = (id: string, stops: readonly (readonly [number, string])[], attrs = ''): string =>
    `<radialGradient id="${id}"${attrs}>${stops.map(([o, cls]) => `<stop offset="${o}" class="${cls}"/>`).join('')}</radialGradient>`;
  const pool = (n: string): string => rad(`cl-g-p${n}`, [[0, `st-p${n} st-q1`], [0.62, `st-p${n} st-q2`], [1, `st-p${n} st-a0`]]);
  const petal = (n: string): string => rad(`cl-g-t${n}`, [[0, `st-p${n} st-t1`], [0.6, `st-p${n} st-t2`], [1, `st-p${n} st-a0`]]);
  const NAMES = ['ok', 'run', 'bad', 'warn', 'mute'];
  return `<svg class="cl-defs" width="0" height="0" aria-hidden="true" focusable="false"><defs>`
    + rad('cl-g-ok', [[0, 'st-ok st-a1'], [0.42, 'st-ok st-a2'], [1, 'st-ok st-a0']])
    + rad('cl-g-run', [[0, 'st-run st-a1'], [0.42, 'st-run st-a2'], [1, 'st-run st-a0']])
    + rad('cl-g-bad', [[0, 'st-bad st-a1'], [0.42, 'st-bad st-a2'], [1, 'st-bad st-a0']])
    + rad('cl-g-warn', [[0, 'st-warn st-a1'], [0.42, 'st-warn st-a2'], [1, 'st-warn st-a0']])
    + rad('cl-g-hub', [[0, 'st-ink st-h1'], [1, 'st-ink st-a0']])
    + rad('cl-g-dot', [[0, 'st-okhot'], [0.55, 'st-ok'], [1, 'st-ok']], ' cx="0.42" cy="0.38" r="0.62"')
    + rad('cl-g-wdot', [[0, 'st-warnhot'], [0.55, 'st-warn'], [1, 'st-warn']], ' cx="0.42" cy="0.38" r="0.62"')
    + rad('cl-g-sun', [[0, 'st-sunhot'], [0.6, 'st-sun'], [1, 'st-sun']], ' cx="0.42" cy="0.4" r="0.65"')
    + rad('cl-g-sunh', [[0, 'st-sun st-s1'], [0.5, 'st-sun st-s2'], [1, 'st-sun st-a0']])
    + rad('cl-g-sunx', [[0, 'st-sun st-s3'], [0.55, 'st-sun st-s4'], [1, 'st-sun st-a0']])
    + rad('cl-g-haze', [[0, 'st-haze st-z1'], [0.55, 'st-haze st-z2'], [1, 'st-haze st-a0']])
    + NAMES.map(pool).join('')
    // Petals of colour behind the tips of the forks, the lift shadow (light theme), the glint of the flow, the "pearl" of filled marks (light theme).
    + NAMES.map(petal).join('')
    + rad('cl-g-shd', [[0, 'st-ink st-d1'], [0.6, 'st-ink st-d2'], [1, 'st-ink st-a0']])
    + rad('cl-g-glint', [[0, 'st-flow st-g1'], [0.45, 'st-flow st-g2'], [1, 'st-flow st-a0']])
    + rad('cl-g-pearl', [[0, 'st-okpearl'], [0.5, 'st-ok'], [1, 'st-ok']], ' cx="0.36" cy="0.32" r="0.72"')
    + rad('cl-g-wpearl', [[0, 'st-warnpearl'], [0.5, 'st-warn'], [1, 'st-warn']], ' cx="0.36" cy="0.32" r="0.72"')
    + `<filter id="cl-soft" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="0" dy="0.8" stdDeviation="1.1" class="fl-soft"/></filter>`
    + `<filter id="cl-ink" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="1.4" stdDeviation="1.6" class="fl-ink"/></filter>`
    + `<filter id="cl-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.2"/></filter>`
    + extra
    + `</defs></svg>`;
}

// The sun at the core: the halo, the glow, the disc and its rim.
export function sun(cx: number, cy: number, R: number, { xl = 300, mid = 64 }: { xl?: number; mid?: number } = {}): string {
  return `<g class="sun" aria-hidden="true"><circle class="sun-x" cx="${f1(cx)}" cy="${f1(cy)}" r="${xl}"/><circle class="sun-h" cx="${f1(cx)}" cy="${f1(cy)}" r="${mid}"/>`
    + `<circle class="sun-d" cx="${f1(cx)}" cy="${f1(cy)}" r="${R}"/><circle class="sun-rim" cx="${f1(cx)}" cy="${f1(cy)}" r="${R}"/></g>`;
}
