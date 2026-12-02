// S1b, S2e, S2g (the part a unit test can hold): where everything sits on the picture. The numbers are checked against the mock
// byte for byte by the script of the card; here each rule of the layout keeps its own promise, on inputs the test writes itself.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { binOf, burst, layoutMap, qpt, qtan, subTree, textBox, THIN, WID } from '../src/geometry.js';
import type { BranchIn, DotIn, Layout, LayoutInput } from '../src/geometry.js';

const BINS = [[1, 1], [2, 2], [3, 4], [5, 99]] as const;

const dots = (pre: string, states: readonly string[], extra: Readonly<Record<number, Partial<DotIn>>> = {}): DotIn[] =>
  states.map((st, i) => ({ id: `${pre}-${i}`, st, ...(extra[i] ?? {}) }));
const rep = (st: string, n: number): string[] => Array.from({ length: n }, () => st);

const radial = (): LayoutInput => ({
  kind: 'radial', W: 1000, cy: 330, rx: 262, ry: 158, start: -62, bins: BINS, dotR: 9, core: { t: 'Core', s: 'second line' },
  layout: { north: { angle: -96, lbl: 'in' }, east: { angle: -20 }, south: { angle: 150, lbl: 'v' } },
  branches: [
    { id: 'north', name: 'North', sub: '6 leaves', open: 4, going: true, dots: dots('n', [...rep('working', 3), 'waiting', 'done', 'failed'], { 0: { subs: ['working', 'done'] }, 3: { cap: ['A question?', 'waiting 3 min'] } }) },
    { id: 'east', name: 'East', open: 1, going: true, dots: dots('e', ['waiting', 'done', 'done']) },
    { id: 'west', name: 'West', open: 0, going: false, thin: true, dots: dots('w', ['done', 'done']) },
    { id: 'south', name: 'South', open: 6, going: true, more: 5, dots: dots('s', ['burning', 'waiting', ...rep('working', 5), 'failed']) },
  ],
});

const grouped = (): LayoutInput => ({
  kind: 'grouped', W: 1000, cy: 330, rx: 300, ry: 190, start: -90, bins: BINS, core: { t: 'Core' },
  branches: [
    { id: 'alpha', name: 'Alpha', open: 8, going: true, dots: dots('a', [...rep('idle', 12), ...rep('working', 8), ...rep('review', 3), ...rep('blocked', 2)]) },
    { id: 'beta', name: 'Beta', open: 1, going: true, dots: dots('b', ['working']) },
    { id: 'gamma', name: 'Gamma', open: 2, going: true, dots: dots('g', ['review', 'working', 'working']) },
  ],
});

const withBranches = (input: LayoutInput, branches: readonly BranchIn[]): LayoutInput => ({ ...input, branches });
const withOpts = (input: LayoutInput, more: Partial<LayoutInput>): LayoutInput => ({ ...input, ...more });

// A dense picture: eight branches, the long ones folded to what needs you, a live caption on every leaf that waits.
const DENSE_PLAN: Readonly<Record<string, string>> = { 'web-app': 'wwwwwwwqf', 'billing-api': 'wwwwqd', 'mobile-app': 'wwwqd', infra: 'fdd', 'docs-site': 'dd', 'data-jobs': 'qd', 'search-svc': 'wwq', '4 more folders': 'wwdd' };
const DENSE_STATE: Readonly<Record<string, string>> = { w: 'working', q: 'waiting', f: 'failed', d: 'done' };
const denseBranches = (): BranchIn[] =>
  Object.entries(DENSE_PLAN).map(([name, plan]) => {
    const all: DotIn[] = [...plan].map((c, i) => ({
      id: `m-${name.replace(/\s/g, '-')}-${i}`, st: DENSE_STATE[c] ?? 'idle', shape: i % 3 === 2 ? 'q' : 'c',
      ...(c === 'q' ? { cap: [`Use the staging key for ${name}?`, `waiting ${3 + i} min`] as const } : {}),
    }));
    const folded = all.length > 4;
    const keep = all.filter((d) => d.st === 'waiting' || d.st === 'failed');
    return { id: name.replace(/\s/g, '-'), name, sub: `${all.length} leaves${all.some((d) => d.st === 'waiting') ? ' · waiting' : ''}`, open: all.filter((d) => d.st === 'working' || d.st === 'waiting').length, going: all.some((d) => d.st === 'working'), dots: folded ? keep : all, more: folded ? all.length - keep.length : 0 };
  });
