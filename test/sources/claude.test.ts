// Tests of `crewload sessions`: the source `claude agents --json --all`, the model and the output.
// The product runs against a stand-in `claude` (test/fixtures/claude-stub.mjs) under the network guard;
// the expected values are literals written here from the card and the documentation, not computed by the product.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { formatAge } from '../../src/format.js';
import { agentsFixture, binPath, describeRun, root, runCli, type CliRun, type StubOptions } from '../helpers.js';

const CLAUDE_ARGV = ['agents', '--json', '--all'];
const RECORD_KEYS = ['provider', 'id', 'project', 'state', 'reason', 'startedAt'];

interface Row {
  provider: string;
  id: string;
  project?: string;
  state: string;
  reason?: string;
  startedAt?: string;
  [key: string]: unknown;
}

function sessionsJson(fixture: string, extra: Partial<StubOptions> = {}): { run: CliRun; rows: Row[] } {
  const run = runCli(binPath(), ['sessions', '--json'], { stub: { fixture: agentsFixture(fixture), ...extra } });
  expect(run.status, describeRun(run)).toBe(0);
  return { run, rows: JSON.parse(run.stdout) as Row[] };
}

function inputLength(fixture: string): number {
  return (JSON.parse(readFileSync(agentsFixture(fixture), 'utf8')) as unknown[]).length;
}

describe('sessions --json: state of a session (matrix of status x state)', () => {
  // Rows: `status`, columns: `state`; `_` = the field is absent, `weird` = a value the product does not know.
  const COLUMNS = ['working', 'blocked', 'done', 'failed', 'stopped', '_', 'weird'];
  const MATRIX: Record<string, string[]> = {
    busy: ['working', 'waiting', 'done', 'failed', 'done', 'working', 'working'],
    waiting: ['waiting', 'waiting', 'done', 'failed', 'done', 'waiting', 'waiting'],
    idle: ['working', 'waiting', 'done', 'failed', 'done', 'idle', 'idle'],
    _: ['working', 'waiting', 'done', 'failed', 'done', 'unknown', 'unknown'],
    weird: ['working', 'waiting', 'done', 'failed', 'done', 'unknown', 'unknown'],
  };
  let result: { run: CliRun; rows: Row[] };
  beforeAll(() => {
    result = sessionsJson('states');
  });

  it('S21 @path:cli-sessions-json: one record per answer element, the keys of the white list, one call of claude', () => {
    const { run, rows } = result;
    expect(rows.length, describeRun(run)).toBe(inputLength('states'));
    expect(rows.length).toBe(35);
    for (const row of rows) {
      expect(Object.keys(row).every((k) => RECORD_KEYS.includes(k)), JSON.stringify(row)).toBe(true);
      expect(row.provider).toBe('claude-code');
      expect(['working', 'waiting', 'idle', 'done', 'failed', 'unknown']).toContain(row.state);
    }
    expect(run.stubCalls.length, describeRun(run)).toBe(1);
    expect(run.stubCalls[0]?.argv).toEqual(CLAUDE_ARGV);
  });

  for (const [status, expected] of Object.entries(MATRIX)) {
    COLUMNS.forEach((column, i) => {
      it(`S21 status ${status} x state ${column} -> ${expected[i]}`, () => {
        const row = result.rows.find((r) => r.id === `st-${status}-${column}`);
        expect(row, `no record st-${status}-${column}\n${describeRun(result.run)}`).toBeDefined();
        expect(row?.state).toBe(expected[i]);
      });
    });
  }
});

