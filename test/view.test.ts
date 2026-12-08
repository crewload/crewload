import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderMap, validateModel, type TreeModel, type TreeNode } from '#map';
import type { SessionState } from '../src/model.js';
import { STRINGS } from '../src/strings.js';
import { root } from './helpers.js';
import { renderCard } from '../src/panel.js';
import { NODE_STATE, buildModel } from '../src/view.js';
import type { Row, Snapshot } from '../src/watch.js';

// The tree the page gives to the map module (card N3, slice c, second part: C1-C5 of the test design). The tree is read as data:
// what the picture looks like is the business of the e2e specs of the page and of the module's own suite.
const ALL: SessionState[] = ['working', 'waiting', 'idle', 'done', 'failed', 'unknown'];
const row = (id: string, state: SessionState, project?: string): Row => ({ id, state, ...(project === undefined ? {} : { project }) });
const snap = (...sessions: Row[]): Snapshot => ({ sessions, waiting: sessions.filter((r) => r.state === 'waiting') });
const many = (n: number, state: SessionState, project: string): Row[] => Array.from({ length: n }, (_, i) => row(`${project}-${state}-${i}`, state, project));

const rootOf = (m: TreeModel): TreeNode => m.nodes.find((n) => n.parent === undefined)!;
const foldersOf = (m: TreeModel): TreeNode[] => m.nodes.filter((n) => n.tier === 'folder');
const leavesOf = (m: TreeModel, folder: TreeNode): TreeNode[] => m.nodes.filter((n) => n.parent === folder.id);
const folderNamed = (m: TreeModel, name: string): TreeNode => foldersOf(m).find((f) => f.label === name)!;
const depth = (m: TreeModel, node: TreeNode): number => (node.parent === undefined ? 1 : 1 + depth(m, m.nodes.find((n) => n.id === node.parent)!));

describe('C1 the tree is machine, folder, session and nothing deeper', () => {
  const model = buildModel(snap(row('a', 'working', 'billing-api'), row('b', 'waiting', 'billing-api'), row('c', 'done', 'web-app')));

  it('has three tiers of the kind radial, in order, and one root', () => {
    expect(model.tiers.map((t) => t.id)).toEqual(['machine', 'folder', 'session']);
    expect(model.tiers.map((t) => t.kind)).toEqual(['radial', 'radial', 'radial']);
    expect(model.nodes.filter((n) => n.parent === undefined)).toHaveLength(1);
  });

  it('puts every folder under the root and every session under its folder, and no node deeper than the third', () => {
    const root = rootOf(model);
    expect(foldersOf(model).map((f) => f.label)).toEqual(['billing-api', 'web-app']);
    for (const f of foldersOf(model)) expect(f.parent).toBe(root.id);
    expect(leavesOf(model, folderNamed(model, 'billing-api'))).toHaveLength(2);
    expect(leavesOf(model, folderNamed(model, 'web-app'))).toHaveLength(1);
    expect(Math.max(...model.nodes.map((n) => depth(model, n)))).toBe(3);
  });

  it('is a model the module accepts', () => {
    expect(validateModel(model)).toEqual([]);
  });

  it('is the root alone, with the words of an empty page, when there is no session', () => {
    const empty = buildModel(snap());
    expect(empty.nodes).toHaveLength(1);
    expect(rootOf(empty)).toMatchObject({ label: STRINGS.machine, sub: STRINGS.noSessions });
    expect(validateModel(empty)).toEqual([]);
  });
});

describe('C2 the ids are keys that hold between two polls', () => {
  const sessions = [row('s1', 'working', 'billing-api'), row('s2', 'waiting', 'billing-api'), row('s3', 'done', 'web-app')];
  const ids = (m: TreeModel): string[] => m.nodes.map((n) => n.id);

  it('are f- or s- and 16 hex digits, with a counter only on a repeat', () => {
    const model = buildModel(snap(...sessions));
    const leaves = model.nodes.filter((x) => x.tier === 'session');
    expect([foldersOf(model).length, leaves.length]).toEqual([2, 3]);
    for (const f of foldersOf(model)) expect(f.id).toMatch(/^f-[0-9a-f]{16}$/);
    for (const n of leaves) expect(n.id).toMatch(/^s-[0-9a-f]{16}$/);
  });

  it('are the same at a repeat of the same snapshot and at any order of its sessions', () => {
    const first = ids(buildModel(snap(...sessions)));
    expect(first).toHaveLength(6);
    expect(ids(buildModel(snap(...sessions)))).toEqual(first);
    expect([...ids(buildModel(snap(...[...sessions].reverse())))].sort()).toEqual([...first].sort());
  });

  it('tell two sessions of one id apart, the second with -2', () => {
    const model = buildModel(snap(row('twin', 'working', 'billing-api'), row('twin', 'working', 'billing-api')));
    const leaves = leavesOf(model, foldersOf(model)[0]!);
    expect(new Set(leaves.map((l) => l.id)).size).toBe(2);
    expect(leaves.map((l) => l.id).filter((id) => id.endsWith('-2'))).toHaveLength(1);
    expect(validateModel(model)).toEqual([]);
  });

  it('carry neither the name of a folder nor the id of a session', () => {
    const model = buildModel(snap(row('secret-session-id', 'working', 'billing-api')));
    expect(ids(model)).toHaveLength(3);
    for (const id of ids(model)) expect(id).not.toMatch(/billing|secret/);
  });
});

