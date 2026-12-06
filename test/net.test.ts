import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentsFixture, binPath, describeRun, guardUrl, probeEnv, readStubCalls, root, runCli, startServer, tempDir, treeVerdict, writeStub, type StubOptions } from './helpers.js';
import { parseLog } from './net-log.mjs';
import { CLASSES, LOOPBACK_PASSES, PASSES } from './net-probe.mjs';

// A stand-in of the child: the answer of one session; CREWLOAD_STUB_MUTANT=leak-fetch|leak-connect|leak-spawn
// (test code only) turns the stand-in of the rows that name no mode of their own into a leaking one.
const MUTANT = process.env.CREWLOAD_STUB_MUTANT as StubOptions['mode'] | undefined;
const STUB: StubOptions = { fixture: agentsFixture('ok-one'), ...(MUTANT ? { mode: MUTANT } : {}) };

// Every command of the CLI is listed here: a card that adds a command adds its argv.
// armed: how many `armed` lines the log must hold (the product plus every child that loads the guard);
// allows: how many programs the guard let the product start (an attempt counts, a start that failed too);
// children: how many stand-ins really ran under the guard.
interface Row {
  args: string[];
  status: number;
  stub: boolean;
  armed: number;
  allows: number;
  children: number;
  blocks?: number; // BLOCK lines the run is meant to hold: the notification program is not on the allow-list of the guard
}
const NO_CHILD = { stub: false, armed: 1, allows: 0, children: 0 };
// No arguments is the server (N-S below): it does not exit, so it is not a row of this table.
const ARGV: Row[] = [
  { args: ['--version'], status: 0, ...NO_CHILD },
  { args: ['--help'], status: 0, ...NO_CHILD },
  { args: ['-h'], status: 0, ...NO_CHILD },
  { args: ['--bogus'], status: 2, ...NO_CHILD },
  { args: ['sessions'], status: 0, stub: true, armed: 2, allows: 1, children: 1 },
  { args: ['sessions', '--json'], status: 0, stub: true, armed: 2, allows: 1, children: 1 },
  { args: ['sessions', '--bogus'], status: 2, stub: true, armed: 1, allows: 0, children: 0 },
  { args: ['sessions', 'extra'], status: 2, stub: true, armed: 1, allows: 0, children: 0 },
  { args: ['sessions'], status: 1, stub: false, armed: 1, allows: 1, children: 0 },
  // N-b: the one command that starts a program of its own. The guard refuses it: exactly one BLOCK, `failed:`, exit 1.
  { args: ['--test-notification'], status: 1, ...NO_CHILD, blocks: 1 },
  { args: ['--test-notification', '--bogus'], status: 2, ...NO_CHILD },
];