describe('sessions --json: reason of waiting', () => {
  const EXPECTED: Record<string, { state: string; reason?: string }> = {
    'r-permission': { state: 'waiting', reason: 'permission' },
    'r-input': { state: 'waiting', reason: 'input' },
    'r-sandbox': { state: 'waiting', reason: 'sandbox' },
    'r-worker': { state: 'waiting', reason: 'worker' },
    'r-dialog': { state: 'waiting', reason: 'dialog' },
    'r-empty': { state: 'waiting', reason: 'other' },
    'r-number': { state: 'waiting', reason: 'other' },
    'r-object': { state: 'waiting', reason: 'other' },
    'r-unknown': { state: 'waiting', reason: 'other' },
    'r-none': { state: 'waiting' },
    'r-null': { state: 'waiting' },
    'r-blocked': { state: 'waiting', reason: 'permission' },
    'r-done': { state: 'done' },
    'r-busy': { state: 'working' },
  };
  let result: { run: CliRun; rows: Row[] };
  beforeAll(() => {
    result = sessionsJson('reasons');
  });

  it('S22 the length and the order of the input are kept, the raw text of waitingFor is nowhere in the output', () => {
    expect(result.rows.map((r) => r.id), describeRun(result.run)).toEqual(Object.keys(EXPECTED));
    expect(result.run.stdout).not.toContain('SENTINEL-WAITING-FOR-7Q');
  });

  for (const [id, want] of Object.entries(EXPECTED)) {
    it(`S22 ${id}: state ${want.state}, reason ${want.reason ?? '(none)'}`, () => {
      const row = result.rows.find((r) => r.id === id);
      expect(row, `no record ${id}\n${describeRun(result.run)}`).toBeDefined();
      expect(row?.state).toBe(want.state);
      expect(row?.reason).toBe(want.reason);
      expect(Object.keys(row ?? {}).includes('reason')).toBe(want.reason !== undefined);
    });
  }
});

describe('sessions --json: the id of a record', () => {
  // Order of the input, with the state each element must get.
  const EXPECTED: [string, string][] = [
    ['x', 'idle'],
    ['x#2', 'idle'], // a real sessionId that looks like a suffix
    ['x#3', 'working'], // a repeat of x: x#2 is taken, so #3
    ['x#4', 'unknown'],
    ['b-1', 'working'], // a background session: id, no sessionId
    ['b-2', 'done'], // sessionId '' counts as absent
    ['y', 'idle'], // sessionId wins over id
    ['y#2', 'unknown'], // id 'y' repeats the key across the fields
    ['unkeyed#8', 'unknown'],
    ['unkeyed#9', 'unknown'],
    ['unkeyed#10', 'unknown'], // null
    ['unkeyed#11', 'unknown'], // 42
    ['unkeyed#12', 'unknown'], // "s"
    ['unkeyed#13', 'unknown'], // []
    ['y#2#2', 'idle'], // a real sessionId y#2 after the repeat that took y#2
    ['unkeyed#15', 'idle'], // sessionId is a number: not a key
  ];

  it('S23 every element gives exactly one record, in order, with a unique id that a second run repeats', () => {
    const first = sessionsJson('ids');
    const second = sessionsJson('ids');
    expect(first.rows.length, describeRun(first.run)).toBe(inputLength('ids'));
    expect(first.rows.map((r) => [r.id, r.state]), describeRun(first.run)).toEqual(EXPECTED);
    expect(new Set(first.rows.map((r) => r.id)).size).toBe(first.rows.length);
    expect(second.rows.map((r) => r.id)).toEqual(first.rows.map((r) => r.id));
    // Elements that are not objects (null, 42, "s", []) carry no project.
    for (const row of first.rows.filter((r) => ['unkeyed#10', 'unkeyed#11', 'unkeyed#12', 'unkeyed#13'].includes(r.id))) {
      expect(row.project).toBeUndefined();
    }
  });
});

