// Tests of card N5a: the tokens of one Claude Code session, from its start and inside a window of time, read from the
// transcript of the session and the transcripts of its subagents. Every fixture is a made-up line written into a
// temporary directory; the real ~/.claude is never read. Pair k carries its own digit: input 10^k, output 2*10^k,
// cache read 3*10^k, cache creation 4*10^k, so a sum shows which pairs it holds.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { root, tempDir } from '../helpers.js';

type Mod = typeof import('../../src/cost/transcripts.js');
let mod: Partial<Mod> = {};
beforeAll(async () => {
  mod = await import('../../src/cost/transcripts.js').catch(() => ({}));
});
const api = (): Mod => mod as Mod;

const NOW = Date.UTC(2026, 0, 15, 12, 0, 0);
const MIN = 60_000;
const SENTINEL = 'S3NT1NEL-transcript-text';
const ZERO = { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 };
const at = (minutesBefore: number): string => new Date(NOW - minutesBefore * MIN).toISOString();
const u = (input: unknown, output: unknown, cacheRead?: unknown, cacheCreation?: unknown): Record<string, unknown> => {
  const usage: Record<string, unknown> = { input_tokens: input, output_tokens: output };
  if (cacheRead !== undefined) usage.cache_read_input_tokens = cacheRead;
  if (cacheCreation !== undefined) usage.cache_creation_input_tokens = cacheCreation;
  return usage;
};
const usageOf = (k: number) => u(10 ** k, 2 * 10 ** k, 3 * 10 ** k, 4 * 10 ** k);
// The expected sum of pairs; a pair listed twice counts twice.
function sumOf(...ks: number[]): typeof ZERO {
  const t = { ...ZERO };
  for (const k of ks) {
    t.input += 10 ** k;
    t.output += 2 * 10 ** k;
    t.cacheRead += 3 * 10 ** k;
    t.cacheCreation += 4 * 10 ** k;
  }
  return t;
}

interface LineSpec {
  id?: string | null; // null: no message.id
  req?: string | null; // null: no requestId
  ts?: unknown; // undefined: no timestamp
  usage?: unknown;
  text?: string;
  parent?: string; // a line of a subagent: isSidechain and the sessionId of the parent
}
function line(spec: LineSpec): string {
  const message: Record<string, unknown> = {
    model: `${SENTINEL}-model`,
    role: 'assistant',
    content: [{ type: 'text', text: spec.text ?? SENTINEL }],
    usage: spec.usage,
  };
  if (spec.id !== null) message.id = spec.id ?? 'm-a';
  const out: Record<string, unknown> = { type: 'assistant', cwd: `/work/${SENTINEL}`, uuid: `${SENTINEL}-uuid`, message };
  if (spec.req !== null) out.requestId = spec.req ?? 'r-a';
  if (spec.ts !== undefined) out.timestamp = spec.ts;
  if (spec.parent !== undefined) {
    out.isSidechain = true;
    out.sessionId = spec.parent;
  }
  return JSON.stringify(out);
}
// Pair k as one line, one minute before NOW unless told otherwise.
const pair = (k: number, extra: Partial<LineSpec> = {}): string => line({ id: `m-${k}`, req: `r-${k}`, ts: at(1), usage: usageOf(k), ...extra });

let made: string[] = [];
afterEach(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
  made = [];
  vi.restoreAllMocks();
});
function fresh(): string {
  const dir = tempDir();
  made.push(dir);
  return dir;
}
function put(base: string, path: string, text: string): void {
  const file = join(base, ...path.split('/'));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}
const lines = (...items: string[]): string => items.map((l) => `${l}\n`).join('');
const rel = (base: string, files: string[]): string[] => files.map((f) => relative(base, f).split(sep).join('/')).sort();

const S = 'sess-fake-1';
const T = 'sess-fake-2';

