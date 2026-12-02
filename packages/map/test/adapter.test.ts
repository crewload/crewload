// S1d, S8h (the part a unit test can hold): the adapter turns a tree into the input of the layout. A small tree the test writes itself,
// each field of a node checked on its own way to the layout, so a field that is swapped, dropped or invented is caught by name.
import { describe, expect, it } from 'vitest';
import { BINS, toLayoutInput } from '../src/adapter.js';
import type { BranchWindow, MapOptions, TreeModel, TreeNode } from '../src/types.js';

const tiers = [
  { id: 'a', label: 'First', kind: 'radial' },
  { id: 'b', label: 'Second', kind: 'radial' },
  { id: 'c', label: 'Third', kind: 'radial' },
  { id: 'd', label: 'Fourth', kind: 'radial' },
] as const;
const nodes: TreeNode[] = [
  { id: 'r', tier: 'a', label: 'Core', sub: 'second line', aria: 'The whole map' },
  { id: 'b1', tier: 'b', parent: 'r', label: 'North', sub: 'north line', active: 3, going: true, more: 2, aria: 'north aria', groupAria: 'north group', hubAria: 'north hub', tip: ['n1', 'n2'] },
  { id: 'l1', tier: 'c', parent: 'b1', label: 'Leaf one', state: 'working', shape: 'q', card: true, cap: ['c1', 'c2'], aria: 'leaf aria', tip: ['t1'] },
  { id: 'l1-s0', tier: 'd', parent: 'l1', label: 'Helper one', state: 'done', tip: ['ht'], aria: 'helper aria' },
  { id: 'l1-s1', tier: 'd', parent: 'l1', label: 'Helper two' },
  { id: 'l2', tier: 'c', parent: 'b1', label: 'Leaf two' },
  { id: 'b2', tier: 'b', parent: 'r', label: 'South' },
  { id: 'l3', tier: 'c', parent: 'b2', label: 'Leaf three', state: 'waiting' },
];
const model: TreeModel = { tiers, nodes };
const opts: MapOptions = { theme: 'dark' };

