// Tests of card N6a, the rule of the label "spending, no edits": a working session that is at least 10 minutes old, made no file
// edit for 10 minutes and used tokens in the last 10 minutes. The edits and the tokens come from one reading of the transcripts of
// the session (its own file and the files of its subagents). Every fixture is a made-up line in a temporary directory.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Session, SessionState } from '../src/model.js';
import { startWatching, type Snapshot } from '../src/watch.js';
import { tempDir } from './helpers.js';

// U10 counts the files opened in one poll: a wrapper of createReadStream that only counts, the reading itself is the real one.
const opened = vi.hoisted(() => ({ count: 0 }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  const createReadStream = ((...args: Parameters<typeof fs.createReadStream>) => {
    opened.count += 1;
    return fs.createReadStream(...args);
  }) as typeof fs.createReadStream;
  return { ...fs, createReadStream };
});

type Mod = typeof import('../src/stuck.js');
let mod: Partial<Mod> = {};
beforeAll(async () => {
  mod = await import('../src/stuck.js').catch(() => ({}));
});
const api = (): Mod => mod as Mod;

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const MIN = 60_000;
const SENTINEL = 'S3NT1NEL-transcript-text';
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
const iso = (ms: number): string => new Date(ms).toISOString();

interface Spec {
  at?: number | null; // milliseconds before NOW; null: no timestamp
  id?: string | null; // null: no message.id
  req?: string | null;
  usage?: Record<string, number> | null; // null: no message.usage
  blocks?: unknown[];
  type?: string;
}
let n = 0;
function line(spec: Spec): string {
  n += 1;
  const message: Record<string, unknown> = { role: 'assistant', content: spec.blocks ?? [{ type: 'text', text: SENTINEL }] };
  if (spec.usage !== null) message.usage = spec.usage ?? { input_tokens: 1, output_tokens: 2 };
  if (spec.id !== null) message.id = spec.id ?? `m-${n}`;
  const out: Record<string, unknown> = { type: spec.type ?? 'assistant', cwd: `/w/${SENTINEL}`, message };
  if (spec.req !== null) out.requestId = spec.req ?? `r-${n}`;
  if (spec.at !== null) out.timestamp = iso(NOW - (spec.at ?? MIN));
  return JSON.stringify(out);
}
const tool = (name: string, input: unknown = { file_path: `/w/${SENTINEL}` }) => ({ type: 'tool_use', id: `t-${name}`, name, input });
const edit = (at: number, name = 'Edit'): string => line({ at, blocks: [tool(name)] });
const tokens = (at: number): string => line({ at });

let made: string[] = [];
afterEach(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  made = [];
  vi.restoreAllMocks();
});
function root(files: Record<string, string[]>, eol = '\n'): string {
  const dir = tempDir();
  made.push(dir);
  for (const [path, lines] of Object.entries(files)) {
    const file = join(dir, ...path.split('/'));
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, lines.map((l) => `${l}${eol}`).join(''));
  }
  return dir;
}

const S = 'sess-n6-1';
// null: no start
const working = (startedAgo: number | null = 30 * MIN) => ({ state: 'working' as const, ...(startedAgo === null ? {} : { startedAt: NOW - startedAgo }) });
// The label of session S whose own transcript holds these lines.
async function labelFor(lines: string[], session: { state: SessionState; startedAt?: number } = working(), files: Record<string, string[]> = {}) {
  const projects = root({ [`P/${S}.jsonl`]: lines, ...files });
  const journal = await api().readJournal(projects, S);
  return api().labelOf(session, journal, NOW);
}

