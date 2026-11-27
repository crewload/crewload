import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { agentsFixture, binPath, describeRun, guardUrl, probeEnv, readStubCalls, root, runCli, tempDir, writeStub } from './helpers.js';
import { parseLog } from './net-log.mjs';
import { CLASSES, PASSES } from './net-probe.mjs';

// Every command of the CLI is listed here with its exit code: a card that adds a command adds its argv.
// armed: how many `armed` lines the log must hold (the product plus every child that loads the guard).
// allows: how many programs the guard let the product start.
const ARGV: [string[], number][] = [
  [[], 0],
  [['--version'], 0],
  [['--help'], 0],
  [['-h'], 0],
  [['--bogus'], 2],
];

describe('network guard', () => {
  it('S6 the guard is armed: one `armed` line and no BLOCK line', () => {
    const run = runCli(binPath(), ['--version']);
    expect(run.armed, describeRun(run)).toBe(1);
    expect(run.blocks, describeRun(run)).toEqual([]);
  });

  for (const [args, status] of ARGV) {
    it(`S7 the CLI reaches no network on [${args.join(' ')}] (exit ${status})`, () => {
      const run = runCli(binPath(), args);
      expect(run.armed, `guard not loaded:\n${run.guardLog}`).toBe(1);
      expect(run.allows, describeRun(run)).toEqual([]);
      expect(run.blocks, describeRun(run)).toEqual([]);
      expect(run.status, describeRun(run)).toBe(status);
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
});

// Number of entries of a directory (0 when it is gone).
function readdirCount(dir: string): number {
  try {
    return readdirSync(dir).length;
  } catch {
    return 0;
  }
}