describe('sessions --json: project and startedAt', () => {
  const PROJECT: Record<string, string | undefined> = {
    'f-cwd-plain': 'alpha-service',
    'f-cwd-slash': 'alpha-service',
    'f-cwd-root': '/',
    'f-cwd-empty': undefined,
    'f-cwd-none': undefined,
    'f-cwd-number': undefined,
    'f-cwd-space': 'with space',
    'f-cwd-cyr': 'проект',
    'f-cwd-multi': 'x',
    'f-cwd-rel': 'y',
  };
  const STARTED: Record<string, string | undefined> = {
    'f-ts-ok': '2023-11-14T22:13:20.000Z',
    'f-ts-zero': '1970-01-01T00:00:00.000Z',
    'f-ts-max': '+275760-09-13T00:00:00.000Z',
    'f-ts-string': undefined,
    'f-ts-null': undefined,
    'f-ts-huge': undefined,
    'f-ts-negative': undefined,
    'f-ts-absent': undefined,
  };
  let result: { run: CliRun; rows: Row[] };
  beforeAll(() => {
    result = sessionsJson('fields');
  });

  for (const [id, want] of Object.entries(PROJECT)) {
    it(`S24 ${id}: project ${want === undefined ? '(none)' : JSON.stringify(want)}`, () => {
      const row = result.rows.find((r) => r.id === id);
      expect(row, `no record ${id}\n${describeRun(result.run)}`).toBeDefined();
      expect(row?.project).toBe(want);
      expect(Object.keys(row ?? {}).includes('project')).toBe(want !== undefined);
    });
  }

  for (const [id, want] of Object.entries(STARTED)) {
    it(`S24 ${id}: startedAt ${want ?? '(none)'}`, () => {
      const row = result.rows.find((r) => r.id === id);
      expect(row, `no record ${id}\n${describeRun(result.run)}`).toBeDefined();
      expect(row?.startedAt).toBe(want);
      expect(Object.keys(row ?? {}).includes('startedAt')).toBe(want !== undefined);
    });
  }
});

// Values that belong to a real machine: they must not sit in a tracked fixture (card 4.3, design S25).
function realValuesIn(records: unknown[]): string[] {
  const found: string[] = [];
  const user = userInfo().username;
  const needles = [homedir(), hostname(), user.length >= 5 ? user : ''].filter((s) => s.length >= 5);
  const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const visit = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (needles.some((n) => value.includes(n))) found.push(`machine value in ${key}`);
      if (uuid.test(value)) found.push(`uuid in ${key}`);
      if (key === 'cwd') {
        const squeezed = value.replace(/\/+/g, '/');
        if (squeezed.startsWith('/') && squeezed.length > 1 && !squeezed.startsWith('/work/')) found.push('cwd outside /work/');
      }
    } else if (typeof value === 'number') {
      if (key === 'pid' && value < 5000000) found.push(`pid ${value} below 5 000 000`);
    } else if (Array.isArray(value)) {
      value.forEach((v) => visit(v, key));
    } else if (value !== null && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) visit(v, k);
    }
  };
  records.forEach((r) => visit(r, ''));
  return found;
}

describe('sessions: privacy', () => {
  const FORBIDDEN = ['SENTINEL-NAME-9Q', 'SENTINEL-PARENT-9Q', '/work', '7731777', 'SENTINEL-CHILD-STDERR-9Q'];

  it('S25 the output, the stderr and the guard log carry no name, parent folder, pid or stderr of the child', () => {
    for (const exit of [0, 1]) {
      const run = runCli(binPath(), ['sessions', '--json'], {
        stub: { fixture: agentsFixture('privacy'), stderr: 'SENTINEL-CHILD-STDERR-9Q', exit },
      });
      const everything = `${run.stdout}\n${run.stderr}\n${run.guardLog}`;
      for (const word of FORBIDDEN) expect(everything, `exit ${exit}: ${word}\n${describeRun(run)}`).not.toContain(word);
      expect(run.homeEntries).toEqual([]);
      if (exit === 0) {
        const rows = JSON.parse(run.stdout) as Row[];
        expect(rows.map((r) => r.project)).toEqual(['leaf-project', 'second', 'third']);
      }
    }
  });

  it('S25 the tracked fixtures hold only invented values', () => {
    const dir = join(root, 'test', 'fixtures', 'claude-agents');
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      const records = JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown[];
      expect(realValuesIn(records), name).toEqual([]);
    }
  });

  it('S25 the search for real values finds each kind (positive control)', () => {
    expect(realValuesIn([{ cwd: join(homedir(), 'code') }]).length).toBeGreaterThan(0);
    expect(realValuesIn([{ sessionId: '0b5d2f6e-1c3a-4e8b-9f10-23a4b5c6d7e8' }]).length).toBeGreaterThan(0);
    expect(realValuesIn([{ pid: 4321 }]).length).toBeGreaterThan(0);
    expect(realValuesIn([{ cwd: '/srv/app' }]).length).toBeGreaterThan(0);
    expect(realValuesIn([{ cwd: '/work/alpha', pid: 5000001, sessionId: 'st-1' }])).toEqual([]);
  });
});