const dense = (): LayoutInput => ({
  kind: 'radial', W: 1000, cy: 330, rx: 300, ry: 170, start: -70, bins: BINS, dotR: 8.5, core: { t: 'This machine', s: '34 leaves · 11 folders' },
  layout: { 'web-app': { angle: -96, bend: 0.1 }, 'billing-api': { angle: -50, bend: -0.1 }, 'mobile-app': { angle: -12, bend: -0.1 }, infra: { angle: 24, bend: -0.1 }, 'search-svc': { angle: 54, bend: -0.12 }, 'docs-site': { angle: 156, bend: 0.12 }, 'data-jobs': { angle: 190, bend: 0.1 }, '4-more-folders': { angle: 228, bend: 0.1 } },
  branches: denseBranches(),
});
const round1 = (n: number): number => Math.round(n * 10) / 10;
const placesOf = (L: Layout): string[] => [
  ...L.T.map((b) => `${b.id}:${round1(b.L.x)}/${round1(b.L.y)}/${b.L.anchor}`),
  ...L.caps.map((c) => `cap ${c.p.id}:${round1(c.x)}/${round1(c.y)}/${c.anchor}`),
  `core:${round1(L.coreL.x)}/${round1(L.coreL.y)}/${L.coreL.anchor}`,
];

function deepFreeze<T>(v: T): T {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze((v as Record<string, unknown>)[k]);
  }
  return v;
}

const leavesOf = (L: Layout) => L.T.flatMap((b) => b.pts);