describe('toLayoutInput: the tree', () => {
  const input = toLayoutInput(model, opts);

  it('takes the core words and the name of the whole picture from the root', () => {
    expect(input.core).toStrictEqual({ t: 'Core', s: 'second line', id: 'r' });
    expect(input.aria).toBe('The whole map');
  });
  it('reads the name of the picture from the label of the root when `aria` is missing, and no second line when there is none', () => {
    const bare = toLayoutInput({ tiers, nodes: [{ id: 'r', tier: 'a', label: 'Bare core' }, ...nodes.slice(1)] }, opts);
    expect(bare.aria).toBe('Bare core');
    expect(bare.core).toStrictEqual({ t: 'Bare core', id: 'r' });
  });
  it('takes the kind of the layout from the tier of the branches, not from the first tier nor from the leaves', () => {
    expect(input.kind).toBe('radial');
    // A grouped tree has three levels, so the check of the kind is made on a tree without small leaves.
    const flat = nodes.filter((n) => n.tier !== 'd');
    const grouped = toLayoutInput({ tiers: tiers.map((t) => (t.id === 'b' ? { ...t, kind: 'grouped' as const } : { ...t, kind: 'radial' as const })), nodes: flat }, opts);
    expect(grouped.kind).toBe('grouped');
    const flipped = toLayoutInput({ tiers: tiers.map((t) => (t.id === 'b' ? { ...t, kind: 'radial' as const } : { ...t, kind: 'grouped' as const })), nodes }, opts);
    expect(flipped.kind).toBe('radial');
    // G2: the kind of a tier below the branches is not read: the same tree with every such tier turned the other way gives the same input.
    const turned = toLayoutInput({ tiers: tiers.map((t) => (t.id === 'c' || t.id === 'd' ? { ...t, kind: 'grouped' as const } : t)), nodes: [...nodes, { id: 'h-deep', tier: 'd', parent: 'l1-s0', label: 'Fifth level' }] }, opts);
    const same = toLayoutInput({ tiers, nodes: [...nodes, { id: 'h-deep', tier: 'd', parent: 'l1-s0', label: 'Fifth level' }] }, opts);
    expect(turned).toStrictEqual(same);
  });
  it('makes a branch of a child of the root, every field on its own key, and a missing field is a missing key', () => {
    expect(input.branches[0]).toStrictEqual({
      id: 'b1', name: 'North', sub: 'north line', open: 3, going: true, more: 2, aria: 'north aria', groupAria: 'north group', hubAria: 'north hub', tipB: ['n1', 'n2'],
      dots: [
        { id: 'l1', st: 'working', shape: 'q', card: true, cap: ['c1', 'c2'], aria: 'leaf aria', tip: ['t1'],
          subs: ['done', 'idle'], subTips: [['ht'], undefined], subAria: ['helper aria', 'Helper two'], subIds: ['l1-s0', 'l1-s1'] },
        { id: 'l2', st: 'idle', aria: 'Leaf two' },
      ],
    });
    // A branch with a leaf and nothing else said still counts nothing running and nothing moving: the node says so, the leaves do not.
    expect(input.branches[1]).toStrictEqual({ id: 'b2', name: 'South', open: 0, going: false, dots: [{ id: 'l3', st: 'waiting', aria: 'Leaf three' }] });
  });
  it('keeps the order of the model: branches, leaves and helpers come out as they are listed, whatever order the nodes are in', () => {
    const shuffled: TreeModel = { tiers, nodes: [...nodes].reverse() };
    const out = toLayoutInput(shuffled, opts);
    expect(out.branches.map((b) => b.id)).toEqual(['b2', 'b1']);
    expect(out.branches[1]?.dots.map((d) => d.id)).toEqual(['l2', 'l1']);
    expect(out.branches[1]?.dots[1]?.subs).toEqual(['idle', 'done']);
    expect(out.branches[0]?.dots.map((d) => d.id)).toEqual(['l3']);
  });
  it('leaves the number of the folded leaves and the running count to the node: it counts nothing itself', () => {
    const folded = toLayoutInput({ tiers, nodes: nodes.map((n) => (n.id === 'b1' ? { ...n, active: 9, more: 40 } : n)) }, opts);
    expect(folded.branches[0]?.open).toBe(9);
    expect(folded.branches[0]?.more).toBe(40);
    expect(folded.branches[0]?.dots).toHaveLength(2);
  });
});

describe('toLayoutInput: the scene, the hints, the steps of the thread', () => {
  it('uses a scene of the first picture when none is given, and only its two radii', () => {
    const input = toLayoutInput(model, opts);
    expect(input.rx).toBe(262);
    expect(input.ry).toBe(158);
    for (const key of ['W', 'cx', 'cy', 'start', 'dotR']) expect(Object.keys(input)).not.toContain(key);
  });
  it('passes the scene on, each field to its own key', () => {
    const input = toLayoutInput(model, { ...opts, scene: { width: 900, cx: 450, cy: 300, rx: 200, ry: 100, start: -45, dotR: 7 } });
    expect([input.W, input.cx, input.cy, input.rx, input.ry, input.start, input.dotR]).toEqual([900, 450, 300, 200, 100, -45, 7]);
  });
  it('turns the hints of a branch into the hints of the layout, each on its own key', () => {
    const input = toLayoutInput(model, { ...opts, layout: { b1: { angle: -96, bend: 0.1, reach: 1.05, label: 'v', fan: 'rev', window: 'left' }, b2: { angle: 10 } } });
    expect(input.layout).toStrictEqual({ b1: { angle: -96, bend: 0.1, rr: 1.05, lbl: 'v', fan: 'rev', pop: 'left' }, b2: { angle: 10 } });
  });
  it('has no hints when the caller gives none', () => {
    expect(toLayoutInput(model, opts).layout).toStrictEqual({});
  });
  it('steps the thread one, two, three or four, five and more by default, and takes the steps of the caller when given', () => {
    expect(toLayoutInput(model, opts).bins).toBe(BINS);
    expect(BINS).toEqual([[1, 1], [2, 2], [3, 4], [5, Infinity]]);
    const mine = [[1, 3], [4, 9]] as const;
    expect(toLayoutInput(model, { ...opts, bins: mine }).bins).toBe(mine);
  });
});

