// The check of a model before it is drawn. It names the node that breaks the tree and runs in time proportional
// to the number of nodes, whatever the depth (a cycle must never become a loop that does not end).
import type { TreeModel, TreeNode } from './types.js';

// The id of a node is a key of the picture (it goes into an id of the markup and into a reference to a gradient), so it holds
// letters, digits, a dash and an underscore, nothing else. A space or a bracket would break the picture without a word.
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export type ProblemCode =
  | 'empty-id'
  | 'bad-id'
  | 'duplicate-node'
  | 'duplicate-tier'
  | 'unknown-tier'
  | 'no-root'
  | 'many-roots'
  | 'orphan'
  | 'cycle';

export interface ModelProblem {
  readonly code: ProblemCode;
  // The id of the node (or of the tier) at fault; empty when nothing has an id (no root).
  readonly id: string;
  readonly message: string;
}

export class ModelError extends Error {
  readonly problems: readonly ModelProblem[];
  constructor(problems: readonly ModelProblem[]) {
    super(`the model is not a tree: ${problems.map((p) => p.message).join('; ')}`);
    this.name = 'ModelError';
    this.problems = problems;
  }
}

export function validateModel(model: TreeModel): ModelProblem[] {
  const problems: ModelProblem[] = [];
  const add = (code: ProblemCode, id: string, message: string): void => void problems.push({ code, id, message });

  const tierIds = new Set<string>();
  for (const tier of model.tiers) {
    if (tierIds.has(tier.id)) add('duplicate-tier', tier.id, `tier "${tier.id}" is declared twice`);
    tierIds.add(tier.id);
  }

  const byId = new Map<string, TreeNode>();
  for (const node of model.nodes) {
    if (node.id === '') add('empty-id', '', 'a node has an empty id');
    else if (!SAFE_ID.test(node.id)) add('bad-id', node.id, `node "${node.id}" has an id outside letters, digits, "-" and "_"`);
    if (byId.has(node.id)) add('duplicate-node', node.id, `node "${node.id}" appears twice`);
    else byId.set(node.id, node);
    if (!tierIds.has(node.tier)) add('unknown-tier', node.id, `node "${node.id}" is in tier "${node.tier}", which is not declared`);
  }

  const roots = model.nodes.filter((node) => node.parent === undefined);
  if (roots.length === 0) add('no-root', '', 'the model has no root');
  for (const extra of roots.slice(1)) add('many-roots', extra.id, `node "${extra.id}" is a second root`);

  for (const node of model.nodes) {
    if (node.parent !== undefined && !byId.has(node.parent)) {
      add('orphan', node.id, `node "${node.id}" names the parent "${node.parent}", which is not in the model`);
    }
  }

  // Walk up from every node once: `open` marks the walk in progress, `done` a node already known to end well.
  const mark = new Map<string, 'open' | 'done'>();
  for (const start of model.nodes) {
    const walked: string[] = [];
    let current: TreeNode | undefined = byId.get(start.id);
    while (current !== undefined) {
      const seen = mark.get(current.id);
      if (seen === 'done') break;
      if (seen === 'open') {
        add('cycle', current.id, `node "${current.id}" is its own ancestor`);
        break;
      }
      mark.set(current.id, 'open');
      walked.push(current.id);
      current = current.parent === undefined ? undefined : byId.get(current.parent);
    }
    for (const id of walked) mark.set(id, 'done');
  }
  return problems;
}

export function assertModel(model: TreeModel): void {
  const problems = validateModel(model);
  if (problems.length > 0) throw new ModelError(problems);
}
