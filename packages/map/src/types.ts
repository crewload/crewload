// The model the map draws: a tree of any depth. What a node means (a folder, a team, a task) is not known here:
// the caller names every tier and every node, the module only draws them. Nothing in these types describes a person.

export type Theme = 'dark' | 'light';

// How the nodes of one tier are laid out: `grouped` puts the children into forks by state, `radial` spreads them
// around the node in rings. The kind is read from the tier of the branches (the children of the root): it rules how
// the children of that tier are laid out. A tree deeper than that tier is revisited in the slice of the deep tree.
export type TierKind = 'grouped' | 'radial';

export interface TierDef {
  readonly id: string;
  readonly label: string;
  readonly kind: TierKind;
}

// What a node is doing; a node without a state is drawn quiet.
export type NodeState = 'blocked' | 'review' | 'working' | 'idle' | 'waiting' | 'burning' | 'failed' | 'done';

// The shape of a mark next to its colour: `c` a circle, `q` a rounded square (a second kind of node on one picture).
export type Shape = 'c' | 'q';

// Counts only. The names of the tasks never enter the module; the sum over a branch is the caller's work.
export interface QueueNumbers {
  readonly open: number;
  readonly unassigned: number;
}

export interface TreeNode {
  readonly id: string;
  // The `id` of one of `TreeModel.tiers`.
  readonly tier: string;
  // Absent only on the one root: the core of the map.
  readonly parent?: string;
  readonly label: string;
  // The second line under the label.
  readonly sub?: string;
  readonly state?: NodeState;
  // Leaves folded into the number "+N" on this branch.
  readonly more?: number;
  readonly queue?: QueueNumbers;
}

export interface TreeModel {
  // In order, the first tier is the root.
  readonly tiers: readonly TierDef[];
  readonly nodes: readonly TreeNode[];
}

// Where a branch sits on the picture; every field is a hint, a missing one is computed.
export interface BranchLayout {
  readonly angle?: number;
  readonly bend?: number;
  readonly ring?: number;
  readonly label?: 'in' | 'v';
  readonly fan?: 'fwd' | 'rev';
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
  readonly hitR?: number;
}

export interface MapOptions {
  readonly theme: Theme;
  readonly scene?: Scene;
  // Per `TreeNode.id`.
  readonly layout?: Readonly<Record<string, BranchLayout>>;
  // The `id` of the node whose window is open.
  readonly open?: string;
}