const winOf = (title: string): BranchWindow => ({ title, sub: `${title} folder`, cells: [{ label: 'sessions', value: '2' }], chart: { kind: 'note', text: 'nothing to chart' }, closing: 'Esc closes' });
const withWindow = (extra: Readonly<Record<string, Partial<TreeNode>>> = {}): TreeNode[] =>
  nodes.map((n) => {
    const own: Partial<TreeNode> = n.id === 'b1' ? { window: winOf('North') } : n.id === 'l1' ? { line: 'building the page' } : n.id === 'l2' ? { line: 'waiting for a word' } : {};
    return { ...n, ...own, ...(extra[n.id] ?? {}) };
  });

describe('toLayoutInput: the window of a branch (data in, data out)', () => {
  it('a branch with a window carries it with one line per leaf: the id, the state (idle when none), the shape, the words of `line`, in the order of the model', () => {
    const out = toLayoutInput({ tiers, nodes: withWindow() }, opts);
    expect(out.branches[0]?.win).toStrictEqual({
      window: winOf('North'),
      lines: [{ id: 'l1', state: 'working', shape: 'q', text: 'building the page' }, { id: 'l2', state: 'idle', text: 'waiting for a word' }],
    });
  });
  it('changes nothing else of the branch, and a branch without a window has no key for one', () => {
    const plain = toLayoutInput(model, opts);
    const out = toLayoutInput({ tiers, nodes: withWindow() }, opts);
    const { win, ...rest } = out.branches[0] as typeof out.branches[number];
    expect(win).toBeDefined();
    expect(rest).toStrictEqual(plain.branches[0]);
    expect(out.branches[1]).toStrictEqual(plain.branches[1]);
    expect('win' in (out.branches[1] as object)).toBe(false);
  });
  it('the small leaves on a leaf are not lines of the window: only the leaves of the branch are', () => {
    const out = toLayoutInput({ tiers, nodes: withWindow() }, opts);
    expect(out.branches[0]?.win?.lines.map((l) => l.id)).toEqual(['l1', 'l2']);
  });
  it('two branches with windows each get their own leaves as lines, never the leaves of the other', () => {
    const both = withWindow({ b2: { window: winOf('South') }, l3: { line: 'the only leaf of south' } });
    const out = toLayoutInput({ tiers, nodes: both }, opts);
    expect(out.branches[0]?.win?.window.title).toBe('North');
    expect(out.branches[1]?.win).toStrictEqual({ window: winOf('South'), lines: [{ id: 'l3', state: 'waiting', text: 'the only leaf of south' }] });
  });
  it('a `line` on a leaf of a branch that has no window is never read, and is no error', () => {
    const out = toLayoutInput({ tiers, nodes: withWindow({ l3: { line: 'unused words' } }) }, opts);
    expect('win' in (out.branches[1] as object)).toBe(false);
    expect(JSON.stringify(out)).not.toContain('unused words');
  });
  it('refuses a window on the root, on a leaf and on a small leaf, naming the node (a window the picture would drop is worse than a refused one)', () => {
    for (const id of ['r', 'l1', 'l1-s0']) {
      expect(() => toLayoutInput({ tiers, nodes: withWindow({ [id]: { window: winOf('Nope') } }) }, opts)).toThrow(new RegExp(`"${id}".*window`));
    }
  });
  it('refuses a `line` on the root, on a branch and on a small leaf, naming the node (only a leaf of a branch can be a line of a window; a line the picture would drop is worse than a refused one)', () => {
    for (const id of ['r', 'b1', 'b2', 'l1-s0']) {
      expect(() => toLayoutInput({ tiers, nodes: withWindow({ [id]: { line: 'no place for it' } }) }, opts)).toThrow(new RegExp(`"${id}".*line`));
    }
  });
  it('refuses a window whose leaf has no line, naming the leaf: no fall back to the label', () => {
    const missing = nodes.map((n) => (n.id === 'b1' ? { ...n, window: winOf('North') } : n.id === 'l1' ? { ...n, line: 'building the page' } : n));
    expect(() => toLayoutInput({ tiers, nodes: missing }, opts)).toThrow(/"l2".*"b1"|"b1".*"l2"/);
  });
});

