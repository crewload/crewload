// The model the map draws: a tree of any depth. What a node means (a folder, a team, a task) is not known here:
// the caller names every tier and every node, the module only draws them. Nothing in these types describes a person.

export type Theme = 'dark' | 'light';

// How the nodes of one tier are laid out: `grouped` puts the children into forks by state, `radial` spreads them
// around the node in rings. The kind is read from the tier of the branches (the children of the root): it rules how
// the children of that tier are laid out. The kind of a tier deeper than the branches is not read (the picture draws every level below a leaf the
// way it draws a small leaf). A `radial` tree has no limit of depth; a `grouped` tree has three levels (the core, a branch, a leaf): a node below
// a leaf is refused by name, because the forks have no place to draw it.
export type TierKind = 'grouped' | 'radial';

export interface TierDef {
  readonly id: string;
  readonly label: string;
  readonly kind: TierKind;
}

// What a node is doing; a node without a state is drawn quiet (idle).
export type NodeState = 'blocked' | 'review' | 'working' | 'idle' | 'waiting' | 'burning' | 'failed' | 'done';

// The shape of a mark next to its colour: `c` a circle, `q` a rounded square (a second kind of node on one picture).
export type Shape = 'c' | 'q';

// Counts only. The names of the tasks never enter the module; the sum over a branch is the caller's work.
export interface QueueNumbers {
  readonly open: number;
  readonly unassigned: number;
}

// The item of a branch in the list of links: the state its mark shows, and the second line under the name (the name is the label of the branch).
export interface ListEntry {
  readonly state: NodeState;
  readonly text: string;
}

export interface TreeNode {
  readonly id: string;
  // The `id` of one of `TreeModel.tiers`.
  readonly tier: string;
  // Absent only on the one root: the core of the map.
  readonly parent?: string;
  // On the root and on a branch the name drawn on the picture; on a leaf it is read aloud when `aria` is missing.
  readonly label: string;
  // The second line under the label.
  readonly sub?: string;
  readonly state?: NodeState;
  // Leaves folded into the number "+N" on this branch.
  readonly more?: number;
  readonly queue?: QueueNumbers;
  // What a screen reader says about the node. On the root: the name of the whole picture.
  readonly aria?: string;
  // The lines of the tip shown when the node is pointed at.
  readonly tip?: readonly string[];
  // The shape of the mark of a leaf (a second kind of node on one picture).
  readonly shape?: Shape;
  // The two lines of a leaf that has its own live caption.
  readonly cap?: readonly [string, string];
  // The leaf opens a card of its own (the page draws the card, the map only marks the leaf).
  readonly card?: boolean;
  // Branch only. How many of its leaves are running: it sets the thickness of its thread. Not counted from the leaves:
  // a branch that folds its leaves into "+N" has more running than it shows.
  readonly active?: number;
  // Branch only. Something on it is moving: its thread flows.
  readonly going?: boolean;
  // Branch only. The name of the group of its leaves, and of its hub, read aloud.
  readonly groupAria?: string;
  readonly hubAria?: string;
  // Branch only. The window the branch opens: every word in it is the caller's. A window on any other node is refused.
  readonly window?: BranchWindow;
  // Branch only. The item of the branch in the list of links under the picture: every word in it is the caller's. A branch that has one needs
  // every other branch to have one (a list that shows part of the map is refused); on any other node it is refused by name.
  readonly list?: ListEntry;
  // Leaf only: the words of this leaf in the window of its branch. A branch with a window needs one on each of its leaves (no fall back to
  // `label`); on a leaf of a branch with no window it is never read. On the core, on a branch or on a small leaf it is refused by name.
  readonly line?: string;
}

// The window of a branch, as data: every word in it comes from the caller, ready to be read (the module has no word of its own).
// One fact of the window: a small caption over its value.
export interface WindowCell {
  readonly label: string;
  readonly value: string;
}

// What the window shows under its facts: bars (one value each, the last one is "now") or, when there is nothing to chart, one sentence.
export type WindowChart =
  | {
      readonly kind: 'bars';
      readonly values: readonly number[];
      readonly caption: string;
      // What "now" is called and its value as a text: a sum, a count; the module never writes a number into words.
      readonly nowLabel: string;
      readonly nowValue: string;
      // The two ends of the axis, and the sentence a screen reader gets in place of the picture.
      readonly axis: readonly [string, string];
      readonly aria: string;
    }
  | { readonly kind: 'note'; readonly text: string };

export interface BranchWindow {
  readonly title: string;
  readonly sub: string;
  readonly cells: readonly WindowCell[];
  readonly chart: WindowChart;
  // The last line, under the leaves.
  readonly closing: string;
}

export interface TreeModel {
  // In order, the first tier is the root.
  readonly tiers: readonly TierDef[];
  readonly nodes: readonly TreeNode[];
}

// Where a branch sits on the picture; every field is a hint, a missing one is computed.
export interface BranchLayout {
  // Degrees round the core.
  readonly angle?: number;
  readonly bend?: number;
  // How far from the core, as a multiple of the radius of the scene.
  readonly reach?: number;
  // Where the name sits: inside the picture or standing upright.
  readonly label?: 'in' | 'v';
  readonly fan?: 'fwd' | 'rev';
  // The side the window of the branch opens to.
  readonly window?: 'left' | 'right';
}

// The scene the tree is drawn on (units of the picture, not pixels).
export interface Scene {
  readonly width?: number;
  readonly cx?: number;
  readonly cy?: number;
  readonly rx: number;
  readonly ry: number;
  readonly start?: number;
  readonly dotR?: number;
}

export interface MapOptions {
  readonly theme: Theme;
  readonly scene?: Scene;
  // Per `TreeNode.id` of a branch.
  readonly layout?: Readonly<Record<string, BranchLayout>>;
  // The steps of the thickness of a thread, by the `active` of the branch: [from, to] each, the last may be open-ended.
  readonly bins?: readonly (readonly [number, number])[];
  // The `id` of the branch whose window is drawn open; the others stay closed. An id that opens nothing is refused by name: not a node of the
  // model, not a branch, a branch without a window, or any id on a model of the root alone.
  readonly open?: string;
  // The legend under the picture, inside the root of the map (where the colours of the marks are declared). A model of the root alone has none.
  readonly legend?: MapLegend;
}

// One mark of the legend: a state of the vocabulary (another name is refused), its shape, and the words the caller gives for it.
export interface LegendMark {
  readonly state: string;
  readonly shape?: Shape;
  readonly label: string;
}

// Every word of the legend comes from the caller: the name a screen reader gets, the marks, what a thicker thread means (the module adds the
// steps of the bins after it), what a thread of beads means, and an optional sentence above the legend.
export interface MapLegend {
  readonly aria: string;
  readonly marks: readonly LegendMark[];
  readonly threads: string;
  readonly beads: string;
  readonly note?: string;
}
