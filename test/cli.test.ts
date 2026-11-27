import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { binPath, describeRun, readPackage, root, runCli, tempDir } from './helpers.js';

describe('crewload command line', () => {
  it('S1 @path:cli-version: --version prints the version of package.json and exits 0', () => {
    const { version } = readPackage();
    const run = runCli(binPath(), ['--version']);
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stdout, describeRun(run)).toBe(`${version}\n`);
    expect(run.stderr, describeRun(run)).toBe('');
  });

  it('S2 the version comes from package.json at run time, not from a literal', () => {
    const dir = tempDir();
    try {
      cpSync(join(root, 'dist'), join(dir, 'dist'), { recursive: true });
      const pkg = { ...readPackage(), version: '9.9.9-sentinel' };
      writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
      const run = runCli(binPath(dir), ['--version']);
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stdout, describeRun(run)).toBe('9.9.9-sentinel\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  for (const args of [['--help'], ['-h'], []]) {
    it(`S3 @path:cli-help: [${args.join(' ')}] prints the usage and exits 0`, () => {
      const run = runCli(binPath(), args);
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stdout.startsWith('Usage: crewload'), describeRun(run)).toBe(true);
      expect(run.stdout, describeRun(run)).toContain('--version');
      expect(run.stdout, describeRun(run)).toContain('--help');
      expect(run.stdout, describeRun(run)).not.toMatch(/https?:\/\//);
      expect(run.stderr, describeRun(run)).toBe('');
    });
  }

  it('S4 an unknown option exits 2, says so on stderr and prints nothing on stdout', () => {
    const run = runCli(binPath(), ['--bogus']);
    expect(run.status, describeRun(run)).toBe(2);
    expect(run.stdout, describeRun(run)).toBe('');
    expect(run.stderr, describeRun(run)).toContain("crewload: unknown option '--bogus'");
    expect(run.stderr, describeRun(run)).toContain("Run 'crewload --help'");
  });

  it('S5 the bin target is dist/cli.js, exists and starts with the node shebang', () => {
    const pkg = readPackage();
    expect(pkg.bin.crewload).toBe('dist/cli.js');
    const file = join(root, pkg.bin.crewload);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
    expect(existsSync(join(root, 'dist', 'src'))).toBe(false);
  });
});