describe('sessions: human readable output', () => {
  it('S26 @path:cli-sessions: one line per session, fields separated by two spaces, source order, no header', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { fixture: agentsFixture('human') } });
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stdout, describeRun(run)).toBe(
      [
        'claude-code  alpha-service  working  just now',
        'claude-code  -  idle  just now',
        'claude-code  beta  waiting  -',
        'claude-code  gamma  done  -',
        '',
      ].join('\n'),
    );
    expect(run.stderr, describeRun(run)).toBe('');
  });

  it('S26 an empty list says so, exit 0, and `--json` prints []', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { stdout: '[]' } });
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stdout, describeRun(run)).toBe('No sessions found.\n');
    expect(run.stderr, describeRun(run)).toBe('');
    const json = runCli(binPath(), ['sessions', '--json'], { stub: { stdout: '[]' } });
    expect(json.status, describeRun(json)).toBe(0);
    expect(JSON.parse(json.stdout)).toEqual([]);
    expect(json.stubCalls.length, describeRun(json)).toBe(1);
  });
});

describe('formatAge', () => {
  const NOW = 1_800_000_000_000;
  const DAY = 86_400_000;
  const CASES: [string, number, string][] = [
    ['a start in the future', -1, 'just now'],
    ['the same instant', 0, 'just now'],
    ['59.999 s', 59_999, 'just now'],
    ['60 s', 60_000, '1m ago'],
    ['59 min 59.999 s', 3_599_999, '59m ago'],
    ['60 min', 3_600_000, '1h ago'],
    ['23 h 59 min 59.999 s', 86_399_999, '23h ago'],
    ['24 h', DAY, '1d ago'],
    ['31 days', 31 * DAY, '31d ago'],
  ];
  for (const [label, diff, want] of CASES) {
    it(`S27 ${label} (${diff} ms) -> ${want}`, () => {
      expect(formatAge(NOW - diff, NOW)).toBe(want);
    });
  }

  it('S27 the clock is not read: `now` is an argument', () => {
    const spy = vi.spyOn(Date, 'now');
    try {
      expect(formatAge(NOW - 5 * 60_000, NOW)).toBe('5m ago');
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('sessions: the call of claude', () => {
  for (const args of [['sessions'], ['sessions', '--json']]) {
    it(`S32 [${args.join(' ')}] starts claude exactly once, with the argv of the card and stdin on /dev/null`, () => {
      const run = runCli(binPath(), args, { stub: { fixture: agentsFixture('ok-one') } });
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stubCalls.length, describeRun(run)).toBe(1);
      expect(run.stubCalls[0]?.argv).toEqual(CLAUDE_ARGV);
      expect(run.stubCalls[0]?.stdin).toBe('chardev');
    });
  }

  it('S44 the child gets the switch of non-essential traffic and the rest of the environment', () => {
    const run = runCli(binPath(), ['sessions', '--json'], { stub: { fixture: agentsFixture('ok-one') } });
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stubCalls[0]?.env.disableNonessential, describeRun(run)).toBe('1');
    // The guard log variable is part of the inherited environment: the child ran under the same guard.
    expect(run.stubCalls[0]?.env.netLog, describeRun(run)).toBe(true);
    expect(run.armedPids.length, describeRun(run)).toBe(2);
  });
});

// One failed source = one line on stderr, nothing on stdout, exit 1 (Q-2 Q4).
function sourceError(run: CliRun, reason: string): void {
  expect(run.status, describeRun(run)).toBe(1);
  expect(run.stdout, describeRun(run)).toBe('');
  expect(run.stderr, describeRun(run)).toBe(`crewload: source-error-claude: ${reason}\n`);
}

// A process of the stand-in is gone: `kill(pid, 0)` throws ESRCH. Polls in steps of 20 ms, at most 2 s.
function isGone(pid: number): boolean {
  const pause = new Int32Array(new SharedArrayBuffer(4));
  for (let waited = 0; waited <= 2000; waited += 20) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    Atomics.wait(pause, 0, 0, 20);
  }
  return false;
}

function killQuietly(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    process.kill(pid, 'SIGKILL');
  } catch {
    // already gone
  }
}

describe('sessions: claude is not found', () => {
  for (const args of [['sessions'], ['sessions', '--json']]) {
    it(`S28 @path:cli-sessions-not-found: no claude in PATH [${args.join(' ')}] -> not-found, exactly one line`, () => {
      const run = runCli(binPath(), args);
      sourceError(run, 'not-found');
      expect(run.stubCalls, describeRun(run)).toEqual([]);
    });
  }

  it('S28 a claude without the execute bit (EACCES) -> not-found, one line, not two results', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { executable: false } });
    sourceError(run, 'not-found');
    expect(run.stubCalls, describeRun(run)).toEqual([]);
  });
});