describe('the tokens of a session from its transcripts (card N5a)', () => {
  it('T0 the module exports sessionFiles, sessionTokens and sessionTokensInWindow', () => {
    expect([typeof mod.sessionFiles, typeof mod.sessionTokens, typeof mod.sessionTokensInWindow]).toEqual(['function', 'function', 'function']);
  });

  it('T1 counts only the four flat counters, not the nested parts of them (point 3)', async () => {
    const projects = fresh();
    const usage = {
      ...u(3, 50, 7000, 200),
      cache_creation: { ephemeral_1h_input_tokens: 131, ephemeral_5m_input_tokens: 67 },
      output_tokens_details: { thinking_tokens: 17 },
      server_tool_use: { web_fetch_requests: 2, web_search_requests: 1 },
      iterations: [{ input_tokens: 11, output_tokens: 13 }],
    };
    put(projects, `P/${S}.jsonl`, lines(line({ id: 'm-1', req: 'r-1', ts: at(1), usage })));
    expect(await api().sessionTokens(projects, S)).toStrictEqual({ input: 3, output: 50, cacheRead: 7000, cacheCreation: 200 });
  });

  it('T2 counts one answer written as three lines once (point 1)', async () => {
    const projects = fresh();
    put(projects, `P/${S}.jsonl`, lines(pair(0, { ts: at(5) }), pair(0, { ts: at(4) }), pair(0, { ts: at(3) }), pair(1)));
    expect(await api().sessionTokens(projects, S)).toStrictEqual(sumOf(0, 1));
  });

  it('T3 adds the subagents of the session, counts a copied answer once, leaves another session out (point 4)', async () => {
    const projects = fresh();
    put(projects, `P/${S}.jsonl`, lines(pair(0), pair(1)));
    put(projects, `P/${S}/subagents/a.jsonl`, lines(pair(1, { parent: S }), pair(2, { parent: S })));
    put(projects, `P/${T}.jsonl`, lines(pair(4)));
    put(projects, `P/${T}/subagents/x.jsonl`, lines(pair(3, { parent: T })));
    const { sessionFiles, sessionTokens, sessionTokensInWindow } = api();
    expect(await sessionTokens(projects, S)).toStrictEqual(sumOf(0, 1, 2));
    expect(await sessionTokensInWindow(projects, S, NOW, 60 * MIN)).toStrictEqual(sumOf(0, 1, 2));
    expect(rel(projects, await sessionFiles(projects, S))).toEqual([`P/${S}.jsonl`, `P/${S}/subagents/a.jsonl`]);
  });

  it('T4 counts the subagents of a session whose own transcript is missing', async () => {
    const projects = fresh();
    put(projects, `P/${S}/subagents/a.jsonl`, lines(pair(0, { parent: S })));
    const { sessionFiles, sessionTokens } = api();
    expect(await sessionTokens(projects, S)).toStrictEqual(sumOf(0));
    expect(rel(projects, await sessionFiles(projects, S))).toEqual([`P/${S}/subagents/a.jsonl`]);
  });

  it('T5 joins the trees of one session id found in two project folders under one set of keys', async () => {
    const projects = fresh();
    put(projects, `P1/${S}.jsonl`, lines(pair(0), pair(1)));
    put(projects, `P2/${S}.jsonl`, lines(pair(1), pair(2)));
    put(projects, `P2/${S}/subagents/x.jsonl`, lines(pair(3, { parent: S })));
    expect(await api().sessionTokens(projects, S)).toStrictEqual(sumOf(0, 1, 2, 3));
  });

  it('T6 reads only <id>.jsonl and the .jsonl files right under subagents/', async () => {
    const projects = fresh();
    put(projects, `P/${S}.jsonl`, lines(pair(0)));
    put(projects, `P/${S}/tool-results/x.jsonl`, lines(pair(1)));
    put(projects, `P/${S}/subagents/nested/y.jsonl`, lines(pair(2, { parent: S })));
    put(projects, `P/${S}/subagents/notes.json`, lines(pair(3, { parent: S })));
    put(projects, `P/${S}/subagents/z.jsonl.bak`, lines(pair(4, { parent: S })));
    put(projects, `P/${S}/subagents/d.jsonl/inner.jsonl`, lines(pair(5, { parent: S })));
    const { sessionFiles, sessionTokens } = api();
    expect(await sessionTokens(projects, S)).toStrictEqual(sumOf(0));
    expect(rel(projects, await sessionFiles(projects, S))).toEqual([`P/${S}.jsonl`]);
  });

  it('T7 a missing root, a root that is a file and a missing session give zero; odd entries are skipped without an error', async () => {
    const { sessionFiles, sessionTokens, sessionTokensInWindow } = api();
    const base = fresh();
    const asFile = join(base, 'file-root');
    writeFileSync(asFile, 'x');
    const other = join(base, 'other');
    put(other, 'P/someone-else.jsonl', lines(pair(0)));
    for (const projects of [join(base, 'missing'), asFile, other]) {
      expect(await sessionTokens(projects, S)).toStrictEqual(ZERO);
      expect(await sessionTokensInWindow(projects, S, NOW, 10 * MIN)).toStrictEqual(ZERO);
      expect(await sessionFiles(projects, S)).toEqual([]);
    }
    const dirTop = join(base, 'dir-top');
    mkdirSync(join(dirTop, 'P', `${S}.jsonl`), { recursive: true });
    put(dirTop, `P/${S}/subagents/a.jsonl`, lines(pair(0, { parent: S })));
    expect(await sessionTokens(dirTop, S)).toStrictEqual(sumOf(0));
    expect(rel(dirTop, await sessionFiles(dirTop, S))).toEqual([`P/${S}/subagents/a.jsonl`]);
    const fileSub = join(base, 'file-sub');
    put(fileSub, `P/${S}.jsonl`, lines(pair(1)));
    put(fileSub, `P/${S}/subagents`, 'not a folder');
    put(fileSub, 'README', 'a file in the root');
    expect(await sessionTokens(fileSub, S)).toStrictEqual(sumOf(1));
    expect(rel(fileSub, await sessionFiles(fileSub, S))).toEqual([`P/${S}.jsonl`]);
  });

  it('T8 an id that is not a plain session id reads nothing, inside or outside the root', async () => {
    const base = fresh();
    const projects = join(base, 'root');
    const outside = join(base, 'outside');
    put(outside, 'evil.jsonl', lines(pair(0)));
    put(outside, 'evil/subagents/s.jsonl', lines(pair(1)));
    put(projects, 'evil.jsonl', lines(pair(2)));
    put(projects, 'P/abc#2.jsonl', lines(pair(3)));
    put(projects, 'P/keep.jsonl', lines(pair(4)));
    const { sessionFiles, sessionTokens, sessionTokensInWindow } = api();
    for (const id of ['../evil', '../../outside/evil', join(outside, 'evil'), 'a\\b', '.', '..', '', 'a\0b', 'abc#2', 'sess fake']) {
      expect(await sessionTokens(projects, id), id).toStrictEqual(ZERO);
      expect(await sessionTokensInWindow(projects, id, NOW, 60 * MIN), id).toStrictEqual(ZERO);
      expect(await sessionFiles(projects, id), id).toEqual([]);
    }
  });

  it('T9 lines without an object message.usage are not counted', async () => {
    const projects = fresh();
    put(
      projects,
      `P/${S}.jsonl`,
      lines(
        JSON.stringify({ type: 'user', message: { role: 'user', content: SENTINEL } }),
        JSON.stringify({ type: 'attachment', attachment: { content: SENTINEL } }),
        JSON.stringify({ type: 'api-request', requestId: 'r-x', usage: usageOf(1) }),
        JSON.stringify({ type: 'user', message: { role: 'user', content: 'x' }, toolUseResult: { usage: usageOf(2), totalTokens: 999 } }),
        'null',
        '[]',
        '42',
        '"s"',
        '{"message":null}',
        line({ id: 'm-5', req: 'r-5', ts: at(1), usage: null }),
        line({ id: 'm-6', req: 'r-6', ts: at(1), usage: 'n/a' }),
        line({ id: 'm-7', req: 'r-7', ts: at(1), usage: [1] }),
        pair(0),
      ),
    );
    expect(await api().sessionTokens(projects, S)).toStrictEqual(sumOf(0));
  });

  it('T10 a broken line, an empty line, CRLF and a cut last line are skipped; a whole last line without a newline counts', async () => {
    const projects = fresh();
    const cut = pair(2);
    put(projects, `P/${S}.jsonl`, `${pair(0)}\n{"broken\n\n${pair(1)}\r\n${cut.slice(0, cut.indexOf('"output_tokens"'))}`);
    put(projects, 'P/s-empty.jsonl', '');
    put(projects, 'P/s-newline.jsonl', '\n');
    put(projects, 'P/s-tail.jsonl', `${pair(1)}\n${pair(3)}`);
    put(projects, 'P/s-long.jsonl', lines(pair(4, { text: 'x'.repeat(70 * 1024) })));
    const { sessionTokens } = api();
    expect(await sessionTokens(projects, S)).toStrictEqual(sumOf(0, 1));
    expect(await sessionTokens(projects, 's-empty')).toStrictEqual(ZERO);
    expect(await sessionTokens(projects, 's-newline')).toStrictEqual(ZERO);
    expect(await sessionTokens(projects, 's-tail')).toStrictEqual(sumOf(1, 3));
    expect(await sessionTokens(projects, 's-long')).toStrictEqual(sumOf(4));
  });

  it('T11 a counter that is not a safe whole number at least 0 drops its whole line; a missing or null counter is 0', async () => {
    const projects = fresh();
    const thousand = line({ id: 'm-e', req: 'r-e', ts: at(1), usage: u('E3', 0) }).replace('"E3"', '1e3');
    put(
      projects,
      `P/${S}.jsonl`,
      lines(
        line({ id: 'm-n1', req: 'r-n1', ts: at(1), usage: u('10', 7) }),
        line({ id: 'm-n2', req: 'r-n2', ts: at(1), usage: u(-1, 7) }),
        line({ id: 'm-n3', req: 'r-n3', ts: at(1), usage: u(1.5, 7) }),
        line({ id: 'm-n4', req: 'r-n4', ts: at(1), usage: u(9007199254740992, 7) }),
        line({ id: 'm-n5', req: 'r-n5', ts: at(1), usage: u(true, 7) }),
        thousand,
        line({ id: 'm-n7', req: 'r-n7', ts: at(1), usage: u(null, 5) }),
        line({ id: 'm-n8', req: 'r-n8', ts: at(1), usage: u(7, 9) }),
      ),
    );
    // A dropped line gives no time either: its earlier time would take the answer out of the window.
    put(projects, `P/${T}.jsonl`, lines(line({ id: 'm-x', req: 'r-x', ts: at(15), usage: u('10', 1) }), line({ id: 'm-x', req: 'r-x', ts: at(5), usage: usageOf(0) })));
    const { sessionTokens, sessionTokensInWindow } = api();
    expect(await sessionTokens(projects, S)).toStrictEqual({ input: 1007, output: 14, cacheRead: 0, cacheCreation: 0 });
    expect(await sessionTokens(projects, T)).toStrictEqual(sumOf(0));
    expect(await sessionTokensInWindow(projects, T, NOW, 10 * MIN)).toStrictEqual(sumOf(0));
  });

  it('T12 the key of an answer is the pair (message.id, requestId); a line without one of them is its own answer', async () => {
    const projects = fresh();
    put(
      projects,
      `P/${S}.jsonl`,
      lines(
        pair(0, { id: 'm1', req: 'r1' }),
        pair(0, { id: 'm1', req: 'r1' }),
        pair(1, { id: 'm1', req: 'r2' }),
        pair(2, { id: 'm2', req: 'r1' }),
        pair(3, { id: 'a:b', req: 'c' }),
        pair(4, { id: 'a', req: 'b:c' }),
        pair(5, { id: '__proto__', req: 'constructor' }),
        pair(5, { id: '__proto__', req: 'constructor' }),
        pair(6, { id: null }),
        pair(6, { id: null }),
        pair(7, { req: null }),
        pair(7, { req: null }),
      ),
    );
    expect(await api().sessionTokens(projects, S)).toStrictEqual(sumOf(0, 1, 2, 3, 4, 5, 6, 6, 7, 7));
  });

  it('T13 the copy with the bigger sum of the four wins, a tie goes to the bigger counters in order; the time stays the earliest', async () => {
    const projects = fresh();
    const one = (id: string, ts: string, usage: Record<string, unknown>, parent?: string): string => line({ id: `m-${id}`, req: `r-${id}`, ts, usage, ...(parent ? { parent } : {}) });
    put(projects, 'P/sess-p.jsonl', lines(one('p', at(10.5), u(10, 1, 0, 0)), one('p', at(9.5), u(1, 20, 0, 0))));
    put(projects, 'P/sess-q.jsonl', lines(one('q', at(9.5), u(1, 20, 0, 0)), one('q', at(10.5), u(10, 1, 0, 0))));
    put(projects, 'P/sess-r.jsonl', lines(one('r', at(1), u(1, 1, 0, 0))));
    put(projects, 'P/sess-r/subagents/a.jsonl', lines(one('r', at(1), u(5, 5, 0, 0), 'sess-r')));
    put(projects, 'P/sess-s1.jsonl', lines(one('s', at(1), u(0, 5, 0, 0)), one('s', at(1), u(5, 0, 0, 0))));
    put(projects, 'P/sess-s2.jsonl', lines(one('s', at(1), u(5, 0, 0, 0)), one('s', at(1), u(0, 5, 0, 0))));
    const { sessionTokens, sessionTokensInWindow } = api();
    for (const id of ['sess-p', 'sess-q']) {
      expect(await sessionTokens(projects, id), id).toStrictEqual({ input: 1, output: 20, cacheRead: 0, cacheCreation: 0 });
      expect(await sessionTokensInWindow(projects, id, NOW, 10 * MIN), id).toStrictEqual(ZERO);
    }
    expect(await sessionTokens(projects, 'sess-r')).toStrictEqual({ input: 5, output: 5, cacheRead: 0, cacheCreation: 0 });
    for (const id of ['sess-s1', 'sess-s2']) {
      expect(await sessionTokens(projects, id), id).toStrictEqual({ input: 5, output: 0, cacheRead: 0, cacheCreation: 0 });
    }
  });

  it('T14 an answer is in the window when its earliest time t holds now - window < t <= now; windows add up (point 5)', async () => {
    const projects = fresh();
    put(
      projects,
      'P/sess-w.jsonl',
      lines(
        pair(0, { ts: at(10.5) }),
        pair(0, { ts: at(9.5) }),
        pair(1, { ts: at(9 + 59 / 60) }),
        pair(1, { ts: at(9) }),
        pair(2, { ts: undefined }),
        pair(2, { ts: 'garbage' }),
        pair(3, { ts: at(10) }),
        pair(4, { ts: at(0) }),
        pair(5, { ts: new Date(NOW + 1000).toISOString() }),
        pair(6, { ts: 'garbage' }),
        pair(6, { ts: at(5) }),
        pair(7, { ts: '2026-01-15T11:50:00Z' }),
        pair(7, { ts: '2026-01-15T11:50:00.500Z' }),
        pair(8, { ts: '2026-01-15T12:49:00+01:00' }),
        pair(8, { ts: '2026-01-15T11:55:00Z' }),
        pair(9, { ts: at(20) }),
      ),
    );
    const { sessionTokens, sessionTokensInWindow } = api();
    const recent = await sessionTokensInWindow(projects, 'sess-w', NOW, 10 * MIN);
    const before = await sessionTokensInWindow(projects, 'sess-w', NOW - 10 * MIN, 10 * MIN);
    const both = await sessionTokensInWindow(projects, 'sess-w', NOW, 20 * MIN);
    expect(recent).toStrictEqual(sumOf(1, 4, 6));
    expect(before).toStrictEqual(sumOf(0, 3, 7, 8));
    expect(both).toStrictEqual(sumOf(0, 1, 3, 4, 6, 7, 8));
    expect({
      input: recent.input + before.input,
      output: recent.output + before.output,
      cacheRead: recent.cacheRead + before.cacheRead,
      cacheCreation: recent.cacheCreation + before.cacheCreation,
    }).toStrictEqual(both);
    expect(await sessionTokens(projects, 'sess-w')).toStrictEqual(sumOf(0, 1, 2, 3, 4, 5, 6, 7, 8, 9));
    for (const [now, windowMs] of [[NOW, 0], [NOW, -1], [NOW, Number.NaN], [Number.NaN, 10 * MIN]] as const) {
      expect(await sessionTokensInWindow(projects, 'sess-w', now, windowMs), `${now} ${windowMs}`).toStrictEqual(ZERO);
    }
    const now2 = Date.UTC(2026, 0, 15, 0, 5, 0);
    put(projects, 'P/sess-w2.jsonl', lines(pair(0, { ts: '2026-01-15' })));
    expect(await sessionTokensInWindow(projects, 'sess-w2', now2, 10 * MIN)).toStrictEqual(ZERO);
    expect(await sessionTokens(projects, 'sess-w2')).toStrictEqual(sumOf(0));
  });

  it('T15 prints nothing and returns only the four counters, no text of the transcripts (point 2)', async () => {
    const projects = fresh();
    put(projects, `P/${S}.jsonl`, lines(pair(0), `{"${SENTINEL}-broken`));
    put(projects, `P/${S}/subagents/a.jsonl`, lines(pair(1, { parent: S })));
    const spies = [
      ...(['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name)),
      vi.spyOn(process.stdout, 'write'),
      vi.spyOn(process.stderr, 'write'),
    ];
    const { sessionFiles, sessionTokens, sessionTokensInWindow } = api();
    const total = await sessionTokens(projects, S);
    const recent = await sessionTokensInWindow(projects, S, NOW, 10 * MIN);
    const files = await sessionFiles(projects, S);
    const calls = spies.map((spy) => spy.mock.calls.length);
    vi.restoreAllMocks();
    expect(calls).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(total).toStrictEqual(sumOf(0, 1));
    expect(recent).toStrictEqual(sumOf(0, 1));
    expect(JSON.stringify([total, recent, files])).not.toContain(SENTINEL);
  });
});

// T16: the module reads only files: no write, no home directory, no environment, no other import.
const ALLOWED_IMPORTS = ['node:fs', 'node:fs/promises', 'node:path', 'node:readline'];
const FORBIDDEN = [/\bwriteFile/, /\bappendFile/, /\bmkdir/, /\brm(?:Sync)?\s*\(/, /\brename/, /\bunlink/, /\bcopyFile/, /\bcreateWriteStream/, /process\s*\.\s*env/, /\bhomedir\b/, /node:os/];
function moduleFindings(raw: string): string[] {
  const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const found: string[] = [];
  for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)) {
    const name = String(m[1]);
    if (!ALLOWED_IMPORTS.includes(name)) found.push(`import ${name}`);
  }
  for (const re of FORBIDDEN) if (re.test(text)) found.push(String(re));
  return found;
}

describe('the text of src/cost/transcripts.ts', () => {
  it('T16 imports only fs, path and readline, and writes nothing, reads no home directory or environment', () => {
    expect(moduleFindings(readFileSync(join(root, 'src', 'cost', 'transcripts.ts'), 'utf8'))).toEqual([]);
  });

  it('T16 control: each forbidden form is found in a planted text, a look-alike and a comment are not', () => {
    const planted = [
      "import { homedir } from 'node:os';",
      "import { spawn } from 'node:child_process';",
      "await import('node:http');",
      'writeFileSync(p, s);',
      'appendFile(p, s);',
      'mkdirSync(d);',
      'rm(d);',
      'rmSync(d);',
      'rename(a, b);',
      'unlink(p);',
      'copyFile(a, b);',
      'createWriteStream(p);',
      'process.env.HOME;',
    ];
    for (const text of planted) expect(moduleFindings(text), text).not.toEqual([]);
    expect(moduleFindings("import { readdir } from 'node:fs/promises';\nconfirm(x);\n// writeFile(p)\n/* homedir() */")).toEqual([]);
  });
});