describe('the same input draws the same picture, and the input stays as it was (S1)', () => {
  for (const [name, make] of [['radial', radial], ['grouped', grouped]] as const) {
    it(`${name}: two runs give one answer, a frozen input is not written to`, () => {
      const a = layoutMap(deepFreeze(make()));
      const b = layoutMap(make());
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    });
  }

  it('no clock and no chance: the source of the layout has neither', () => {
    const src = readFileSync(new URL('../src/geometry.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now/);
  });
});

describe('a dandelion of leaves: burst (S2g)', () => {
  it('no leaves, no rings', () => {
    expect(burst(0)).toEqual({ pts: [], ext: 0 });
  });

  it('every leaf gets a place, ordered by angle, inside the spread of the fan', () => {
    for (const n of [1, 2, 7, 40, 200]) {
      const { pts } = burst(n);
      expect(pts).toHaveLength(n);
      expect(pts.map((p) => p.a)).toEqual([...pts.map((p) => p.a)].sort((p, q) => p - q));
      const spr = (Math.min(300, 110 + 20 * n) * Math.PI) / 180;
      expect(pts.every((p) => Math.abs(p.a) <= spr / 2 + 1e-9)).toBe(true);
    }
  });

  it('strict: no ring holds more leaves than fit with the step along its arc, for any number of leaves', () => {
    const pitch = 20;
    for (let n = 1; n <= 90; n++) {
      const spr = (Math.min(300, 110 + 20 * n) * Math.PI) / 180;
      const { pts } = burst(n, { strict: true, pitch });
      expect(pts).toHaveLength(n);
      const rings = new Map<number, number[]>();
      for (const p of pts) rings.set(p.R, [...(rings.get(p.R) ?? []), p.a]);
      for (const [R, angles] of rings) {
        expect(angles.length).toBeLessThanOrEqual(Math.max(1, Math.floor((R * spr) / pitch)));
        const sorted = [...angles].sort((p, q) => p - q);
        for (let i = 1; i < sorted.length; i++) expect(R * ((sorted[i] ?? 0) - (sorted[i - 1] ?? 0))).toBeGreaterThanOrEqual(pitch - 1e-9);
      }
    }
  });

  it('the reach of the dandelion is the radius of its last ring', () => {
    const { pts, ext } = burst(40);
    expect(ext).toBe(Math.max(...pts.map((p) => p.R)));
    expect(ext).toBeGreaterThan(burst(5).ext);
  });
});

describe('a word without a box: textBox (S1)', () => {
  const lines = [['abcd', 10, 0.5], ['abcdefgh', 10, 0.5]] as const;

  it('the width is the longest line, the height the lines plus the gap between them', () => {
    const b = textBox(100, 50, lines, 'start');
    expect(b.w).toBeCloseTo(8 * 10 * 0.5 + 6, 9);
    expect(b.h).toBeCloseTo(10 + (10 + 4.5) + 5, 9);
    expect(b.y).toBeCloseTo(50 - 10 * 0.82 - 2, 9);
  });

  it('the anchor says where the text starts: to the right, at the middle, to the left of the point', () => {
    const x = (a: 'start' | 'middle' | 'end'): number => textBox(100, 50, lines, a).x;
    expect(x('start')).toBeCloseTo(100 - 3, 9);
    expect(x('middle')).toBeCloseTo(100 - 20 - 3, 9);
    expect(x('end')).toBeCloseTo(100 - 40 - 3, 9);
  });
});

describe('curves and steps of the thread (S1)', () => {
  it('the curve starts and ends on its end points, the tangent is a unit vector', () => {
    const p0 = { x: 0, y: 0 };
    const c = { x: 50, y: 80 };
    const p1 = { x: 100, y: 0 };
    expect(qpt(p0, c, p1, 0)).toEqual(p0);
    expect(qpt(p0, c, p1, 1)).toEqual(p1);
    for (const t of [0, 0.3, 1]) expect(Math.hypot(qtan(p0, c, p1, t).x, qtan(p0, c, p1, t).y)).toBeCloseTo(1, 9);
  });

  it('the step of a thread is the bin of the open count; none open is no step', () => {
    expect([0, 1, 2, 3, 4, 5, 99, 100].map((n) => binOf(n, BINS))).toEqual([-1, 0, 1, 2, 2, 3, 3, -1]);
  });

  it('a thread is as thick as its bin, ×1.18 at the core end, and a hair when it is thin or nothing is open', () => {
    const L = layoutMap(radial());
    const widths = Object.fromEntries(L.T.map((b) => [b.id, [b.th.w0, b.th.w1]]));
    expect(widths['north']).toEqual([(WID[2] ?? 0) * 1.18, 1.35]);
    expect(widths['east']).toEqual([(WID[0] ?? 0) * 1.18, 1.35]);
    expect(widths['south']).toEqual([(WID[3] ?? 0) * 1.18, 1.35]);
    expect(widths['west']).toEqual([THIN, THIN]);
    const thinOpen = layoutMap(withBranches(radial(), [{ id: 'x', name: 'X', open: 9, going: true, thin: true, dots: dots('x', ['done']) }]));
    expect(thinOpen.T[0]?.th.w0).toBe(THIN);
  });
});

describe('the frame, the branches and the words (S1b)', () => {
  it('the frame holds every leaf with its radius, and keeps the ratio of a wide picture', () => {
    for (const make of [radial, grouped]) {
      const L = layoutMap(make());
      for (const p of leavesOf(L)) {
        expect(p.x - L.DR).toBeGreaterThanOrEqual(L.VB.x);
        expect(p.x + L.DR).toBeLessThanOrEqual(L.VB.x + L.VB.w);
        expect(p.y - L.DR).toBeGreaterThanOrEqual(L.VB.y);
        expect(p.y + L.DR).toBeLessThanOrEqual(L.VB.y + L.VB.h);
      }
      const ratio = L.VB.w / L.VB.h;
      expect(ratio).toBeGreaterThanOrEqual(1.7 - 1e-9);
      expect(ratio).toBeLessThanOrEqual(2.3 + 1e-9);
    }
  });

  it('the ratio is the one asked for', () => {
    const L = layoutMap(withOpts(radial(), { aspect: [1, 1.2] }));
    expect(L.VB.w / L.VB.h).toBeGreaterThanOrEqual(1 - 1e-9);
    expect(L.VB.w / L.VB.h).toBeLessThanOrEqual(1.2 + 1e-9);
  });

  it('every word has its own place: inside the picture, not on another word, not on a leaf or a thread', () => {
    const L = layoutMap(radial());
    expect(L.forced).toBe(0);
    const boxes = [L.coreL.bx, ...L.T.map((b) => b.L.bx), ...L.caps.map((c) => c.bx)];
    boxes.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(4);
      expect(a.x + a.w).toBeLessThanOrEqual(1000 - 4);
      boxes.slice(i + 1).forEach((b) => {
        const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
        expect(apart).toBe(true);
      });
      for (const p of leavesOf(L)) {
        const nx = Math.max(a.x, Math.min(p.x, a.x + a.w));
        const ny = Math.max(a.y, Math.min(p.y, a.y + a.h));
        expect(Math.hypot(nx - p.x, ny - p.y)).toBeGreaterThanOrEqual(L.DR);
      }
    });
  });

  it('a live caption is drawn for a leaf that has one, and for no other', () => {
    const L = layoutMap(radial());
    expect(L.capsWanted).toBe(1);
    expect(L.caps.map((c) => c.p.id)).toEqual(['n-3']);
  });

  it('a word with no room is still drawn, at its first candidate, and counted', () => {
    const L = layoutMap(withOpts(radial(), { W: 160 }));
    expect(L.forced).toBeGreaterThan(0);
    expect(L.T.filter((b) => b.L.forced).length + (L.coreL.forced ? 1 : 0)).toBe(L.forced);
  });

  it('a dense picture: no word lies on another word, all stay inside the frame and off the leaves', () => {
    const L = layoutMap(dense());
    expect(L.forced).toBe(0);
    const boxes = [L.coreL.bx, ...L.T.map((b) => b.L.bx), ...L.caps.map((c) => c.bx)];
    expect(boxes.length).toBeGreaterThan(10);
    boxes.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(4);
      expect(a.x + a.w).toBeLessThanOrEqual(1000 - 4);
      boxes.slice(i + 1).forEach((b) => {
        expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      });
    });
  });

  it('a word keeps 4 units from the left edge, even when the first place that fits would touch it', () => {
    const narrow: LayoutInput = {
      kind: 'radial', W: 340, cy: 200, rx: 95, ry: 90, start: -90, bins: BINS, core: { t: 'Core' }, layout: { w: { angle: 180 } },
      branches: [{ id: 'w', name: 'x'.repeat(12), sub: 'y'.repeat(9), open: 2, going: true, dots: dots('w', rep('working', 3)) }],
    };
    const L = layoutMap(narrow);
    for (const b of [L.coreL.bx, ...L.T.map((t) => t.L.bx)]) {
      expect(b.x).toBeGreaterThanOrEqual(4);
      expect(b.x + b.w).toBeLessThanOrEqual(340 - 4);
    }
    // The place it takes is the one the accepted page gave (the same numbers, taken from the page by the script of the card).
    expect(placesOf(L)).toEqual(['w:74.7/260/middle', 'core:170/253/middle']);
  });

  it('a dense picture in a narrow frame keeps the places the accepted page gave to every word (the farthest candidates are used)', () => {
    const L = layoutMap(withOpts(dense(), { W: 520, rx: 150 }));
    expect(L.forced).toBe(2);
    expect(placesOf(L)).toEqual([
      'web-app:187.4/134.1/end', 'billing-api:367/125.9/middle', 'mobile-app:433.9/226.1/middle', 'infra:447.9/400.9/start', 'docs-site:148.6/436.8/start',
      'data-jobs:134.3/304.2/start', 'search-svc:309/475.8/end', '4-more-folders:120.7/95.9/middle',
      'cap m-web-app-7:264.8/88.4/start', 'cap m-search-svc-2:363.8/527.2/middle', 'core:260/383/middle',
    ]);
  });

  it('the folded count: only a branch with leaves folded away has a place for the number', () => {
    const L = layoutMap(radial());
    expect(L.T.map((b) => [b.id, b.moreAt !== undefined])).toEqual([['north', false], ['east', false], ['west', false], ['south', true]]);
    const at = L.T.find((b) => b.id === 'south')?.moreAt;
    expect(leavesOf(L).every((p) => Math.hypot(p.x - (at?.x ?? 0), p.y - (at?.y ?? 0)) > 2 * L.DR)).toBe(true);
  });

  it('small leaves sit on a ring round their leaf, the same way in every run', () => {
    const L = layoutMap(radial());
    const parent = L.T[0]?.pts.find((p) => p.id === 'n-0');
    expect(parent?.sp).toHaveLength(2);
    for (const q of parent?.sp ?? []) expect(Math.hypot(q.x - (parent?.x ?? 0), q.y - (parent?.y ?? 0))).toBeCloseTo(L.DR + 11, 9);
  });

  // Q-6 of N4: what hangs on a small leaf lies on the same arc a small leaf lies on round its leaf: the same radius and step, the middle of the arc on the line
  // from the parent of the node to the node, no radius shrinks. The arc is the arc of the small leaves, so the numbers below are read from the first small leaf, not written here.
  const withKids = (): LayoutInput => {
    const input = radial();
    const north = input.branches[0] as BranchIn;
    const first = north.dots[0] as DotIn;
    const deep: DotIn = { ...first, subKids: [[{ id: 'k0', st: 'working', kids: [{ id: 'k00', st: 'working', kids: [{ id: 'k000', st: 'done' }] }, { id: 'k01', st: 'idle' }, { id: 'k02', st: 'idle' }] }, { id: 'k1', st: 'idle' }], undefined] };
    return withBranches(input, [{ ...north, dots: [deep, ...north.dots.slice(1)] }, ...input.branches.slice(1)]);
  };

  it('a node below a small leaf lies at the radius of a small leaf from its parent, on an arc whose middle looks outward, at every level', () => {
    const L = layoutMap(withKids());
    const leaf = L.T[0]?.pts.find((p) => p.id === 'n-0');
    const [s0] = leaf?.sp ?? [];
    expect(s0?.kids?.map((c) => c.nid)).toEqual(['k0', 'k1']);
    const r = L.DR + 11;
    const walk = (parent: { x: number; y: number }, from: { x: number; y: number }, list: readonly { x: number; y: number; k: number; kids?: readonly never[] | readonly unknown[] }[]): void => {
      const out = Math.atan2(parent.y - from.y, parent.x - from.x);
      const da = 0.62;
      list.forEach((c, i) => {
        expect(Math.hypot(c.x - parent.x, c.y - parent.y)).toBeCloseTo(r, 9);
        const turn = Math.atan2(c.y - parent.y, c.x - parent.x) - out;
        expect(Math.atan2(Math.sin(turn), Math.cos(turn))).toBeCloseTo((i - (list.length - 1) / 2) * da, 9);
      });
    };
    walk(s0 as { x: number; y: number }, leaf as { x: number; y: number }, s0?.kids ?? []);
    const k0 = s0?.kids?.[0];
    walk(k0 as { x: number; y: number }, s0 as { x: number; y: number }, k0?.kids ?? []);
    expect(k0?.kids?.[0]?.kids?.map((c) => c.nid)).toEqual(['k000']);
  });

  it('subTree gives the small leaves of a leaf, then after each of them what hangs on it, in order; for a tree of four levels it is the small leaves as they are', () => {
    const L = layoutMap(withKids());
    const leaf = L.T[0]?.pts.find((p) => p.id === 'n-0');
    expect(subTree(leaf ?? {}).map((q) => q.nid ?? '-')).toEqual(['-', 'k0', 'k00', 'k000', 'k01', 'k02', 'k1', '-']);
    const plain = layoutMap(radial()).T[0]?.pts.find((p) => p.id === 'n-0');
    expect(subTree(plain ?? {})).toEqual(plain?.sp);
    expect(subTree({})).toEqual([]);
  });

  it('a node below a small leaf takes no random number: the leaves and the small leaves stand where they stood, and the motion counts every moving node', () => {
    const base = layoutMap(radial());
    const deep = layoutMap(withKids());
    const at = (L: Layout) => L.T.map((b) => b.pts.map((p) => [p.id, p.x, p.y, (p.sp ?? []).map((q) => [q.x, q.y])]));
    expect(at(deep)).toEqual(at(base));
    expect(deep.minD).toBeLessThanOrEqual(base.minD);
    expect(deep.motion.total).toBeLessThanOrEqual(deep.motion.cap);
  });

  it('a radial tier puts what waits for you nearest to the axis of the branch, and the quiet ones after', () => {
    const L = layoutMap(radial());
    const south = L.T.find((b) => b.id === 'south');
    expect(south?.pts.map((p) => p.st)).toEqual(['waiting', 'burning', 'failed', ...rep('working', 5)]);
  });

  it('a state outside the vocabulary stops the drawing', () => {
    expect(() => layoutMap(withBranches(radial(), [{ id: 'x', name: 'X', open: 1, dots: dots('x', ['sleeping']) }]))).toThrow('unknown state');
  });

  it('a map with no branches is still a frame round the core, drawn quietly', () => {
    const L = layoutMap(withBranches(radial(), []));
    expect(L.T).toEqual([]);
    expect(L.forced).toBe(0);
    expect(Number.isFinite(L.VB.x + L.VB.y + L.VB.w + L.VB.h)).toBe(true);
    expect(L.minD).toBe(Infinity);
    expect(L.motion).toEqual({ cap: 24, core: 1, flows: 0, pulses: 0, orbits: 0, total: 1 });
  });
});