describe('sessions: a claude that does not know the command', () => {
  const OLD: [string, StubOptions][] = [
    ['exit 1, the flag named', { stderr: "error: unknown option '--all'\n", exit: 1 }],
    ['exit 2, another flag', { stderr: "error: unknown option '--json'\n", exit: 2 }],
    ['another letter case', { stderr: "Error: Unknown Option '--all'\n", exit: 1 }],
    ['with a hint', { stderr: "error: unknown option '--all'\n(Did you mean --all?)\n", exit: 1 }],
  ];
  for (const [label, stub] of OLD) {
    it(`S29 @path:cli-sessions-version-too-old: ${label} -> version-too-old`, () => {
      sourceError(runCli(binPath(), ['sessions'], { stub }), 'version-too-old');
    });
  }

  it('S29 `unknown option` only in stdout (exit 1) is not a version problem -> stopped', () => {
    sourceError(runCli(binPath(), ['sessions'], { stub: { stdout: "error: unknown option '--all'\n", exit: 1 } }), 'stopped');
  });

  it('S29 exit 0 with `unknown option` in stderr and a valid answer is a normal answer', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { stdout: '[]', stderr: "warning: unknown option '--x' ignored\n", exit: 0 } });
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stdout, describeRun(run)).toBe('No sessions found.\n');
  });
});

describe('sessions: an answer that is not a list of sessions', () => {
  const BAD: [string, StubOptions][] = [
    ['text that is not JSON', { stdout: 'hello\n' }],
    ['an object', { stdout: '{}' }],
    ['null', { stdout: 'null' }],
    ['a string', { stdout: '"x"' }],
    ['a number', { stdout: '42' }],
    ['an empty answer', { stdout: '' }],
    ['a banner line before the JSON', { stdout: 'Claude Code banner\n[]' }],
    ['an array of numbers', { stdout: '[1,2,3]' }],
    ['an array of nulls', { stdout: '[null]' }],
    ['an array of arrays', { stdout: '[[],[]]' }],
  ];
  for (const [label, stub] of BAD) {
    it(`S30 @path:cli-sessions-bad-output: ${label} -> bad-output`, () => {
      sourceError(runCli(binPath(), ['sessions'], { stub }), 'bad-output');
    });
  }

  it('S30 an answer of about 3 MB (12 000 sessions) is a normal answer', () => {
    const run = runCli(binPath(), ['sessions', '--json'], { stub: { mode: 'big' } });
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stderr, describeRun(run)).toBe('');
    expect((JSON.parse(run.stdout) as unknown[]).length).toBe(12_000);
  });

  it('S30 a list with one object among the others is still a list', () => {
    const run = runCli(binPath(), ['sessions', '--json'], { stub: { stdout: '[1,{"sessionId":"a","status":"idle"}]' } });
    expect(run.status, describeRun(run)).toBe(0);
    expect((JSON.parse(run.stdout) as Row[]).map((r) => r.state)).toEqual(['unknown', 'idle']);
  });
});

