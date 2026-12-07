// S1c, S6a, S8e (the part a unit test can hold): the markup of the picture. The bytes are checked against the accepted page by the
// script of the card; here each promise of the markup is kept on inputs the test writes itself, without the page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { layoutMap } from '../src/geometry.js';
import type { BranchIn, DotIn, LayoutInput } from '../src/geometry.js';
import { drawMap } from '../src/layers.js';
import type { BranchWindow, Theme } from '../src/types.js';

const BINS = [[1, 1], [2, 2], [3, 4], [5, 99]] as const;
const dots = (pre: string, states: readonly string[], extra: Readonly<Record<number, Partial<DotIn>>> = {}): DotIn[] =>
  states.map((st, i) => ({ id: `${pre}-${i}`, st, ...(extra[i] ?? {}) }));
const rep = (st: string, n: number): string[] => Array.from({ length: n }, () => st);
// The window of a branch is data the caller gives: the words are the caller's, the module only puts them in place.
const winOf = (name: string, ids: readonly string[], over: Partial<BranchWindow> = {}): NonNullable<BranchIn['win']> => ({
  window: { title: name, sub: `${name} · inside`, cells: [{ label: 'sessions', value: String(ids.length) }], chart: { kind: 'note', text: `the note of ${name}` }, closing: 'Esc closes', ...over },
  lines: ids.map((id, i) => ({ id, state: i === 0 ? 'working' : 'waiting', text: `line ${i} of ${name}` })),
});

const radial = (): LayoutInput => ({
  kind: 'radial', W: 1000, cy: 330, rx: 262, ry: 158, start: -62, bins: BINS, dotR: 9, core: { t: 'Core', s: 'second line' }, aria: 'The picture',
  layout: { north: { angle: -96, lbl: 'in' }, east: { angle: -20, pop: 'left' }, south: { angle: 150, lbl: 'v' } },
  branches: [
    { id: 'north', name: 'North', sub: '6 leaves', open: 4, going: true, ring: 'warn', win: winOf('North', ['n-0', 'n-1', 'n-3']), hubAria: 'North: 4 open', groupAria: 'Group north', tipB: ['North', '4 open'],
      dots: dots('n', [...rep('working', 3), 'waiting', 'done', 'failed'], { 0: { hl: true, card: true, subs: ['working', 'done'] }, 3: { cap: ['A question?', 'waiting 3 min'], card: true }, 5: { dim: true } }) },
    { id: 'east', name: 'East', open: 1, going: true, win: winOf('East', ['e-0']), dots: dots('e', ['waiting', 'done', 'done']) },
    { id: 'west', name: 'West', open: 0, going: false, thin: true, dots: dots('w', ['done', 'done']) },
    { id: 'south', name: 'South', open: 6, going: true, more: 5, dots: dots('s', ['burning', 'waiting', ...rep('working', 5), 'failed']) },
  ],
});

const grouped = (): LayoutInput => ({
  kind: 'grouped', W: 1000, cy: 330, rx: 300, ry: 190, start: -90, bins: BINS, core: { t: 'Core' },
  branches: [
    { id: 'alpha', name: 'Alpha', open: 8, going: true, dots: dots('a', [...rep('idle', 12), ...rep('working', 8), ...rep('review', 3), ...rep('blocked', 2)]) },
    { id: 'beta', name: 'Beta', open: 1, going: true, dots: dots('b', ['working']) },
    { id: 'gamma', name: 'Gamma', open: 0, going: false, dots: dots('g', ['idle', 'idle']) },
  ],
});

const drawOf = (input: LayoutInput, theme: Theme = 'dark', open?: string): string =>
  drawMap(layoutMap(input), {
    theme, core: input.core,
    ...(open === undefined ? {} : { open }),
    ...(input.aria === undefined ? {} : { aria: input.aria }),
    ...(input.stale === undefined ? {} : { stale: input.stale }),
    ...(input.list === undefined ? {} : { list: input.list }),
  });

const count = (text: string, re: RegExp): number => (text.match(re) ?? []).length;
const drawings = (html: string): { wide: string; compact: string } => {
  const found = html.match(/<svg class="cl-mapsvg cl-art (?:wide|compact)"[\s\S]*?<\/svg>/g) ?? [];
  const wide = found.find((s) => s.includes('cl-art wide'));
  const compact = found.find((s) => s.includes('cl-art compact'));
  expect(found).toHaveLength(2);
  return { wide: wide ?? '', compact: compact ?? '' };
};

