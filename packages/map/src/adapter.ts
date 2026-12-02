// The adapter: the tree the caller gives -> the input of the layout. It is the one place that knows both shapes. A tree is nodes that
// name their parents; the layout wants branches with their leaves in a list, and the helpers of a leaf as a list of states.
// Nothing here knows what a tier or a node means: the order of the nodes in the model is the order on the picture.
import type { BranchIn, DeepIn, DotIn, LayoutHint, LayoutInput } from './geometry.js';
import type { BranchLayout, BranchWindow, MapOptions, Scene, TreeModel, TreeNode } from './types.js';
import { assertModel } from './validate.js';
import type { BranchWin } from './window.js';

// The steps of the thickness of a thread by how many leaves of a branch run: one, two, three or four, five and more.
export const BINS: readonly (readonly [number, number])[] = [[1, 1], [2, 2], [3, 4], [5, Infinity]];

// The scene when the caller gives none: the size the first picture was drawn on (the layout fills the rest).
const SCENE: Scene = { rx: 262, ry: 158 };

// A `radial` tree has no limit of depth: the core, a branch, a leaf, a small leaf on a leaf, and below it every level is drawn the way a small leaf
// is. A `grouped` tree has three levels (the core, a branch, a leaf): the forks have no place for a small leaf, so a node below a leaf is refused.
const GROUPED_LEVELS = 3;

// A key that is there only when the value is: with `exactOptionalPropertyTypes` a missing key and an undefined one differ.
const opt = <K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } => (value === undefined ? {} : ({ [key]: value } as { [P in K]?: V }));

const hintOf = (h: BranchLayout): LayoutHint => ({
  ...opt('angle', h.angle), ...opt('bend', h.bend), ...opt('rr', h.reach), ...opt('lbl', h.label), ...opt('fan', h.fan), ...opt('pop', h.window),
});