describe('forks of a grouped tier (S1b)', () => {
  it('a fork for each state that has a leaf, in the order of need', () => {
    const L = layoutMap(grouped());
    expect(L.T.map((b) => b.groups.map((g) => g.st))).toEqual([['blocked', 'review', 'working', 'idle'], ['working'], ['review', 'working']]);
  });

  it('a fork of one leaf has no dandelion: the leaf sits on the end of the fork', () => {
    const beta = layoutMap(grouped()).T[1];
    const g = beta?.groups[0];
    expect(g?.single).toBe(true);
    expect(g?.rd).toBe(0);
    expect([beta?.pts[0]?.x, beta?.pts[0]?.y]).toEqual([g?.tip.x, g?.tip.y]);
  });

  it('the leaves of a fork lie round its tip, within the reach of its dandelion', () => {
    const alpha = layoutMap(grouped()).T[0];
    for (const g of alpha?.groups ?? []) {
      for (const p of g.pts) expect(Math.hypot(p.x - g.tip.x, p.y - g.tip.y)).toBeLessThanOrEqual(g.B.ext + 3.5);
      expect(g.pts.every((p) => p.g === g.st)).toBe(true);
    }
  });

  it('the hint says which way the forks fan out round the thread: forward, the first fork is on the side that is turned from the thread to the right', () => {
    const turn = (fan: 'fwd' | 'rev'): number[] => {
      const L = layoutMap(withOpts(grouped(), { layout: { gamma: { fan } } }));
      const b = L.T[2];
      return (b?.groups ?? []).map((g) => (g.tip.x - (b?.hub.x ?? 0)) * (b?.out.y ?? 0) - (g.tip.y - (b?.hub.y ?? 0)) * (b?.out.x ?? 0));
    };
    const [f1, f2] = turn('fwd');
    const [r1, r2] = turn('rev');
    expect(f1 ?? 0).toBeGreaterThan(f2 ?? 0);
    expect(r1 ?? 0).toBeLessThan(r2 ?? 0);
  });

  it('with a least step the leaves keep it (S2g)', () => {
    const loose = layoutMap(grouped()).minD;
    const kept = layoutMap(withOpts(grouped(), { minPitch: 24 })).minD;
    expect(kept).toBeGreaterThan(loose);
    expect(kept).toBeGreaterThanOrEqual(24 - 3);
  });
});