describe('sessions: a claude that stops before it gives an answer', () => {
  // The words the page shows differ: "stopped before it finished" is not "answered in a format Crewload doesn't understand" (card N3, F1 and the answer of 06.12).
  const STOPPED: [string, StubOptions][] = [
    ['exit 1 without `unknown option`', { stdout: '[]', stderr: 'boom\n', exit: 1 }],
    ['a child that kills itself', { mode: 'selfkill' }],
    ['an answer of 24 MiB (above the ceiling)', { mode: 'flood' }],
  ];
  for (const [label, stub] of STOPPED) {
    it(`S30b @path:cli-sessions-stopped: ${label} -> stopped`, () => {
      sourceError(runCli(binPath(), ['sessions'], { stub }), 'stopped');
    });
  }
});

describe('sessions: a child that does not answer', () => {
  it('S31 @path:cli-sessions-timeout: a child that ignores SIGTERM -> timeout after 5 s, the child is killed', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { mode: 'hang' } });
    const pid = run.stubCalls[0]?.pid;
    try {
      expect(run.signal, `the harness had to kill the CLI\n${describeRun(run)}`).toBeNull();
      sourceError(run, 'timeout');
      expect(run.elapsedMs, describeRun(run)).toBeGreaterThanOrEqual(4500);
      expect(pid, describeRun(run)).toBeDefined();
      expect(isGone(pid ?? 0), `the child ${pid} is still alive`).toBe(true);
    } finally {
      killQuietly(pid);
    }
  });
});