describe('network guard', () => {
  it('S6 the guard is armed: one `armed` line and no BLOCK line', () => {
    const run = runCli(binPath(), ['--version']);
    expect(run.armed, describeRun(run)).toBe(1);
    expect(run.blocks, describeRun(run)).toEqual([]);
  });

  for (const { args, status, stub, armed, allows, children, blocks = 0 } of ARGV) {
    const label = `[${args.join(' ')}]${stub ? ' with a stand-in' : ''} (exit ${status})`;
    it(`S7 the CLI reaches no network on ${label}: armed ${armed}, allows ${allows}, children ${children}`, () => {
      const run = runCli(binPath(), args, stub ? { stub: STUB } : {});
      expect(run.status, describeRun(run)).toBe(status);
      expect(run.armed, `guard not loaded:\n${run.guardLog}`).toBe(armed);
      expect(run.allows.length, describeRun(run)).toBe(allows);
      expect(treeVerdict(run, { children, blocks }), describeRun(run)).toEqual([]);
      if (blocks === 1) {
        expect(run.blocks[0]!.kind, describeRun(run)).toBe('child_process.spawn');
        expect(run.blocks[0]!.target, describeRun(run)).toMatch(process.platform === 'darwin' ? /^osascript\|/ : /^notify-send\|/);
        expect(run.stdout, describeRun(run)).toMatch(/^failed: /);
      }
    });
  }

  it('N-S the server listens on the literal 127.0.0.1 under the guard and reaches nothing else', async () => {
    const server = await startServer(binPath(), { stub: STUB });
    let guardLog: string;
    try {
      expect((await fetch(server.url)).status).toBe(200);
      expect((await fetch(new URL('waiting', server.url))).status).toBe(200);
    } finally {
      guardLog = (await server.stop()).guardLog;
    }
    const { armed, blocks, allows } = parseLog(guardLog);
    // The server polls the source: the only program it starts is the one of the allow-list, and not more than once per 10 s.
    expect(armed, guardLog).toBeGreaterThanOrEqual(1);
    expect(blocks, guardLog).toEqual([]);
    expect(allows.length, guardLog).toBeGreaterThanOrEqual(1);
    for (const allow of allows) expect(allow.target, guardLog).toBe('claude|agents|--json|--all');
  });

  // N-b: no notification program under any of the three ways to switch it off; the server polls and starts nothing else.
  const OFF: [string, { args?: string[]; env?: NodeJS.ProcessEnv }][] = [
    ['`--no-notify`', { args: ['--no-notify'] }],
    ['CREWLOAD_NOTIFY=0', { env: { CREWLOAD_NOTIFY: '0' } }],
  ];
  for (const [label, options] of OFF) {
    it(`N-b the server with ${label} starts no notification program, and blocks nothing`, async () => {
      const server = await startServer(binPath(), { stub: { fixture: agentsFixture('privacy') }, ...options });
      let guardLog: string;
      try {
        expect((await fetch(server.url)).status).toBe(200);
        await new Promise((resolve) => setTimeout(resolve, 500));
      } finally {
        guardLog = (await server.stop()).guardLog;
      }
      const { blocks, allows } = parseLog(guardLog);
      expect(blocks, guardLog).toEqual([]);
      for (const allow of allows) expect(allow.target, guardLog).toBe('claude|agents|--json|--all');
    });
  }

  it('S35 `sessions`: the child runs under the same guard, its pid is the pid the stand-in recorded', () => {
    const run = runCli(binPath(), ['sessions'], { stub: STUB });
    expect(run.armedPids.length, describeRun(run)).toBe(2);
    expect(run.armedPids[1], describeRun(run)).toBe(run.stubCalls[0]?.pid);
    expect(treeVerdict(run, { children: 1 }), describeRun(run)).toEqual([]);
  });

  it('S35 control: a stand-in without the guard makes the verdict red (a child outside the guard is not silent)', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { fixture: agentsFixture('ok-one'), guarded: false } });
    expect(run.armedPids.length, describeRun(run)).toBe(1);
    expect(treeVerdict(run, { children: 1 }).join('\n')).toContain('without the guard');
  });

  // S37: a child that tries the network after it has answered. The guard of the child blocks it with exactly one
  // BLOCK of its kind; the verdict of the tree is red, so a leaking child can never pass as clean.
  const LEAKS: [NonNullable<StubOptions['mode']>, string][] = [
    ['leak-fetch', 'fetch'],
    ['leak-connect', 'net.connect'],
    ['leak-spawn', 'child_process.spawn'],
  ];
  for (const [mode, kind] of LEAKS) {
    it(`S37 a child that leaks (${mode}): exactly one BLOCK ${kind}, the verdict of the tree is red`, () => {
      const run = runCli(binPath(), ['sessions', '--json'], { stub: { fixture: agentsFixture('ok-one'), mode } });
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.blocks.map((b) => b.kind), describeRun(run)).toEqual([kind]);
      expect(run.armedPids.length, describeRun(run)).toBe(2);
      expect(treeVerdict(run, { children: 1 }).join('\n'), describeRun(run)).toContain(`BLOCK ${kind}`);
    });
  }

  // S8: every leak class is blocked with exactly one BLOCK line of its kind, PATH is an empty directory
  // (the real `curl` and `claude` are unreachable even under a broken guard).
  for (const [name, [kind]] of Object.entries(CLASSES)) {
    it(`S8 class "${name}": exactly one BLOCK ${kind}, no attempt reaches a socket`, () => {
      const dir = tempDir();
      const logFile = join(dir, 'guard.log');
      try {
        const { env, pathDir } = probeEnv(logFile);
        const run = spawnSync(process.execPath, ['--import', guardUrl, join(root, 'test', 'net-probe.mjs'), name], { encoding: 'utf8', env });
        const guardLog = readFileSync(logFile, 'utf8');
        const { armed, blocks, allows } = parseLog(guardLog);
        expect(armed, guardLog).toBe(1);
        expect(blocks.map((b) => b.kind), guardLog).toEqual([kind]);
        expect(allows, guardLog).toEqual([]);
        expect(run.status, `probe exit; stderr: ${run.stderr}`).toBe(0);
        expect(readdirCount(pathDir), 'the PATH directory of a BLOCK probe stays empty').toBe(0);
        rmSync(pathDir, { recursive: true, force: true });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  // S8+: the one allowed call passes in every form; the stub starts under the same guard (two `armed` lines),
  // exactly one ALLOW line, no BLOCK, and the stub journal shows the call.
  for (const [name, [kind]] of Object.entries(PASSES)) {
    it(`S8+ class "${name}": exactly one ALLOW ${kind}, the child ran under the guard`, () => {
      const dir = tempDir();
      const logFile = join(dir, 'guard.log');
      try {
        const binDir = join(dir, 'bin');
        mkdirSync(binDir);
        const argvLog = writeStub(dir, binDir, { mode: 'print', fixture: agentsFixture('ok-one') });
        const { env } = probeEnv(logFile, binDir);
        const run = spawnSync(process.execPath, ['--import', guardUrl, join(root, 'test', 'net-probe.mjs'), name], { encoding: 'utf8', env });
        const guardLog = readFileSync(logFile, 'utf8');
        const { armed, blocks, allows } = parseLog(guardLog);
        expect(run.stdout.trim(), `probe stdout; stderr: ${run.stderr}\n${guardLog}`).toBe('passed');
        expect(blocks, guardLog).toEqual([]);
        expect(allows, guardLog).toEqual([{ kind, target: 'claude|agents|--json|--all' }]);
        expect(armed, guardLog).toBe(2);
        const calls = readStubCalls(argvLog);
        expect(calls.map((c) => c.argv), guardLog).toEqual([['agents', '--json', '--all']]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  // S8L: the loopback exception (card N3). Each form goes through, and the log holds neither a BLOCK nor an
  // ALLOW line: allows are the programs the product started, and these start none.
  for (const name of Object.keys(LOOPBACK_PASSES)) {
    it(`S8L class "${name}": the guard lets it through`, () => {
      const dir = tempDir();
      const logFile = join(dir, 'guard.log');
      try {
        const { env, pathDir } = probeEnv(logFile);
        const run = spawnSync(process.execPath, ['--import', guardUrl, join(root, 'test', 'net-probe.mjs'), name], { encoding: 'utf8', env });
        const guardLog = readFileSync(logFile, 'utf8');
        const { armed, blocks, allows } = parseLog(guardLog);
        expect(run.stdout.trim(), `probe stdout; stderr: ${run.stderr}\n${guardLog}`).toBe('passed');
        expect(armed, guardLog).toBe(1);
        expect(blocks, guardLog).toEqual([]);
        expect(allows, guardLog).toEqual([]);
        rmSync(pathDir, { recursive: true, force: true });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});

// Number of entries of a directory (0 when it is gone).
function readdirCount(dir: string): number {
  try {
    return readdirSync(dir).length;
  } catch {
    return 0;
  }
}