describe('the root and the two drawings (S1c)', () => {
  it('the root carries the theme and it is the only place that does', () => {
    for (const theme of ['dark', 'light'] as const) {
      const html = drawOf(radial(), theme);
      expect(html.startsWith(`<div class="cl-map cl-artmap" data-theme="${theme}" data-minleaf="`)).toBe(true);
      expect(count(html, /data-theme=/g)).toBe(1);
    }
    expect(drawOf(radial(), 'dark').replace(' data-theme="dark"', '')).toBe(drawOf(radial(), 'light').replace(' data-theme="light"', ''));
  });

  it('a stale picture says so on the root, a fresh one does not', () => {
    expect(drawOf({ ...radial(), stale: true }).startsWith('<div class="cl-map cl-artmap stale" ')).toBe(true);
    expect(drawOf(radial())).not.toContain(' stale');
  });

  it('the least step between leaves is written on the root, as the layout computed it', () => {
    const input = radial();
    const L = layoutMap(input);
    expect(drawOf(input)).toContain(` data-minleaf="${Math.round(L.minD * 10) / 10}"`);
  });

  it('the wide drawing has the words, the compact one has none', () => {
    const { wide, compact } = drawings(drawOf(radial()));
    for (const cls of ['lb-core', 'lb-cores', 'lb-n', 'lb-s', 'lb-c1', 'lb-c2', 'class="cap"']) {
      expect(wide).toContain(cls);
      expect(compact).not.toContain(cls);
    }
    expect(compact).not.toContain('class="lb"');
    expect(compact).toContain('viewBox="');
    expect(wide.match(/viewBox="([^"]+)"/)?.[1]).not.toBe(compact.match(/viewBox="([^"]+)"/)?.[1]);
  });

  it('the name of the picture is read aloud from the group, whatever the drawing', () => {
    const { wide, compact } = drawings(drawOf(radial()));
    for (const svg of [wide, compact]) expect(svg).toContain('role="group" aria-label="The picture"');
  });
});