export function toLayoutInput(model: TreeModel, options: MapOptions): LayoutInput {
  assertModel(model);

  const kids = new Map<string, TreeNode[]>();
  for (const node of model.nodes) {
    if (node.parent === undefined) continue;
    const list = kids.get(node.parent) ?? [];
    list.push(node);
    kids.set(node.parent, list);
  }
  const childrenOf = (id: string): readonly TreeNode[] => kids.get(id) ?? [];
  const root = model.nodes.find((n) => n.parent === undefined);
  if (root === undefined) throw new Error('map: the model has no root');

  const branchNodes = childrenOf(root.id);
  // The kind of the layout is the kind of the tier of the branches; the tiers deeper than that are not read.
  const kind = model.tiers.find((t) => t.id === branchNodes[0]?.tier)?.kind ?? 'radial';
  // Level by level from the root, so a tree of any width is walked once.
  let level: readonly TreeNode[] = [root];
  for (let depth = 0; level.length > 0; depth++) {
    const next = level.flatMap((n) => childrenOf(n.id));
    if (kind === 'grouped' && depth + 1 >= GROUPED_LEVELS && next.length > 0) {
      throw new Error(`map: node "${next[0]?.id ?? ''}" is deeper than the picture draws for a grouped tier (${GROUPED_LEVELS} levels: the core, a branch, a leaf)`);
    }
    level = next;
  }

  // A window is the window of a branch. On the core, on a leaf or on a small leaf it would be dropped without a word, so it is refused by name.
  const branchIds = new Set(branchNodes.map((b) => b.id));
  for (const node of model.nodes) {
    if (node.window !== undefined && !branchIds.has(node.id)) {
      throw new Error(`map: node "${node.id}" has a window but is not a branch (only a child of the root can open a window)`);
    }
  }
  // `open` is the id of the branch whose window is drawn open. An id that opens nothing is refused by name (a swallowed option is worse
  // than a refused one): not a node of the model, not a branch, or a branch that has no window. A model of the root alone has no branch, so it
  // refuses every `open` too.
  if (options.open !== undefined) {
    const target = model.nodes.find((n) => n.id === options.open);
    if (target === undefined) throw new Error(`map: open "${options.open}" is not a node of the model`);
    if (!branchIds.has(target.id)) throw new Error(`map: open "${target.id}" is not a branch (only a child of the root can open a window)`);
    if (target.window === undefined) throw new Error(`map: open "${target.id}" is a branch without a window (nothing to open)`);
  }
  // The same for a `line`: it is the words of a leaf of a branch in the window of that branch; on the core, on a branch or on a small leaf
  // nothing would read it.
  const leafIds = new Set(branchNodes.flatMap((b) => childrenOf(b.id).map((l) => l.id)));
  for (const node of model.nodes) {
    if (node.line !== undefined && !leafIds.has(node.id)) {
      throw new Error(`map: node "${node.id}" has a line but is not a leaf of a branch (a line is the words of a leaf in the window of its branch)`);
    }
  }
  // A `list` is the item of a branch in the list of links. On the core, on a leaf or on a small leaf nothing would draw it, so it is refused by name;
  // and a list that has the items of some branches and not of others would show part of the map, so that is refused too.
  for (const node of model.nodes) {
    if (node.list !== undefined && !branchIds.has(node.id)) {
      throw new Error(`map: node "${node.id}" has a list item but is not a branch (only a child of the root has an item in the list of links)`);
    }
  }
  const listed = branchNodes.filter((b) => b.list !== undefined);
  if (listed.length > 0 && listed.length < branchNodes.length) {
    const missing = branchNodes.find((b) => b.list === undefined);
    throw new Error(`map: the branch "${missing?.id ?? ''}" has no list item, but ${listed.length} of ${branchNodes.length} branches have one (the list of links would show part of the map)`);
  }
  const tiers = new Set(branchNodes.map((b) => b.tier));
  if (tiers.size > 1) throw new Error(`map: the branches are in more than one tier (${[...tiers].map((t) => `"${t}"`).join(', ')}); the picture lays out one`);

  // What hangs on a small leaf: the same things a small leaf has, and its children; the key is missing on a node that has none.
  const deepOf = (n: TreeNode): DeepIn => {
    const below = childrenOf(n.id);
    return {
      id: n.id,
      st: n.state ?? 'idle',
      ...opt('tip', n.tip),
      aria: n.aria ?? n.label,
      ...opt('queue', n.queue),
      ...(below.length === 0 ? {} : { kids: below.map(deepOf) }),
    };
  };
  const dotOf = (leaf: TreeNode): DotIn => {
    const subs = childrenOf(leaf.id);
    return {
      id: leaf.id,
      st: leaf.state ?? 'idle',
      ...opt('shape', leaf.shape),
      ...opt('card', leaf.card),
      ...opt('cap', leaf.cap),
      aria: leaf.aria ?? leaf.label,
      ...opt('tip', leaf.tip),
      ...opt('queue', leaf.queue),
      ...(subs.length === 0 ? {} : { subs: subs.map((s) => s.state ?? 'idle'), subTips: subs.map((s) => s.tip), subAria: subs.map((s) => s.aria ?? s.label), subIds: subs.map((s) => s.id), ...(subs.some((s) => s.queue !== undefined) ? { subQueues: subs.map((s) => s.queue) } : {}),
        ...(subs.some((s) => childrenOf(s.id).length > 0) ? { subKids: subs.map((s) => { const below = childrenOf(s.id); return below.length === 0 ? undefined : below.map(deepOf); }) } : {}) }),
    };
  };
  // The lines of a window are the leaves of the branch, in the order of the model; the small leaves on a leaf are not lines. The words of a
  // line are the `line` of its leaf and nothing else: a leaf without it is refused, and the label is not used in its place.
  const winOf = (b: TreeNode, window: BranchWindow): BranchWin => ({
    window,
    lines: childrenOf(b.id).map((leaf) => {
      if (leaf.line === undefined) throw new Error(`map: the window of the branch "${b.id}" needs the words of the leaf "${leaf.id}" (its \`line\`)`);
      return { id: leaf.id, state: leaf.state ?? 'idle', ...opt('shape', leaf.shape), text: leaf.line };
    }),
  });
  const branchOf = (b: TreeNode): BranchIn => ({
    id: b.id,
    name: b.label,
    ...opt('sub', b.sub),
    open: b.active ?? 0,
    going: b.going ?? false,
    dots: childrenOf(b.id).map(dotOf),
    ...opt('more', b.more),
    ...opt('aria', b.aria),
    ...opt('groupAria', b.groupAria),
    ...opt('hubAria', b.hubAria),
    ...opt('tipB', b.tip),
    ...opt('queue', b.queue),
    ...(b.window === undefined ? {} : { win: winOf(b, b.window) }),
  });

  const scene = options.scene ?? SCENE;
  const layout: Record<string, LayoutHint> = {};
  for (const [id, h] of Object.entries(options.layout ?? {})) layout[id] = hintOf(h);
  return {
    kind,
    ...opt('W', scene.width), ...opt('cx', scene.cx), ...opt('cy', scene.cy), rx: scene.rx, ry: scene.ry, ...opt('start', scene.start), ...opt('dotR', scene.dotR),
    layout,
    bins: options.bins ?? BINS,
    core: { t: root.label, ...opt('s', root.sub), id: root.id, ...opt('queue', root.queue) },
    branches: branchNodes.map(branchOf),
    ...(listed.length === 0 ? {} : { list: branchNodes.flatMap((b) => (b.list === undefined ? [] : [{ id: b.id, name: b.label, state: b.list.state, text: b.list.text }])) }),
    aria: root.aria ?? root.label,
  };
}
