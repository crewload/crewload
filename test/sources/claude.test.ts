// Tests of `crewload sessions`: the source `claude agents --json --all`, the model and the output.
// The product runs against a stand-in `claude` (test/fixtures/claude-stub.mjs) under the network guard;
// the expected values are literals written here from the card and the documentation, not computed by the product.
import { readFileSync, readdirSync } from 'node:fs';
import { homedir, hostname, userInfo } from 'node:os';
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