describe('one stop for the keyboard per branch, a target of its own per leaf (S1c, S6a)', () => {
  it('each drawing has exactly one Tab stop for each branch, and every leaf is reached by the arrows only', () => {
    const input = radial();
    const { wide, compact } = drawings(drawOf(input));
    for (const svg of [wide, compact]) {
      expect(count(svg, /tabindex="0"/g)).toBe(input.branches.length);
      expect(count(svg, /class="br" data-cl-branch=/g)).toBe(input.branches.length);
      const leaves = count(svg, /class="lf(?: lf-sub)?" /g);
      expect(leaves).toBeGreaterThan(input.branches.length);
      expect(count(svg, /class="lf(?: lf-sub)?" [^>]*tabindex="-1" role="button"/g)).toBe(leaves);
    }
  });

  it('a leaf says what it is: a tip, a name read aloud, its state and its shape', () => {
    const input: LayoutInput = { ...radial(), branches: [{ id: 'one', name: 'One', open: 1, going: true, dots: [{ id: 'x', st: 'waiting', shape: 'q', tip: ['One', 'waiting'], aria: 'one: waiting' }, { id: 'y', st: 'done', tip: ['Two'] }] }] };
    const html = drawOf(input);
    expect(html).toContain('data-lf="x" data-node-id="x" data-tip="One|waiting"');
    expect(html).toContain('data-tip="One|waiting" data-sw="waiting q" tabindex="-1" role="button" aria-label="one: waiting"');
    expect(html).toContain('data-tip="Two" data-sw="done c" tabindex="-1" role="button" aria-label="Two"');
  });

  // Q-5 of N3: a part that holds `|` or `%` is percent-encoded for those two signs only, in the tip of a leaf and of a branch alike.
  it('a part of a tip that holds the separator or the percent sign is percent-encoded, in a leaf and in a branch', () => {
    const input: LayoutInput = { ...radial(), branches: [{ id: 'one', name: 'One', open: 1, going: true, tipB: ['a|b'], dots: [{ id: 'x', st: 'working', tip: ['a|b', '50%', 'x%7Cy'] }] }] };
    const html = drawOf(input);
    expect(html).toContain('data-lf="x" data-node-id="x" data-tip="a%7Cb|50%25|x%257Cy"');
    expect(html).toContain('data-tip="a%7Cb" data-hx="');
  });

  it('a small leaf is a leaf of its own with the id of its parent in the attribute, always a circle', () => {
    const html = drawOf(radial());
    expect(html).toContain('class="lf lf-sub" data-lf="n-0-s0"');
    expect(html).toContain('data-parent="n-0"');
    expect(count(html, /class="lf lf-sub" [^>]*data-sw="[a-z]+ c"/g)).toBe(count(html, /class="lf lf-sub"/g));
    // The parent is a rounded square; its small leaves stay circles.
    const input: LayoutInput = { ...radial(), branches: [{ id: 'one', name: 'One', open: 1, going: true, dots: [{ id: 'sq', st: 'working', shape: 'q', subs: ['working', 'done'] }] }] };
    const squares = drawOf(input);
    expect(squares).toContain('data-lf="sq" data-node-id="sq" data-sw="working q"');
    expect(count(drawings(squares).wide, /class="lf lf-sub" [^>]*data-sw="[a-z]+ c"/g)).toBe(2);
  });

  it('a leaf that opens a card says so, and so does its caption', () => {
    const html = drawOf(radial());
    expect(count(html, /class="lf" [^>]*data-card="n-0"/g)).toBe(2);
    expect(count(html, /class="cap" data-card="n-3"/g)).toBe(1);
    expect(count(html, /class="lf" [^>]*data-card="n-3"/g)).toBe(2);
    // The window of a branch has a button for every leaf of it; that is the window's, not a mark of the picture: no mark of `e-0` opens a card.
    expect(count(html, /class="(?:lf|cap)"[^>]*data-card="e-0"/g)).toBe(0);
  });

  it('a branch carries the words for its node and its group, and the numbers the page needs to open it', () => {
    const html = drawOf(radial());
    expect(html).toContain('role="group" aria-label="Group north" data-tip="North|4 open" data-hx="');
    expect(html).toContain('class="hubb" tabindex="0" role="button" aria-label="North: 4 open"');
    expect(html).toContain('class="hubb" tabindex="0" role="button" aria-label="East"');
    for (const name of ['data-hx', 'data-hy', 'data-te', 'data-md', 'data-bb', 'data-bm', 'data-bc']) expect(count(html, new RegExp(`${name}="`, 'g'))).toBe(8);
  });

  it('the ring of a branch is three circles named by the colour it was given', () => {
    const html = drawOf(radial());
    expect(count(html, /class="qr-key"/g)).toBe(2);
    expect(count(html, /class="qring-g q-warn"/g)).toBe(2);
    expect(count(html, /class="qr q-warn"/g)).toBe(2);
  });
});

describe('every reference has its definition (S1c)', () => {
  const refs = (html: string): string[] => [...html.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1] ?? '');
  const ids = (html: string): string[] => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1] ?? '');

  for (const [name, make] of [['radial', radial], ['grouped', grouped]] as const) {
    it(`${name}: each url(#id) points at an id defined once, and each thread has its gradient`, () => {
      const input = make();
      const html = drawOf(input);
      const defined = ids(html);
      expect(new Set(defined).size).toBe(defined.length);
      expect(refs(html).length).toBeGreaterThan(0);
      for (const r of refs(html)) expect(defined).toContain(r);
      for (const b of input.branches) expect(defined).toContain(`cl-th-${b.id}`);
    });
  }

  it('a thread that flows has a mask, one that does not has none; a stale picture has no flow at all', () => {
    const input = radial();
    const html = drawOf(input);
    const flowing = input.branches.filter((b) => b.going).map((b) => b.id);
    expect(count(html, /<mask /g)).toBe(flowing.length);
    expect(count(html, /class="glint"/g)).toBe(flowing.length * 2);
    expect(count(drawings(html).wide, /class="flow-w"/g)).toBe(flowing.length);
    for (const id of flowing) expect(html).toContain(`<mask id="cl-mk-${id}"`);
    const stale = drawOf({ ...radial(), stale: true });
    expect(count(stale, /<mask /g)).toBe(0);
    expect(count(stale, /class="glint"/g)).toBe(0);
  });

  it('a thread is a body that thins, a thread with nothing moving is a string of beads', () => {
    const html = drawOf(radial());
    const wide = drawings(html).wide;
    expect(count(wide, /class="thr bead" data-b="west"/g)).toBe(1);
    expect(count(wide, /class="thr bead"/g)).toBe(1);
    expect(count(wide, /<path class="thr" /g)).toBe(3);
    expect(count(wide, /class="thr-gl"/g)).toBe(3);
  });
});

