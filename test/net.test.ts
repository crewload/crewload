import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { binPath, guardUrl, root, runCli, tempDir } from './helpers.js';
import { LOG_ENV, parseLog } from './net-log.mjs';
import { CLASSES } from './net-probe.mjs';

// Every command of the CLI is listed here with its exit code: a card that adds a command adds its argv.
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
    expect(run.armed, `guard log:\n${run.guardLog}`).toBe(1);
    expect(run.blocks, `guard log:\n${run.guardLog}`).toEqual([]);
  });

  for (const [args, status] of ARGV) {
    it(`S7 the CLI reaches no network on [${args.join(' ')}] (exit ${status})`, () => {
      const run = runCli(binPath(), args);
      expect(run.armed, `guard not loaded:\n${run.guardLog}`).toBe(1);
      expect(run.blocks, `guard log:\n${run.guardLog}`).toEqual([]);
      expect(run.status).toBe(status);
    });
  }

  for (const [name, [kind]] of Object.entries(CLASSES)) {
    it(`S8 class "${name}": exactly one BLOCK ${kind}, no attempt reaches a socket`, () => {
      const dir = tempDir();
      const logFile = join(dir, 'guard.log');
      try {
        const run = spawnSync(process.execPath, ['--import', guardUrl, join(root, 'test', 'net-probe.mjs'), name], {
          encoding: 'utf8',
          env: { ...process.env, [LOG_ENV]: logFile },
        });
        const guardLog = readFileSync(logFile, 'utf8');
        const { armed, blocks } = parseLog(guardLog);
        expect(armed, guardLog).toBe(1);
        expect(blocks.map((b) => b.kind), guardLog).toEqual([kind]);
        expect(run.status, `probe exit; stderr: ${run.stderr}`).toBe(0);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});