describe('what moves at once never passes the ceiling (S2e)', () => {
  const busy = (): LayoutInput => withBranches(radial(), ['one', 'two', 'three'].map((id) => ({ id, name: id, open: 6, going: true, dots: dots(id, rep('working', 14)) })));

  it('forty-two working leaves in three branches move exactly as many nodes as the ceiling lets', () => {
    const L = layoutMap(busy());
    expect(L.motion).toEqual({ cap: 24, core: 1, flows: 3, pulses: 0, orbits: 20, total: 24 });
    expect(layoutMap(withOpts(busy(), { motionCap: 25 })).motion.total).toBe(25);
  });

  it('pulses and flows are counted first: what is left is the orbits', () => {
    const L = layoutMap(withBranches(radial(), [{ id: 'one', name: 'One', open: 3, going: true, dots: dots('o', [...rep('waiting', 5), ...rep('review', 4), ...rep('working', 30)]) }]));
    expect(L.motion.pulses).toBe(9);
    expect(L.motion.flows).toBe(1);
    expect(L.motion.total).toBe(L.motion.cap);
  });

  it('a dimmed leaf neither pulses nor orbits; a stale map has no flow and no orbit', () => {
    const dim = layoutMap(withBranches(radial(), [{ id: 'one', name: 'One', open: 1, going: true, dots: dots('o', ['waiting', 'working'], { 0: { dim: true }, 1: { dim: true } }) }]));
    expect(dim.motion).toMatchObject({ pulses: 0, orbits: 0 });
    const stale = layoutMap(withOpts(busy(), { stale: true }));
    expect(stale.motion).toEqual({ cap: 24, core: 1, flows: 0, pulses: 0, orbits: 0, total: 1 });
  });

  it('a branch where nothing is going has no flow, and its leaves no orbit', () => {
    const L = layoutMap(withBranches(radial(), [{ id: 'one', name: 'One', open: 2, going: false, dots: dots('o', rep('working', 6)) }]));
    expect(L.motion).toMatchObject({ flows: 0, orbits: 0 });
  });

  it('when one leaf is lit, only the lit ones of a branch orbit', () => {
    const L = layoutMap(withBranches(radial(), [{ id: 'one', name: 'One', open: 5, going: true, dots: dots('o', rep('working', 6), { 2: { hl: true } }) }]));
    expect(leavesOf(L).filter((p) => p.orb).map((p) => p.id)).toEqual(['o-2']);
  });
});