describe('C3 every state of a session is drawn', () => {
  it('has a state of the picture for each state of a session, and for no other', () => {
    expect(Object.keys(NODE_STATE).sort()).toEqual([...ALL].sort());
  });

  it.each(ALL)('draws a session that is %s, with its own word, and the module takes it', (state) => {
    const model = buildModel(snap(row('x', state, 'infra')));
    const leaf = leavesOf(model, foldersOf(model)[0]!)[0]!;
    expect(leaf.state).toBe(NODE_STATE[state]);
    expect(leaf.label).toBe(STRINGS.stateWord[state]);
    expect(leaf.tip, 'the tip of a leaf: the kind of agent, the word of its state, the name of its folder (F2-A, Q-5)').toEqual([STRINGS.provider, STRINGS.stateWord[state], 'infra']);
    expect(validateModel(model)).toEqual([]);
    const { html } = renderMap(model, { theme: 'dark' });
    expect(html.length).toBeGreaterThan(0);
    expect(html).not.toMatch(/undefined|NaN|\[object/);
  });
});

describe('C4 a folder of more than four shows only the sessions that need you', () => {
  it('folds six into the two that need you and the number 4', () => {
    const model = buildModel(snap(row('q', 'waiting', 'web-app'), row('f', 'failed', 'web-app'), ...many(4, 'working', 'web-app')));
    const folder = folderNamed(model, 'web-app');
    expect(leavesOf(model, folder).map((l) => l.state).sort()).toEqual(['failed', 'waiting']);
    expect(folder.more).toBe(4);
    expect(folder.sub).toBe(`6 ${STRINGS.sessions} · 1 ${STRINGS.waitingCount}`);
  });

  it('does not fold four', () => {
    const model = buildModel(snap(...many(4, 'working', 'web-app')));
    const folder = folderNamed(model, 'web-app');
    expect(leavesOf(model, folder)).toHaveLength(4);
    expect(folder.more).toBeUndefined();
  });

  it('folds five that all work into the number 5, with no leaf, and the module still draws it', () => {
    const model = buildModel(snap(...many(5, 'working', 'web-app')));
    const folder = folderNamed(model, 'web-app');
    expect(leavesOf(model, folder)).toHaveLength(0);
    expect(folder.more).toBe(5);
    expect(validateModel(model)).toEqual([]);
    expect(() => renderMap(model, { theme: 'light' })).not.toThrow();
  });
});

describe('C5 a session with no folder is on the map and in the count', () => {
  it('goes under the folder of the unknown name, and the root counts it', () => {
    const model = buildModel(snap(row('a', 'working'), row('b', 'working', 'billing-api')));
    const unknown = folderNamed(model, STRINGS.unknownFolder);
    expect(leavesOf(model, unknown)).toHaveLength(1);
    expect(leavesOf(model, unknown)[0]!.tip?.[2], 'the third line of its tip is the unknown name').toBe(STRINGS.unknownFolder);
    expect(rootOf(model).sub).toBe(`2 ${STRINGS.sessions} · 2 ${STRINGS.folders}`);
  });

  it('gives a branch the tip of two lines: its name and the sum of its sessions', () => {
    const model = buildModel(snap(row('a', 'working', 'billing-api'), row('b', 'waiting', 'billing-api')));
    expect(folderNamed(model, 'billing-api').tip).toEqual(['billing-api', `1 ${STRINGS.stateWord.working.toLowerCase()} · 1 ${STRINGS.stateWord.waiting.toLowerCase()}`]);
  });

  it('writes one as "1 session" and "1 folder"', () => {
    const model = buildModel(snap(row('a', 'working', 'billing-api')));
    expect(rootOf(model).sub).toBe(`1 ${STRINGS.session} · 1 ${STRINGS.folder}`);
    expect(folderNamed(model, 'billing-api').sub).toBe(`1 ${STRINGS.session}`);
  });
});

// Card N6a, slice 3: the label "spending, no edits" is a flag on a working row, not a state of a session (design §1 p.3), and the page draws it
// as the module's `burning` with the words of the accepted mock (`npm.mjs:12,18-19,43-44,68`, less what F2-A struck: decision Q-2 D4 of the
// director). The words stand here as literals, so a change of `strings.ts` is a red test in the sight of a reviewer.
const STUCK = 'Spending, no edits';
const stuck = (id: string, project: string): Row => ({ ...row(id, 'working', project), stuck: true, quiet: 14, age: 20, spent: { input: 1, output: 2, cacheRead: 3, cacheCreation: 4 } });

describe('N6a the label "spending, no edits" on the map', () => {
  it('draws a stuck session as `burning`, with its word, a tip without minutes and the aria of the mock less F2-A', () => {
    const model = buildModel(snap(stuck('a', 'web'), row('b', 'working', 'web')));
    const [first, second] = leavesOf(model, folderNamed(model, 'web'));
    expect([first!.state, first!.label]).toEqual(['burning', STUCK]);
    expect(first!.tip, 'the kind of agent, the word, the folder; no minutes (V16)').toEqual(['Claude Code', STUCK, 'web']);
    expect(first!.aria).toBe('Claude Code session in web: Spending, no edits. Opens session card.');
    expect(second!.aria, 'every leaf opens its card (D4)').toBe('Claude Code session in web: Working. Opens session card.');
    expect(validateModel(model)).toEqual([]);
    expect(renderMap(model, { theme: 'light' }).html).not.toMatch(/undefined|NaN|\[object/);
  });

  it('keeps a stuck session in a folded folder, as one that needs you, and counts it as active and going', () => {
    const model = buildModel(snap(stuck('s', 'web'), ...many(5, 'working', 'web')));
    const folder = folderNamed(model, 'web');
    expect(leavesOf(model, folder).map((l) => l.state)).toEqual(['burning']);
    expect(folder.more).toBe(5);
    const alone = folderNamed(buildModel(snap(stuck('s', 'api'))), 'api');
    expect([alone.active, alone.going, alone.list?.state], 'a folder of one stuck session: 1 active, going, the sign of working (V8, V9, V17)').toEqual([1, true, 'working']);
  });

  it('sums a folder in the order of the mock: working without the stuck, waiting, spending, failed, done, then idle and unknown', () => {
    const model = buildModel(snap(stuck('a', 'web'), row('b', 'working', 'web')));
    expect(folderNamed(model, 'web').hubAria).toBe('Folder web: 1 working · 1 spending, no edits. Arrow keys move between its sessions.');
    const all = buildModel(snap(row('u', 'unknown', 'x'), row('i', 'idle', 'x'), row('d', 'done', 'x'), row('f', 'failed', 'x'), stuck('s', 'x'), row('q', 'waiting', 'x'), row('w', 'working', 'x')));
    expect(folderNamed(all, 'x').tip?.[1]).toBe('1 working · 1 waiting for you · 1 spending, no edits · 1 exited with an error · 1 done · 1 idle · 1 unknown');
  });
});

describe('U14 the key of the card of the map holds through tokens and minutes, and changes with the label', () => {
  const plain = row('a', 'working', 'web');
  it('is the same for two snapshots that differ only in the tokens and the minutes of a session', () => {
    const one = renderCard(snap({ ...plain, age: 3, tokens: { input: 1, output: 1, cacheRead: 1, cacheCreation: 1 } }, stuck('b', 'web')));
    const two = renderCard(snap({ ...plain, age: 4, tokens: { input: 9, output: 9, cacheRead: 9, cacheCreation: 9 } }, { ...stuck('b', 'web'), quiet: 15, age: 21, spent: { input: 7, output: 7, cacheRead: 7, cacheCreation: 7 } }));
    expect(two.key).toBe(one.key);
  });
  it('is another when a session takes or loses the label', () => {
    expect(renderCard(snap(plain, stuck('b', 'web'))).key).not.toBe(renderCard(snap(plain, row('b', 'working', 'web'))).key);
  });
});

// C7: the sheets and the theme script the page is made of are the files of the kit, byte for byte (D4). The module is made from the
// files by `npm run build:kit` and ships as dist/kit/sheets.js; the test reads it the way the page does, through `#kit/sheets`.
// The specifier is a variable: a literal that does not resolve fails the load of the whole file and takes C1-C5 down with it.
const SHEETS = '#kit/sheets';
const sheetsModule = (): Promise<Record<string, unknown>> => import(/* @vite-ignore */ SHEETS);
const KIT_STRINGS = { FONTS_CSS: 'fonts/fonts.css', TOKENS_CSS: 'tokens/tokens.css', RESET_CSS: 'styles/reset.css', BASE_CSS: 'styles/base.css', THEME_JS: 'theme.js' };
describe('C7 the strings of the page are the files of the kit, byte for byte', () => {
  for (const [name, file] of Object.entries(KIT_STRINGS)) {
    it(`${name} is packages/kit/${file}`, async () => {
      expect((await sheetsModule())[name]).toBe(readFileSync(join(root, 'packages/kit', file), 'utf8'));
    });
  }
  it('has these five strings and no other export', async () => {
    expect(Object.keys(await sheetsModule()).sort()).toEqual(Object.keys(KIT_STRINGS).sort());
  });
});
