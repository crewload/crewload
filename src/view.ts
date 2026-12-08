import { createHash } from 'node:crypto';
import type { MapLegend, NodeState, TierDef, TreeModel, TreeNode } from '#map';
import type { SessionState } from './model.js';
import { STRINGS } from './strings.js';
import type { Row, Snapshot } from './watch.js';

// The tree the page gives to the map module (card N3, slice c). The module draws any tree and has no word of its own: this file names the three
// tiers, decides what is a leaf and what is folded into a number, and writes every word from `strings.ts`. The ids are keys that hold between
// two polls (the page puts the focus back on the node it had), and they carry no name: the name of a folder and the id of a session only go in `label`.

// `Record` over the whole union: a new state of a session is a compile error here, not a node the module cannot draw.
export const NODE_STATE: Record<SessionState, NodeState> = { working: 'working', waiting: 'waiting', idle: 'idle', done: 'done', failed: 'failed', unknown: 'idle' };

// The label "spending, no edits" (card N6a) is a flag on a working row, not a state of a session (the CLI does not change): the page draws it as
// one more kind, the module's `burning`, with its own word (decision Q-2 D4 of the director). A stuck row stays `working` for `active` and `going`.
export type Kind = SessionState | 'stuck';
export const kindOf = (row: Row): Kind => (row.stuck ? 'stuck' : row.state);
export const KIND_STATE: Record<Kind, NodeState> = { ...NODE_STATE, stuck: 'burning' };
export const wordOf = (kind: Kind): string => (kind === 'stuck' ? STRINGS.stuckWord : STRINGS.stateWord[kind]);

export const TIERS: readonly TierDef[] = [
  { id: 'machine', label: STRINGS.machine, kind: 'radial' },
  { id: 'folder', label: STRINGS.tierFolder, kind: 'radial' },
  { id: 'session', label: STRINGS.tierSession, kind: 'radial' },
];

// A folder of more than this many sessions shows only the ones that need a person; the rest is the number in the grey circle.
const FOLD_OVER = 4;
const NEEDS_YOU: ReadonlySet<Kind> = new Set(['waiting', 'stuck', 'failed']);
const ORDER: readonly Kind[] = ['working', 'waiting', 'stuck', 'failed', 'done', 'idle', 'unknown'];

const hex = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16);
const noun = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
const byId = (a: Row, b: Row): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// "7 working · 1 waiting for you": what a folder holds, in the words of its states.
function summary(rows: readonly Row[]): string {
  return ORDER.map((kind) => [rows.filter((r) => kindOf(r) === kind).length, wordOf(kind).toLowerCase()] as const)
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}`)
    .join(' · ');
}

// One key per name, a counter on a repeat (`-2`, `-3`): the same snapshot in any order gives the same set of ids.
function keyer(prefix: string): (text: string) => string {
  const seen = new Map<string, number>();
  return (text) => {
    const base = `${prefix}-${hex(text)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}

function leaf(row: Row, name: string, parent: string, id: string): TreeNode {
  const kind = kindOf(row);
  const word = wordOf(kind);
  return {
    id,
    tier: 'session',
    parent,
    label: word,
    state: KIND_STATE[kind],
    shape: 'c',
    card: true,
    tip: [STRINGS.provider, word, name],
    aria: `${STRINGS.provider} ${STRINGS.session} in ${name}: ${word}. ${STRINGS.opensCard}`,
  };
}

// The legend under the map (the mock's `legendNpm()`, F2-A): the states a session can be drawn in, in the order of the mock with "idle" last
// ("spending, no edits" always, as in the mock, card N6a), the one kind of agent this version reads, and the sentence of the fold only when a
// folder of this snapshot is folded.
const LEGEND_KINDS: readonly Kind[] = ['working', 'waiting', 'stuck', 'failed', 'done', 'idle'];