describe('toLayoutInput: the open window (`options.open`)', () => {
  const withWin = (): TreeNode[] => withWindow();
  it('takes the id of a branch that has a window, and the layout input is the same as without it (the open window is drawn, not laid out)', () => {
    const plain = toLayoutInput({ tiers, nodes: withWin() }, opts);
    expect(toLayoutInput({ tiers, nodes: withWin() }, { ...opts, open: 'b1' })).toStrictEqual(plain);
  });
  it('refuses an id that is not in the model, naming it (an option that opens nothing is worse than a refused one)', () => {
    expect(() => toLayoutInput({ tiers, nodes: withWin() }, { ...opts, open: 'ghost' })).toThrow(/open "ghost" is not a node of the model/);
  });
  it('refuses the root, a leaf and a small leaf, naming the node: only a branch opens a window', () => {
    for (const id of ['r', 'l1', 'l1-s0']) {
      expect(() => toLayoutInput({ tiers, nodes: withWin() }, { ...opts, open: id })).toThrow(new RegExp(`open "${id}" is not a branch`));
    }
  });
  it('refuses a branch that has no window, naming it', () => {
    expect(() => toLayoutInput({ tiers, nodes: withWin() }, { ...opts, open: 'b2' })).toThrow(/open "b2" is a branch without a window/);
  });
  it('refuses an open window on a model of the root alone: there is no branch, and the picture of a core must not swallow the option', () => {
    expect(() => toLayoutInput({ tiers, nodes: [nodes[0] as TreeNode] }, { ...opts, open: 'r' })).toThrow(/open "r" is not a branch/);
    expect(() => toLayoutInput({ tiers, nodes: [nodes[0] as TreeNode] }, { ...opts, open: 'ghost' })).toThrow(/open "ghost" is not a node/);
  });
});

// The list of links (S8j): a branch carries the mark of its state and the second line of its item in the list under the picture.
const withList = (extra: Readonly<Record<string, Partial<TreeNode>>> = {}): TreeNode[] =>
  nodes.map((n) => {
    const own: Partial<TreeNode> = n.id === 'b1' ? { list: { state: 'waiting', text: 'north item line' } } : n.id === 'b2' ? { list: { state: 'working', text: 'south item line' } } : {};
    return { ...n, ...own, ...(extra[n.id] ?? {}) };
  });

describe('toLayoutInput: the list of links (data in, data out)', () => {
  it('gives one item for each branch, in the order of the model: the id, the label as the name, the state, the words of `list`', () => {
    expect(toLayoutInput({ tiers, nodes: withList() }, opts).list).toEqual([
      { id: 'b1', name: 'North', state: 'waiting', text: 'north item line' },
      { id: 'b2', name: 'South', state: 'working', text: 'south item line' },
    ]);
  });
  it('the order of the items is the order the branches are listed in the model: listed the other way round, they come out the other way round', () => {
    expect(toLayoutInput({ tiers, nodes: withList() }, opts).list?.map((i) => i.id)).toEqual(['b1', 'b2']);
    const swapped = [...withList()].reverse();
    expect(toLayoutInput({ tiers, nodes: swapped }, opts).list?.map((i) => i.id)).toEqual(['b2', 'b1']);
  });
  it('a model with no `list` on any branch has no list at all: no key, so the picture draws no `ul`', () => {
    expect('list' in toLayoutInput(model, opts)).toBe(false);
  });
  it('changes nothing else: the branches, the dots and the hints are the same with and without the list', () => {
    const a = toLayoutInput(model, opts);
    const b = toLayoutInput({ tiers, nodes: withList() }, opts);
    const { list, ...rest } = b;
    expect(list).toHaveLength(2);
    expect(rest).toEqual(a);
  });
  it('refuses a `list` on the root, on a leaf and on a small leaf, naming the node (an item the picture would drop is worse than a refused one)', () => {
    for (const id of ['r', 'l1', 'l1-s0']) {
      expect(() => toLayoutInput({ tiers, nodes: withList({ [id]: { list: { state: 'idle', text: 'no place' } } }) }, opts)).toThrow(new RegExp(`"${id}".*list`));
    }
  });
  it('refuses a list that some branches have and others have not, naming the branch with no item (the list would show part of the map)', () => {
    const half = nodes.map((n) => (n.id === 'b1' ? { ...n, list: { state: 'waiting' as const, text: 'only one' } } : n));
    expect(() => toLayoutInput({ tiers, nodes: half }, opts)).toThrow(/"b2".*list/);
  });
});