describe('the label "spending, no edits" (card N6a)', () => {
  it('T0 the module exports EDIT_TOOLS, QUIET_MS, readJournal, labelOf, tokensOf', () => {
    expect([typeof mod.readJournal, typeof mod.labelOf, typeof mod.tokensOf, mod.QUIET_MS, mod.EDIT_TOOLS instanceof Set]).toEqual(['function', 'function', 'function', 600_000, true]);
  });

  it('U1 the edit and the age hold at 10:00.000 exactly, not at 9:59.999', async () => {
    expect(await labelFor([edit(10 * MIN - 1), tokens(MIN)])).toBeUndefined();
    expect(await labelFor([edit(10 * MIN), tokens(MIN)])).toMatchObject({ quiet: 10 });
    expect(await labelFor([edit(10 * MIN + 1), tokens(MIN)])).toMatchObject({ quiet: 10 });
    expect(await labelFor([tokens(MIN)], working(10 * MIN - 1))).toBeUndefined();
    expect(await labelFor([tokens(MIN)], working(10 * MIN))).toMatchObject({ quiet: 10 });
  });

  it('U2 the tokens grow in (now - 10 min, now]: an answer at 10:00.000 is out, at 9:59.999 in', async () => {
    expect(await labelFor([tokens(10 * MIN)])).toBeUndefined();
    expect(await labelFor([tokens(10 * MIN - 1)])).toBeDefined();
  });

  it('U3 N is whole minutes since the last edit, rounded down; without edits since the start', async () => {
    expect((await labelFor([edit(15 * MIN - 1), tokens(MIN)]))?.quiet).toBe(14);
    expect((await labelFor([edit(15 * MIN), tokens(MIN)]))?.quiet).toBe(15);
    expect((await labelFor([tokens(MIN)], working(25 * MIN + 30_000)))?.quiet).toBe(25);
  });

  it('U4 the banner counts the answers in (anchor, now]: the answer of the edit itself is out', async () => {
    const label = await labelFor([
      line({ at: 14.5 * MIN, blocks: [tool('Edit')], usage: { input_tokens: 1000, output_tokens: 1000 } }),
      line({ at: 14.25 * MIN, usage: { input_tokens: 10, output_tokens: 20 } }),
      line({ at: 13 * MIN + 59_000, usage: { input_tokens: 100, output_tokens: 200, cache_read_input_tokens: 300 } }),
      line({ at: MIN, usage: { input_tokens: 1, output_tokens: 2 } }),
    ]);
    expect(label).toEqual({ quiet: 14, spent: { input: 111, output: 222, cacheRead: 300, cacheCreation: 0 } });
  });

  it('U5 only a working session gets the label', async () => {
    for (const state of ['waiting', 'idle', 'done', 'failed', 'unknown'] as const) {
      expect(await labelFor([tokens(MIN)], { state, startedAt: NOW - 30 * MIN }), state).toBeUndefined();
    }
    expect(await labelFor([tokens(MIN)])).toBeDefined();
  });

  it('U6 the edges of the anchor (decision Q-2, D3)', async () => {
    // (a) no start, an edit 12 min ago
    expect((await labelFor([edit(12 * MIN), tokens(MIN)], working(null)))?.quiet).toBe(12);
    // (b) no start and no edit
    expect(await labelFor([tokens(MIN)], working(null))).toBeUndefined();
    // (c) an edit in the future counts as now
    expect(await labelFor([edit(-2 * MIN), tokens(MIN)])).toBeUndefined();
    // (d) a start in the future
    expect(await labelFor([tokens(MIN)], working(-MIN))).toBeUndefined();
    // (e) an edit before the start (--resume): the anchor is the start, the banner counts from it
    const resumed = await labelFor([edit(60 * MIN), line({ at: 25 * MIN, usage: { input_tokens: 7, output_tokens: 0 } }), line({ at: MIN, usage: { input_tokens: 3, output_tokens: 0 } })], working(20 * MIN));
    expect(resumed).toEqual({ quiet: 20, spent: { input: 3, output: 0, cacheRead: 0, cacheCreation: 0 } });
    // (f) the answer of the only edit has no readable time: the edit is not counted
    expect((await labelFor([line({ at: null, blocks: [tool('Edit')] }), tokens(MIN)]))?.quiet).toBe(30);
    // (g) only cache read grows in the window
    expect(await labelFor([line({ at: MIN, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 5 } })])).toBeDefined();
  });

  it('U7 the set of edit tools is Edit, Write and NotebookEdit (the tools reference of Claude Code, decision Q-1 p.7)', () => {
    expect([...api().EDIT_TOOLS].sort()).toEqual(['Edit', 'NotebookEdit', 'Write']);
  });

  it('U8 an edit is a top-level tool_use block of an assistant line with exactly that name', async () => {
    for (const name of api().EDIT_TOOLS) expect(await labelFor([edit(5 * MIN, name), tokens(MIN)]), name).toBeUndefined();
    const notEdits = [
      edit(5 * MIN, 'MultiEdit'),
      edit(5 * MIN, 'Bash'),
      edit(5 * MIN, 'edit'),
      edit(5 * MIN, 'Edit '),
      edit(5 * MIN, 'mcp__x__Edit'),
      line({ at: 5 * MIN, blocks: [tool('Bash', { name: 'Edit' })] }),
      line({ at: 5 * MIN, blocks: [{ type: 'text', text: '"name":"Edit"' }] }),
      line({ at: 5 * MIN, blocks: [{ type: 'tool_result', name: 'Edit', content: SENTINEL }] }),
      line({ at: 5 * MIN, blocks: [tool('Edit')], type: 'user' }),
    ];
    for (const not of notEdits) expect((await labelFor([not, tokens(MIN)]))?.quiet, not).toBe(30);
    // an edit of a subagent counts; an edit of another session of the same folder does not
    expect(await labelFor([tokens(MIN)], working(), { [`P/${S}/subagents/a.jsonl`]: [edit(5 * MIN)] })).toBeUndefined();
    expect((await labelFor([tokens(MIN)], working(), { 'P/sess-other.jsonl': [edit(5 * MIN)] }))?.quiet).toBe(30);
    // lines out of order: the latest edit wins
    expect((await labelFor([edit(12 * MIN), edit(20 * MIN), tokens(MIN)]))?.quiet).toBe(12);
    // an edit without message.usage, and an edit in the second line of one answer, are edits
    expect(await labelFor([line({ at: 5 * MIN, usage: null, blocks: [tool('Write')] }), tokens(MIN)])).toBeUndefined();
    const two = [line({ at: 5 * MIN, id: 'm-x', req: 'r-x' }), line({ at: 5 * MIN - 500, id: 'm-x', req: 'r-x', blocks: [tool('Edit')] }), tokens(MIN)];
    expect(await labelFor(two)).toBeUndefined();
    // an edit followed by a failed tool_result is still an edit (D3)
    const failed = line({ at: 5 * MIN - 100, type: 'user', usage: null, blocks: [{ type: 'tool_result', tool_use_id: 't-Edit', is_error: true, content: SENTINEL }] });
    expect(await labelFor([edit(5 * MIN), failed, tokens(MIN)])).toBeUndefined();
    // CRLF lines
    const projects = root({ [`P/${S}.jsonl`]: [edit(12 * MIN), tokens(MIN)] }, '\r\n');
    expect(api().labelOf(working(), await api().readJournal(projects, S), NOW)?.quiet).toBe(12);
  });

  it('U9 no text of the transcripts in the result, nothing printed', async () => {
    const projects = root({
      [`P/${S}.jsonl`]: [
        line({ at: 20 * MIN, blocks: [{ type: 'thinking', thinking: SENTINEL }, tool('Bash', { command: SENTINEL })] }),
        line({ at: MIN, blocks: [{ type: 'text', text: SENTINEL }] }),
        `{"${SENTINEL}-broken`,
      ],
    });
    const spies = [...(['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name)), vi.spyOn(process.stdout, 'write'), vi.spyOn(process.stderr, 'write')];
    const journal = await api().readJournal(projects, S);
    const label = api().labelOf(working(), journal, NOW);
    const total = api().tokensOf(journal!);
    const calls = spies.map((spy) => spy.mock.calls.length);
    vi.restoreAllMocks();
    expect(calls).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(label).toBeDefined();
    expect(JSON.stringify([journal, label, total])).not.toContain(SENTINEL);
  });

  it('U11 no file is "no journal", a file without answers is zero tokens', async () => {
    const projects = root({ [`P/${S}.jsonl`]: [tokens(MIN)], 'P/sess-empty.jsonl': [line({ at: MIN, usage: null })] });
    expect(await api().readJournal(projects, `${S}#2`)).toBeUndefined();
    expect(await api().readJournal(projects, 'sess-none')).toBeUndefined();
    const empty = await api().readJournal(projects, 'sess-empty');
    expect(empty).toBeDefined();
    expect(api().tokensOf(empty!)).toStrictEqual(ZERO);
    expect(api().labelOf(working(), undefined, NOW)).toBeUndefined();
  });

  it('U10 one poll reads every file of every session once: 3 sessions with 5 files are 5 openings', async () => {
    const projects = root({
      [`P/${S}.jsonl`]: [tokens(MIN)],
      [`P/${S}/subagents/a.jsonl`]: [tokens(MIN)],
      [`P/${S}/subagents/b.jsonl`]: [tokens(MIN)],
      'P/sess-two.jsonl': [tokens(MIN)],
      'Q/sess-three.jsonl': [tokens(MIN)],
    });
    const sessions: Session[] = [S, 'sess-two', 'sess-three', 'sess-none'].map((id) => ({ provider: 'claude-code', id, state: 'working', project: id }));
    opened.count = 0;
    let stop = () => {};
    const snapshot = await new Promise<Snapshot>((resolve) => {
      const watch = startWatching({ read: async () => ({ ok: true, sessions }), journals: (ids) => api().journalsOf(projects, ids), publish: resolve, intervalMs: 3_600_000 });
      stop = watch.stop;
    });
    stop();
    expect(opened.count).toBe(5);
    const tokensOf = Object.fromEntries(snapshot.sessions.map((r) => [r.project, r.tokens]));
    expect(tokensOf).toStrictEqual({ [S]: { input: 3, output: 6, cacheRead: 0, cacheCreation: 0 }, 'sess-two': { input: 1, output: 2, cacheRead: 0, cacheCreation: 0 }, 'sess-three': { input: 1, output: 2, cacheRead: 0, cacheCreation: 0 }, 'sess-none': undefined });
  });
});