describe('sessions: the answer is complete when the child has exited', () => {
  it('S33 a background process keeps the pipe open after exit 0: the answer is ok, nobody waits for the pipe', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload hold '));
    const pidFile = join(dir, 'holder.pid');
    try {
      const run = runCli(binPath(), ['sessions', '--json'], {
        stub: { fixture: agentsFixture('ok-one'), hold: { ms: 8000, pidFile } },
      });
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stderr, describeRun(run)).toBe('');
      expect((JSON.parse(run.stdout) as unknown[]).length).toBe(inputLength('ok-one'));
      expect(run.blocks, describeRun(run)).toEqual([]);
      expect(run.armedPids.length, describeRun(run)).toBe(2);
      expect(run.elapsedMs, `the product waited for the pipe\n${describeRun(run)}`).toBeLessThan(6000);
    } finally {
      try {
        killQuietly(Number(readFileSync(pidFile, 'utf8').trim()));
      } catch {
        // no holder was started
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Text of the sources without comments: a word in a comment is not code.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\w'"`])\/\/.*$/gm, '$1');
}

const SPAWN_NAMES = ['spawn', 'spawnSync', 'execFile', 'execFileSync'];
const CLAUDE_SOURCE = 'src/sources/claude.ts';
// The system notification (card N3) is the one other file that starts a program: osascript or notify-send, by name, no shell.
const NOTIFY_SOURCE = 'src/notify.ts';
const SPAWN_FILES = [CLAUDE_SOURCE, NOTIFY_SOURCE];

// What the text of the sources must not contain (S34). `files`: path -> text.
function sourceViolations(files: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [path, raw] of Object.entries(files)) {
    let text = stripComments(raw);
    // child_process: only a named import of the program-starting functions, only in the two files that start programs
    text = text.replace(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*['"](?:node:)?child_process['"]\s*;?/g, (_m, typeOnly: string | undefined, names: string) => {
      if (!SPAWN_FILES.includes(path)) found.push(`${path}: child_process outside ${SPAWN_FILES.join(', ')}`);
      else if (!typeOnly) {
        for (const item of names.split(',')) {
          const name = item.trim();
          if (name === '' || name.startsWith('type ')) continue;
          const base = (name.split(/\s+as\s+/)[0] ?? '').trim();
          if (!SPAWN_NAMES.includes(base)) found.push(`${path}: child_process name ${base}`);
        }
      }
      return '';
    });
    if (/child_process/.test(text)) found.push(`${path}: child_process in a form other than a named import`);
    if (/\bshell\s*:/.test(text)) found.push(`${path}: shell option`);
    if (/process\s*\.\s*binding\b/.test(text)) found.push(`${path}: process.binding`);
    if (/\bdlopen\b/.test(text)) found.push(`${path}: dlopen`);
    if (path === CLAUDE_SOURCE) {
      if (/--version/.test(text)) found.push(`${path}: --version`);
      if (/\b2\.1\.\d+/.test(text)) found.push(`${path}: a version number`);
      if (/['"](?:node:)?(?:fs|os)(?:\/promises)?['"]/.test(text)) found.push(`${path}: import of fs or os`);
      if (/process\s*\.\s*env\s*(?:\.\s*\w|\[)/.test(text)) found.push(`${path}: a read of process.env`);
      if (/subagents/.test(text)) found.push(`${path}: subagents`);
      if (/\.jsonl/.test(text)) found.push(`${path}: .jsonl`);
    }
  }
  return found;
}

describe('the text of the sources', () => {
  it('S34 starts programs only in src/sources/claude.ts and src/notify.ts, reads nothing else of the machine', () => {
    const files: Record<string, string> = {};
    for (const entry of readdirSync(join(root, 'src'), { recursive: true }) as string[]) {
      if (entry.endsWith('.ts')) files[`src/${entry}`] = readFileSync(join(root, 'src', entry), 'utf8');
    }
    expect(Object.keys(files)).toContain(CLAUDE_SOURCE);
    expect(sourceViolations(files)).toEqual([]);
  });

  // The control: the same finder must see every kind of violation in a planted text.
  const PLANTED: [string, string, string][] = [
    ['spawn outside the source of claude', 'src/x.ts', "import { spawn } from 'node:child_process';"],
    ['a default import', CLAUDE_SOURCE, "import cp from 'node:child_process';"],
    ['a namespace import', CLAUDE_SOURCE, "import * as cp from 'child_process';"],
    ['a dynamic import', CLAUDE_SOURCE, "const cp = await import('node:child_process');"],
    ['require', CLAUDE_SOURCE, "const cp = require('child_process');"],
    ['a name that is not a spawn function', CLAUDE_SOURCE, "import { exec } from 'node:child_process';"],
    ['the shell option', CLAUDE_SOURCE, "spawn('claude', [], { shell: true });"],
    ['process.binding', 'src/x.ts', "process.binding('spawn_sync');"],
    ['dlopen', 'src/x.ts', 'process.dlopen(module, file);'],
    ['--version', CLAUDE_SOURCE, "spawn('claude', ['--version']);"],
    ['a version number', CLAUDE_SOURCE, "const MIN = '2.1.332';"],
    ['import of fs', CLAUDE_SOURCE, "import { readFileSync } from 'node:fs';"],
    ['import of os', CLAUDE_SOURCE, "import { homedir } from 'node:os';"],
    ['a read of process.env.X', CLAUDE_SOURCE, 'const home = process.env.HOME;'],
    ['a read of process.env[...]', CLAUDE_SOURCE, "const home = process.env['HOME'];"],
    ['the word subagents', CLAUDE_SOURCE, "const dir = 'subagents';"],
    ['.jsonl', CLAUDE_SOURCE, "const file = 'x.jsonl';"],
  ];
  for (const [label, path, text] of PLANTED) {
    it(`S34 control: finds ${label}`, () => {
      expect(sourceViolations({ [path]: text }).length).toBeGreaterThan(0);
    });
  }

  it('S34 control: lets through the permitted forms and the words in comments', () => {
    const allowed = [
      "import { spawn } from 'node:child_process';",
      "import type { ChildProcess } from 'node:child_process';",
      "import { spawn, type ChildProcess } from 'node:child_process';",
      "spawn('claude', [], { env: { ...process.env, X: '1' } });",
      '// the shell: true option, --version, 2.1.332, process.env.HOME, subagents and .jsonl are not used',
      '/* import fs from "node:fs"; */',
    ].join('\n');
    expect(sourceViolations({ [CLAUDE_SOURCE]: allowed })).toEqual([]);
  });

  it('S34 control: the notifier may start programs, and another file of src still may not', () => {
    const spawnImport = "import { spawn } from 'node:child_process';";
    expect(sourceViolations({ [NOTIFY_SOURCE]: spawnImport })).toEqual([]);
    expect(sourceViolations({ 'src/server.ts': spawnImport }).length).toBeGreaterThan(0);
    expect(sourceViolations({ [NOTIFY_SOURCE]: "spawn('osascript', [], { shell: true });" }).length).toBeGreaterThan(0);
  });
});