describe('toLayoutInput: what it refuses', () => {
  it('refuses a tree that is not a tree (the error names the node), before anything else', () => {
    expect(() => toLayoutInput({ tiers, nodes: [...nodes, { id: 'x', tier: 'b', parent: 'ghost', label: 'X' }] }, opts)).toThrow(/"x"/);
  });
  it('G1: a grouped tree has three levels: a node below a leaf is refused by name', () => {
    const grouped = tiers.map((t) => (t.id === 'b' ? { ...t, kind: 'grouped' as const } : t));
    expect(() => toLayoutInput({ tiers: grouped, nodes }, opts)).toThrow(/"l1-s0" is deeper/);
    const flat = nodes.filter((n) => n.tier !== 'd');
    expect(() => toLayoutInput({ tiers: grouped, nodes: flat }, opts)).not.toThrow();
  });
  it('a radial tree has no limit of depth: a node of the fifth level, and of the ninth, is taken', () => {
    const chain: TreeNode[] = Array.from({ length: 6 }, (_, i) => ({ id: `n${i + 5}`, tier: 'd', parent: i === 0 ? 'l1-s0' : `n${i + 4}`, label: `Level ${i + 5}` }));
    expect(() => toLayoutInput({ tiers, nodes: [...nodes, ...chain.slice(0, 1)] }, opts)).not.toThrow();
    expect(() => toLayoutInput({ tiers, nodes: [...nodes, ...chain] }, opts)).not.toThrow();
  });
  it('refuses branches that stand in more than one tier', () => {
    const mixed = nodes.map((n) => (n.id === 'b2' ? { ...n, tier: 'c' } : n));
    expect(() => toLayoutInput({ tiers, nodes: mixed }, opts)).toThrow(/more than one tier/);
  });
  it('takes a root alone: no branches, the layout gets an empty list', () => {
    expect(toLayoutInput({ tiers, nodes: [nodes[0] as TreeNode] }, opts).branches).toEqual([]);
  });
});

describe('toLayoutInput: what hangs below a small leaf (the fifth level and deeper)', () => {
  const below: TreeNode[] = [
    { id: 'd5', tier: 'd', parent: 'l1-s0', label: 'Fifth', state: 'working', tip: ['t5'], aria: 'fifth aria', queue: { open: 3, unassigned: 1 } },
    { id: 'd5b', tier: 'd', parent: 'l1-s0', label: 'Fifth too' },
    { id: 'd6', tier: 'd', parent: 'd5', label: 'Sixth', state: 'done' },
  ];
  const out = toLayoutInput({ tiers, nodes: [...nodes, ...below] }, opts);
  const dot = out.branches[0]?.dots[0];

  it('puts what hangs on a small leaf into `subKids`, by the place of the small leaf, each node with its id, state, tip, aria, numbers of the queue and its own children', () => {
    expect(dot?.subKids).toStrictEqual([
      [
        { id: 'd5', st: 'working', tip: ['t5'], aria: 'fifth aria', queue: { open: 3, unassigned: 1 }, kids: [{ id: 'd6', st: 'done', aria: 'Sixth' }] },
        { id: 'd5b', st: 'idle', aria: 'Fifth too' },
      ],
      undefined,
    ]);
  });
  it('the key is not there when no small leaf has anything below it, and the old fields are as they were', () => {
    const plain = toLayoutInput(model, opts).branches[0]?.dots[0];
    expect(Object.keys(plain ?? {})).not.toContain('subKids');
    expect({ ...dot, subKids: undefined }).toStrictEqual({ ...plain, subKids: undefined });
  });
});