describe('what moves, what sleeps (S2e, S6a)', () => {
  it('only a leaf that is not dimmed pulses; a dimmed one sits in its own group', () => {
    const html = drawOf(radial());
    const wide = drawings(html).wide;
    expect(count(wide, /class="marks dim"/g)).toBe(1);
    const dim = wide.match(/<g class="marks dim">[\s\S]*?<\/g><\/g>/)?.[0] ?? '';
    expect(dim).toContain('data-lf="n-5"');
    // 5a(i): a dimmed leaf is a node of the model like any other and keeps its id (`renderMap` never makes one — the adapter does not set `dim` — so only a direct drawing can show it).
    expect(dim, 'the dimmed leaf names itself by data-node-id').toContain('data-lf="n-5" data-node-id="n-5"');
    expect(dim).not.toContain('class="pulse');
    const lit = layoutMap(radial()).T.flatMap((b) => b.pts.filter((p) => !p.dim && (p.st === 'waiting' || p.st === 'review')));
    expect(count(wide, /class="pulse/g)).toBe(lit.length);
    expect(count(wide, /class="pulse pulse-w"/g)).toBe(lit.filter((p) => p.st === 'waiting').length);
  });

  it('a dimmed leaf that waits does not pulse, the one beside it that waits does', () => {
    const input: LayoutInput = { ...radial(), branches: [{ id: 'one', name: 'One', open: 2, going: true, dots: dots('o', ['waiting', 'waiting', 'review', 'review'], { 0: { dim: true }, 2: { dim: true } }) }] };
    const wide = drawings(drawOf(input)).wide;
    expect(count(wide, /class="pulse pulse-w"/g)).toBe(1);
    expect(count(wide, /class="pulse"/g)).toBe(1);
    const dim = wide.match(/<g class="marks dim">[\s\S]*?<\/g><\/g>/)?.[0] ?? '';
    expect(dim).toContain('data-lf="o-0"');
    expect(dim).not.toContain('pulse');
  });

  it('a leaf that is lit gets the ring of the light; the others do not', () => {
    const wide = drawings(drawOf(radial())).wide;
    expect(count(wide, /class="m-hl"/g)).toBe(1);
    expect(count(wide, /class="m-hl"/g)).toBe(layoutMap(radial()).T.flatMap((b) => b.pts.filter((p) => p.hl)).length);
  });

  it('the rings that circle are as many as the layout chose, each with its own speed', () => {
    const input = radial();
    const L = layoutMap(input);
    const orbs = L.motion.orbits;
    const wide = drawings(drawOf(input)).wide;
    expect(orbs).toBeGreaterThan(0);
    expect(count(wide, /class="orb"/g)).toBe(orbs);
    const durations = [...wide.matchAll(/animation-duration:([0-9.]+)s;animation-delay:-([0-9.]+)s/g)].map((m) => `${m[1]}/${m[2]}`);
    expect(new Set(durations).size).toBeGreaterThan(1);
  });

  it('the number of folded leaves is drawn on the branch that has them and on no other', () => {
    const wide = drawings(drawOf(radial())).wide;
    expect(count(wide, /class="more"/g)).toBe(1);
    expect(wide).toMatch(/class="more"><circle [^>]*\/><text [^>]*>\+5<\/text>/);
  });
});

describe('the pools and the forks of the light (S1c)', () => {
  it('a grouped tier has a pool under each fork that has a leaf and a watercolour under the ones that move', () => {
    const html = drawOf(grouped());
    const wide = drawings(html).wide;
    const L = layoutMap(grouped());
    const forks = L.T.flatMap((b) => b.groups.filter((g) => g.pts.some((p) => !p.dim)));
    expect(count(wide, /class="pool pool-/g)).toBe(forks.length);
    const quiet = forks.filter((g) => g.st === 'idle' || g.st === 'done').length;
    expect(quiet).toBeGreaterThan(0);
    expect(count(wide, /class="ptl ptl-/g)).toBe(forks.length - quiet);
    expect(wide).not.toContain('ptl-mute');
    expect(count(wide, /class="pool pool-mute"/g)).toBe(quiet);
  });

  it('a radial tier has a pool under every leaf that is not dimmed, and the colour is the colour of its state', () => {
    const input = radial();
    const wide = drawings(drawOf(input)).wide;
    const L = layoutMap(input);
    const leaves = L.T.flatMap((b) => b.pts.filter((p) => !p.dim));
    expect(count(wide, /class="pool pool-/g)).toBe(leaves.length);
    expect(count(wide, /class="pool pool-ok"/g)).toBe(leaves.filter((p) => p.st === 'working').length);
    expect(count(wide, /class="pool pool-warn"/g)).toBe(leaves.filter((p) => p.st === 'waiting').length);
    expect(count(wide, /class="pool pool-bad"/g)).toBe(leaves.filter((p) => ['blocked', 'burning', 'failed'].includes(p.st)).length);
  });

  it('the sun of a grouped tier is wider than the sun of a radial one', () => {
    expect(drawings(drawOf(grouped())).wide).toContain('class="sun-x" cx="500" cy="330" r="340"');
    expect(drawings(drawOf(radial())).wide).toContain('class="sun-x" cx="500" cy="330" r="280"');
  });

  it('a grouped tier draws forks and twigs of a fork, a radial one draws one twig for each leaf', () => {
    const g = drawings(drawOf(grouped())).wide;
    const r = drawings(drawOf(radial())).wide;
    expect(count(g, /class="fd fd-/g)).toBeGreaterThan(0);
    expect(count(g, /class="ftw t-/g)).toBeGreaterThan(0);
    expect(count(r, /class="fd /g)).toBe(0);
    expect(count(r, /class="twg twg-s"/g)).toBeGreaterThan(0);
  });
});

describe('the windows: made of data the caller gives, put in place by the layout (S8e)', () => {
  it('a branch with a window gets the window and a go-between; a branch without one gets neither', () => {
    const html = drawOf(radial());
    expect(count(html, /class="cl-pop"/g)).toBe(2);
    expect(count(html, /class="cl-proxy"/g)).toBe(2);
    expect(html).toContain('<div class="cl-pop" data-pop="north" role="group" aria-label="North" hidden style="left:');
    expect(html).toContain('<h3>North</h3><div class="cl-sub">North · inside</div><div class="cl-cells"><div><i>sessions</i><b>3</b></div></div><p class="cl-sub">the note of North</p>');
    expect(html).toContain('<p class="cl-sub">Esc closes</p></div>');
    expect(html).toContain('<span class="cl-proxy" data-branch="east" hidden></span>');
    expect(html).not.toContain('data-pop="west"');
  });

  // The tag of every window, whole: what the page reads (`hidden`) is in this tag and nowhere else.
  const popTags = (html: string): string[] => html.match(/<div class="cl-pop"[^>]*>/g) ?? [];
  const isOpen = (tag: string): boolean => !/ hidden[ >]/.test(tag);

  it('opens the window of the branch asked for and no other: that tag has no `hidden`, the rest keep it, the go-betweens keep it', () => {
    for (const id of ['north', 'east']) {
      const html = drawOf(radial(), 'dark', id);
      const tags = popTags(html);
      expect(tags).toHaveLength(2);
      expect(tags.filter(isOpen)).toHaveLength(1);
      expect(tags.find(isOpen)).toContain(`data-pop="${id}"`);
      expect(count(html, /<span class="cl-proxy" data-branch="[^"]*" hidden><\/span>/g)).toBe(2);
    }
  });
  it('draws nothing open when no id is given, in both themes', () => {
    for (const theme of ['dark', 'light'] as const) expect(popTags(drawOf(radial(), theme)).filter(isOpen)).toEqual([]);
  });
  it('the open window is the closed one without one `hidden` and nothing else (the page opens a window by `hidden=false` and by nothing else)', () => {
    const closed = drawOf(radial());
    const open = drawOf(radial(), 'dark', 'north');
    expect(open).not.toBe(closed);
    expect(open.length).toBe(closed.length - ' hidden'.length);
    expect(closed.replace('data-pop="north" role="group" aria-label="North" hidden', 'data-pop="north" role="group" aria-label="North"')).toBe(open);
  });
  it('an id that is no window of the picture opens nothing, and the picture is the closed one (the adapter refuses it by name before this)', () => {
    expect(drawOf(radial(), 'dark', 'nowhere')).toBe(drawOf(radial()));
  });

  it('the window sits on the side asked for, else on the side facing the core; above or below the point by its place', () => {
    const input = radial();
    const L = layoutMap(input);
    const html = drawOf(input);
    const north = html.match(/data-pop="north"[^>]*style="([^"]+)"/)?.[1] ?? '';
    const east = html.match(/data-pop="east"[^>]*style="([^"]+)"/)?.[1] ?? '';
    const lc = (id: string) => L.T.find((b) => b.id === id)?.lc;
    // east asked for `left`: the window opens to the left of the point, whatever side of the core the branch is on.
    expect(east).toContain('transform:translate(calc(-100% - ');
    expect(north.includes('translate(calc(-100% - ')).toBe((lc('north')?.x ?? 0) > L.cx);
    for (const [style, id] of [[north, 'north'], [east, 'east']] as const) {
      expect(style.includes(', -78%)')).toBe((lc(id)?.y ?? 0) > L.cy);
      expect(style.includes(', -16%)')).toBe(!((lc(id)?.y ?? 0) > L.cy));
    }
    const p = lc('north');
    expect(north).toContain(`left:${Math.round((((p?.x ?? 0) - L.VB.x) / L.VB.w) * 1000) / 10}%`);
  });

  it('every line of the window is a button that asks for the card of its leaf, in the order the caller gave', () => {
    const html = drawOf(radial());
    const north = html.slice(html.indexOf('data-pop="north"'), html.indexOf('data-pop="east"'));
    const ids = [...north.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['n-0', 'n-1', 'n-3']);
    expect(north).toContain('class="cl-lk" data-card="n-0">line 0 of North</button>');
  });

  it('a word of the caller never reaches the markup as markup, in any field of the window', () => {
    const evil = '<script>alert(1)</script>"\'&';
    const input = radial();
    const bars = { kind: 'bars', values: [1, 2], caption: evil, nowLabel: evil, nowValue: evil, axis: [evil, evil], aria: evil } as const;
    const hostile = winOf(evil, [evil], { sub: evil, closing: evil, cells: [{ label: evil, value: evil }], chart: bars });
    const html = drawOf({ ...input, branches: input.branches.map((b) => (b.id === 'north' ? { ...b, win: hostile } : b)) });
    const north = html.slice(html.indexOf('data-pop="north"'), html.indexOf('data-pop="east"'));
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('alert(1)</script>');
    // Each field comes out escaped: the title, the line under it, a caption and a value of a fact, the caption, the two words of "now", the two ends of the axis,
    // the sentence for a screen reader, the id and the words of a line, the closing line: 13 places, each its own copy of the escape.
    expect(count(north, /&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;'&amp;/g)).toBe(13);
  });
});

describe('the text of the caller never becomes markup (S8e)', () => {
  const HOSTILE = '<img src=x onerror=1>';
  const hostile = (): LayoutInput => ({
    ...radial(), aria: `${HOSTILE} "q" & co`, core: { t: `Core ${HOSTILE}`, s: `second ${HOSTILE}` },
    layout: {},
    branches: [
      { id: `a"b<c>`, name: `Name ${HOSTILE}`, sub: `Sub ${HOSTILE}`, open: 2, going: true, ring: `x"${HOSTILE}`, groupAria: `Group ${HOSTILE}`, hubAria: `Hub ${HOSTILE}`, tipB: [`tip ${HOSTILE}`, 'b'], aria: `Aria ${HOSTILE}`,
        dots: [{ id: `l"${HOSTILE}`, st: 'working', tip: [`t ${HOSTILE}`], aria: `a ${HOSTILE}`, card: true, subs: ['working'], subTips: [[`s ${HOSTILE}`]], subAria: [`sa ${HOSTILE}`] }, { id: 'w', st: 'waiting', cap: [`c1 ${HOSTILE}`, `c2 ${HOSTILE}`] }] },
    ],
  });

  it('no tag of the caller reaches the markup, in any attribute or any text', () => {
    const html = drawOf(hostile());
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    expect(html).not.toContain('"b<c>');
    expect(html).toContain('data-cl-branch="a&quot;b&lt;c&gt;"');
  });

  it('every attribute value stays closed: the quotes of the caller are quotes in the text', () => {
    const html = drawOf(hostile());
    const tags = html.match(/<[a-zA-Z][^>]*>/g) ?? [];
    for (const tag of tags) expect((tag.match(/"/g) ?? []).length % 2).toBe(0);
  });
});

describe('the markup carries no colour and no clock (S6a, S6b)', () => {
  it('no hex, rgb(), hsl() or named colour of its own: colour is a class', () => {
    for (const input of [radial(), grouped()]) {
      const html = drawOf(input).replace(/url\(#[^)]+\)/g, '');
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(html).not.toMatch(/rgba?\(|hsla?\(/);
      expect(html).not.toMatch(/(?:fill|stroke|stop-color|flood-color|color)\s*[:=]\s*"?(?:red|green|blue|black|white|gray|grey|orange|yellow|purple)/i);
    }
  });

  it('no clock and no chance: the source draws the same picture every time', () => {
    const src = readFileSync(new URL('../src/layers.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now/);
    expect(drawOf(radial())).toBe(drawOf(radial()));
  });

  it('the input stays as it was', () => {
    const input = radial();
    const before = JSON.stringify(input);
    drawOf(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe('a picture of a branch only, of nothing, and of a state outside the vocabulary', () => {
  it('no branch: the core and its words, no thread, no window', () => {
    const html = drawOf({ ...radial(), branches: [] });
    const { wide } = drawings(html);
    expect(wide).toContain('class="lb-core"');
    expect(wide).not.toContain('class="br"');
    expect(html).not.toContain('cl-pop');
    expect(html).toContain('data-minleaf="Infinity"');
  });

  it('a core with no second line draws no second line', () => {
    const { wide } = drawings(drawOf({ ...radial(), core: { t: 'Only' } }));
    expect(wide).toContain('class="lb-core"');
    expect(wide).not.toContain('lb-cores');
  });

  it('an id with a space is kept as it is in the definition: the adapter must give a safe one (FINDINGS Н4-19)', () => {
    const one: BranchIn = { id: 'weird id.1', name: 'Weird', open: 1, going: true, dots: dots('x', ['working']) };
    const html = drawOf({ ...radial(), branches: [one] });
    expect(html).toContain('<linearGradient id="cl-th-weird id.1"');
  });
});

// S8j: the list of links under the picture (the small screen shows it in place of the picture; the CSS of the map hides or shows it).
describe('the list of links (S8j)', () => {
  const listed = (): LayoutInput => ({
    ...radial(),
    list: [
      { id: 'north', name: 'North', state: 'waiting', text: 'north item' },
      { id: 'east', name: 'East', state: 'working', text: 'east item' },
      { id: 'west', name: 'West', state: 'done', text: 'west item' },
      { id: 'south', name: 'South', state: 'working', text: 'south item' },
    ],
  });
  it('stands after the stage of the picture and before the windows: one item for each branch of the input, in its order', () => {
    const html = drawOf(listed());
    const stageEnd = html.indexOf('</div>', html.indexOf('class="cl-stage"'));
    const at = html.indexOf('<ul class="cl-blist">');
    expect(at).toBeGreaterThan(stageEnd);
    expect(at).toBeLessThan(html.indexOf('class="cl-pop"'));
    expect(html.slice(at, html.indexOf('</ul>', at)).match(/<li class="cl-bl">/g)?.length).toBe(4);
    expect([...html.matchAll(/class="cl-lk" data-branch="([^"]*)">/g)].map((m) => m[1])).toEqual(['north', 'east', 'west', 'south']);
  });
  it('without a list nothing of it is drawn: no `ul`, no item', () => {
    const html = drawOf(radial());
    expect(html).not.toContain('cl-blist');
    expect(html).not.toContain('class="cl-bl"');
  });
  it('the list is not a window go-between: a window still has its hidden `cl-proxy`, the list item is a button with the same `data-branch`', () => {
    const html = drawOf(listed());
    expect(count(html, /class="cl-proxy" data-branch="/g)).toBe(2);
    expect(count(html, /class="cl-lk" data-branch="/g)).toBe(4);
  });
  it('a word of the caller never reaches the markup as markup, in the name or in the line of an item', () => {
    const evil = '<img src=x onerror=1>';
    const html = drawOf({ ...radial(), list: [{ id: 'north', name: `N ${evil}`, state: 'idle', text: `T ${evil}` }] });
    expect(html).not.toContain(evil);
    expect(html).toContain('N &lt;img src=x onerror=1&gt;');
  });
});