export function buildLegend(snapshot: Snapshot): MapLegend {
  const sizes = new Map<string, number>();
  for (const row of snapshot.sessions) {
    const name = row.project ?? STRINGS.unknownFolder;
    sizes.set(name, (sizes.get(name) ?? 0) + 1);
  }
  const folded = [...sizes.values()].some((n) => n > FOLD_OVER);
  return {
    aria: STRINGS.legendAria,
    marks: [...LEGEND_KINDS.map((kind) => ({ state: KIND_STATE[kind], label: wordOf(kind).toLowerCase() })), { state: NODE_STATE.working, label: STRINGS.provider }],
    threads: STRINGS.legendThreads,
    beads: STRINGS.legendBeads,
    ...(folded ? { note: STRINGS.foldNote(FOLD_OVER) } : {}),
  };
}

// The folders of the map in their order, each with its rows and the rows it draws as leaves (a folded folder draws only those that need you).
function folders(snapshot: Snapshot): { name: string; inside: Row[]; shown: Row[] }[] {
  const groups = new Map<string, Row[]>();
  for (const row of [...snapshot.sessions].sort(byId)) {
    const name = row.project ?? STRINGS.unknownFolder;
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  return [...groups.keys()].sort(byName).map((name) => {
    const inside = groups.get(name)!;
    return { name, inside, shown: inside.length > FOLD_OVER ? inside.filter((r) => NEEDS_YOU.has(kindOf(r))) : inside };
  });
}

// The key of the leaf of each row the map draws (`data-card` of the leaf, card N6a): the drawers of the page and the buttons of the panel take
// the same key, never the id of the session (P3).
export function leafKeys(snapshot: Snapshot): Map<Row, string> {
  const leafKey = keyer('s');
  return new Map(folders(snapshot).flatMap(({ shown }) => shown.map((row): [Row, string] => [row, leafKey(row.id)])));
}

export function buildModel(snapshot: Snapshot): TreeModel {
  const all = snapshot.sessions.length;
  const groups = folders(snapshot);
  const sub = all === 0 ? STRINGS.noSessions : `${noun(all, STRINGS.session, STRINGS.sessions)} · ${noun(groups.length, STRINGS.folder, STRINGS.folders)}`;
  const nodes: TreeNode[] = [{ id: 'root', tier: 'machine', label: STRINGS.machine, sub, aria: `Map of ${noun(all, `agent ${STRINGS.session}`, `agent ${STRINGS.sessions}`)}` }];
  const folderKey = keyer('f');
  const keys = leafKeys(snapshot);
  for (const { name, inside, shown } of groups) {
    const folderId = folderKey(name);
    const waiting = inside.filter((r) => r.state === 'waiting').length;
    const active = inside.filter((r) => r.state === 'working' || r.state === 'waiting').length;
    const fold = inside.length > FOLD_OVER;
    const count = noun(inside.length, STRINGS.session, STRINGS.sessions);
    const sum = summary(inside);
    const listState: NodeState = waiting > 0 ? 'waiting' : inside.some((r) => r.state === 'failed') ? 'failed' : inside.some((r) => r.state === 'working') ? 'working' : 'done';
    nodes.push({
      id: folderId,
      tier: 'folder',
      parent: 'root',
      label: name,
      sub: `${count}${waiting > 0 ? ` · ${waiting} ${STRINGS.waitingCount}` : ''}`,
      active,
      going: inside.some((r) => r.state === 'working'),
      ...(fold ? { more: inside.length - shown.length } : {}),
      aria: `${name}: ${count}`,
      tip: [name, sum],
      groupAria: `${STRINGS.folder[0]!.toUpperCase()}${STRINGS.folder.slice(1)} ${name}`,
      hubAria: `${STRINGS.folder[0]!.toUpperCase()}${STRINGS.folder.slice(1)} ${name}: ${sum}. Arrow keys move between its sessions.`,
      list: { state: listState, text: `${count} · ${active} ${STRINGS.active}${waiting > 0 ? ` · ${waiting} ${STRINGS.waitingCount}` : ''}` },
    });
    for (const row of shown) nodes.push(leaf(row, name, folderId, keys.get(row)!));
  }
  return { tiers: TIERS, nodes };
}
