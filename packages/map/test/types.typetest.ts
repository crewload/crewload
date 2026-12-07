// Type tests of the map module (S3, S8h; the list of links S8j). Compiled by `npm run typecheck` (tsconfig.test.json) and read by
// types.test.ts, which strips every `@ts-expect-error` line and demands that exactly the guarded line fails with TS2353
// and names the field written after `-- field:`. The rule: a node, a tier or the queue numbers carry no field about a person.
import type { BranchLayout, BranchWindow, LegendMark, ListEntry, MapLegend, MapOptions, QueueNumbers, Scene, TierDef, TreeModel, TreeNode, WindowCell, WindowChart } from '../src/index.js';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const pin = <T extends true>(): readonly T[] => [];

// S8h: the shape of what the other cards read (N3, N11, N13, N16, B5). A new key is a deliberate edit of this list.
pin<Equal<keyof QueueNumbers, 'open' | 'unassigned'>>();
pin<Equal<keyof TierDef, 'id' | 'label' | 'kind'>>();
pin<Equal<TierDef['kind'], 'grouped' | 'radial'>>();
pin<Equal<keyof TreeNode, 'id' | 'tier' | 'parent' | 'label' | 'sub' | 'state' | 'more' | 'queue' | 'aria' | 'tip' | 'shape' | 'cap' | 'card' | 'active' | 'going' | 'groupAria' | 'hubAria' | 'window' | 'list' | 'line'>>();
// The window of a branch: the first types of the module with free text in them. A field about a person would slip in here first.
pin<Equal<keyof BranchWindow, 'title' | 'sub' | 'cells' | 'chart' | 'closing'>>();
pin<Equal<keyof WindowCell, 'label' | 'value'>>();
// `keyof` of a union is only the keys both members share, so each member is pinned on its own.
pin<Equal<keyof Extract<WindowChart, { kind: 'bars' }>, 'kind' | 'values' | 'caption' | 'nowLabel' | 'nowValue' | 'axis' | 'aria'>>();
pin<Equal<keyof Extract<WindowChart, { kind: 'note' }>, 'kind' | 'text'>>();
pin<Equal<WindowChart['kind'], 'bars' | 'note'>>();
pin<Equal<TreeNode['window'], BranchWindow | undefined>>();
pin<Equal<TreeNode['line'], string | undefined>>();
// The item of a branch in the list of links: the state of its mark and the second line, nothing about a person (S8j).
pin<Equal<keyof ListEntry, 'state' | 'text'>>();
pin<Equal<TreeNode['list'], ListEntry | undefined>>();
pin<Equal<keyof TreeModel, 'tiers' | 'nodes'>>();
pin<Equal<keyof BranchLayout, 'angle' | 'bend' | 'reach' | 'label' | 'fan' | 'window'>>();
pin<Equal<keyof Scene, 'width' | 'cx' | 'cy' | 'rx' | 'ry' | 'start' | 'dotR'>>();
pin<Equal<keyof MapOptions, 'theme' | 'scene' | 'layout' | 'bins' | 'open' | 'legend'>>();
// The legend: words and states only, nothing about a person (slice c of card N3, part B2c).
pin<Equal<keyof MapLegend, 'aria' | 'marks' | 'threads' | 'beads' | 'note'>>();
pin<Equal<keyof LegendMark, 'state' | 'shape' | 'label'>>();
pin<Equal<MapOptions['theme'], 'dark' | 'light'>>();

// The same objects without the foreign field compile.
export const good: TreeNode = { id: 'a', tier: 't', label: 'A', queue: { open: 7, unassigned: 3 } };
export const goodModel: TreeModel = { tiers: [{ id: 't', label: 'Level 1', kind: 'radial' }], nodes: [good] };

// S3: no field about a person on the node, the tier, the queue numbers, the model or the options.
// @ts-expect-error -- field: person
export const bad1: TreeNode = { id: 'a', tier: 't', label: 'A', person: 'Alice Example' };
// @ts-expect-error -- field: owner
export const bad2: TreeNode = { id: 'a', tier: 't', label: 'A', owner: 'Alice Example' };
// @ts-expect-error -- field: assignee
export const bad3: TreeNode = { id: 'a', tier: 't', label: 'A', assignee: 'Alice Example' };
// @ts-expect-error -- field: title
export const bad4: QueueNumbers = { open: 1, unassigned: 0, title: 'Fix the invoice' };
// @ts-expect-error -- field: tasks
export const bad5: QueueNumbers = { open: 1, unassigned: 0, tasks: [] };
// @ts-expect-error -- field: assignee
export const bad6: QueueNumbers = { open: 1, unassigned: 0, assignee: 'Alice Example' };
// @ts-expect-error -- field: name
export const bad7: QueueNumbers = { open: 1, unassigned: 0, name: 'Alice Example' };
// @ts-expect-error -- field: person
export const bad8: TierDef = { id: 't', label: 'L', kind: 'radial', person: 'Alice Example' };
// @ts-expect-error -- field: person
export const bad9: TreeNode = { id: 'a', tier: 't', label: 'A', queue: { open: 1, unassigned: 0, person: 'Alice Example' } };
// @ts-expect-error -- field: owner
export const bad10: MapOptions = { theme: 'dark', owner: 'Alice Example' };
// The window of a branch and its parts carry no field about a person either.
// @ts-expect-error -- field: person
export const bad11: BranchWindow = { title: 'T', sub: 's', cells: [], chart: { kind: 'note', text: 'x' }, closing: 'c', person: 'Alice Example' };
// @ts-expect-error -- field: assignee
export const bad12: WindowCell = { label: 'l', value: 'v', assignee: 'Alice Example' };
// @ts-expect-error -- field: owner
export const bad13: TreeNode = { id: 'a', tier: 't', label: 'A', window: { title: 'T', sub: 's', cells: [], chart: { kind: 'note', text: 'x' }, closing: 'c', owner: 'Alice Example' } };
// @ts-expect-error -- field: assignee
export const bad14: TreeNode = { id: 'a', tier: 't', label: 'A', list: { state: 'idle', text: 'x', assignee: 'Alice Example' } };
