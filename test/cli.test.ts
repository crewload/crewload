import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { binPath, describeRun, readPackage, readStubCalls, root, runCli, startServer, tempDir, writeStub } from './helpers.js';

describe('crewload command line', () => {
  // D1: the date of the build rides on the line of the version (the cache of `npx` tells how old a build is only if the line says so).
  it('S1 @path:cli-version: --version prints the version of package.json and the day of the build, and exits 0', async () => {
    const { version } = readPackage();
    const run = runCli(binPath(), ['--version']);
    expect(run.status, describeRun(run)).toBe(0);
    expect(run.stdout, describeRun(run)).toMatch(new RegExp(`^${version.replaceAll('.', '\\.')} \\(built (\\d{4}-\\d{2}-\\d{2})\\)\\n$`));
    const printed = /\(built (.+)\)/.exec(run.stdout)?.[1] ?? '';
    const { BUILT } = (await import(/* @vite-ignore */ pathToFileURL(join(root, 'dist', 'build-info.js')).href)) as { BUILT: string };
    expect(printed).toBe(BUILT);
    expect(new Date(`${printed}T00:00:00Z`).toISOString().slice(0, 10), 'a real calendar day').toBe(printed);
    expect(run.stderr, describeRun(run)).toBe('');
  });

  it('S2 the version comes from package.json and the day from dist/build-info.js at run time, not from literals', () => {
    const dir = tempDir();
    try {
      cpSync(join(root, 'dist'), join(dir, 'dist'), { recursive: true });
      const pkg = { ...readPackage(), version: '9.9.9-sentinel' };
      writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
      // the day comes from the file of the build, not from a literal and not from the clock of the run
      writeFileSync(join(dir, 'dist', 'build-info.js'), "export const BUILT = '2030-01-02';\n");
      const run = runCli(binPath(dir), ['--version']);
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stdout, describeRun(run)).toBe('9.9.9-sentinel (built 2030-01-02)\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // No arguments is the local server (card N3, D13): the address is printed and the process stays.
  it('S3 [] prints the address of the local server and keeps running', async () => {
    const server = await startServer(binPath());
    try {
      expect(server.stdout().startsWith('Usage:')).toBe(false);
      expect((await fetch(server.url)).status).toBe(200);
      expect(server.child.exitCode, server.stderr()).toBeNull();
    } finally {
      await server.stop();
    }
  });

  for (const args of [['--help'], ['-h']]) {
    it(`S3 @path:cli-help: [${args.join(' ')}] prints the usage and exits 0`, () => {
      const run = runCli(binPath(), args);
      expect(run.status, describeRun(run)).toBe(0);
      expect(run.stdout.startsWith('Usage: crewload'), describeRun(run)).toBe(true);
      expect(run.stdout, describeRun(run)).toContain('--version');
      expect(run.stdout, describeRun(run)).toContain('--help');
      expect(run.stdout, describeRun(run)).toContain('sessions');
      expect(run.stdout, describeRun(run)).toContain('--json');
      expect(run.stdout, describeRun(run)).not.toMatch(/https?:\/\//);
      expect(run.stderr, describeRun(run)).toBe('');
    });
  }

  // AL-08: the line of the command says what the command lists, in the words of the lawyer (ad-law-review §3): the sessions of Claude Code and nobody else's.
  it('S3 @path:cli-help: the line of the command `sessions` says it lists the Claude Code sessions on this machine, and does not call them AI coding sessions', () => {
    const run = runCli(binPath(), ['--help']);
    expect(run.stdout.split('\n'), describeRun(run)).toContain('  sessions   list the Claude Code sessions on this machine (--json: one record per session)');
    expect(run.stdout, describeRun(run)).not.toContain('AI coding sessions');
  });

  it('S4 an unknown option exits 2, says so on stderr and prints nothing on stdout', () => {
    const run = runCli(binPath(), ['--bogus']);
    expect(run.status, describeRun(run)).toBe(2);
    expect(run.stdout, describeRun(run)).toBe('');
    expect(run.stderr, describeRun(run)).toContain("crewload: unknown option '--bogus'");
    expect(run.stderr, describeRun(run)).toContain("Run 'crewload --help'");
  });

  for (const args of [['sessions', '--bogus'], ['sessions', 'extra'], ['sessions', '--json', 'extra']]) {
    it(`S4b [${args.join(' ')}] exits 2 before any child is started, names the argument and the help`, () => {
      const run = runCli(binPath(), args, { stub: { stdout: '[]' } });
      expect(run.status, describeRun(run)).toBe(2);
      expect(run.stdout, describeRun(run)).toBe('');
      expect(run.stderr, describeRun(run)).toContain(`crewload: unknown option '${args[args.length - 1]}'`);
      expect(run.stderr, describeRun(run)).toContain("Run 'crewload --help'");
      expect(run.stubCalls, describeRun(run)).toEqual([]);
      expect(run.allows, describeRun(run)).toEqual([]);
      expect(run.armed, describeRun(run)).toBe(1);
    });
  }

  it('S39 a claude that is reachable through the PATH of the test process is not reachable for the CLI', () => {
    const dir = tempDir();
    const outerPath = process.env.PATH;
    try {
      writeStub(dir, join(dir, 'bin'), { stdout: '[]' });
      process.env.PATH = `${join(dir, 'bin')}:${outerPath ?? ''}`;
      const run = runCli(binPath(), ['sessions']);
      expect(run.status, describeRun(run)).toBe(1);
      expect(run.stderr, describeRun(run)).toBe('crewload: source-error-claude: not-found\n');
      expect(readStubCalls(join(dir, 'calls.jsonl')), 'the working stand-in was started').toEqual([]);
    } finally {
      if (outerPath === undefined) delete process.env.PATH;
      else process.env.PATH = outerPath;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('S40 a failed check on a run shows what the CLI said and what the guard saw', () => {
    const run = runCli(binPath(), ['--bogus']);
    expect(() => expect(run.status, describeRun(run)).toBe(0)).toThrow(/unknown option[\s\S]*guard log:/);
  });

  it('S41 the harness kills a CLI that does not finish: SIGKILL after its own time limit', () => {
    const run = runCli(binPath(), ['sessions'], { stub: { mode: 'hang' }, timeoutMs: 1500 });
    try {
      expect(run.status, describeRun(run)).toBeNull();
      expect(run.signal, describeRun(run)).toBe('SIGKILL');
      expect(run.elapsedMs, describeRun(run)).toBeLessThan(6000);
    } finally {
      const pid = run.stubCalls[0]?.pid;
      if (pid !== undefined) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          // already gone
        }
      }
    }
  });

  // N7a: the bin is the shim (it looks at the runtime and then loads dist/cli.js), not the program itself.
  it('S5 the bin target is dist/bin.js, exists and starts with the node shebang; the program it loads is there too', () => {
    const pkg = readPackage();
    expect(pkg.bin.crewload).toBe('dist/bin.js');
    const file = join(root, pkg.bin.crewload);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
    expect(existsSync(join(root, 'dist', 'cli.js'))).toBe(true);
    expect(existsSync(join(root, 'dist', 'src'))).toBe(false);
  });
  // The two flags of the notification (card N3, slice b; design §5.3 NT-1, NT-5).
  it('S3 @path:cli-help: the usage names `--no-notify`, `--test-notification` and CREWLOAD_NOTIFY', () => {
    const run = runCli(binPath(), ['--help']);
    expect(run.stdout, describeRun(run)).toContain('--no-notify');
    expect(run.stdout, describeRun(run)).toContain('--test-notification');
    expect(run.stdout, describeRun(run)).toContain('CREWLOAD_NOTIFY');
  });

  it('S3 `--no-notify` is the server too: the address is printed and the process stays', async () => {
    const server = await startServer(binPath(), { args: ['--no-notify'] });
    try {
      expect((await fetch(server.url)).status).toBe(200);
      expect(server.child.exitCode, server.stderr()).toBeNull();
    } finally {
      await server.stop();
    }
  });

  for (const args of [['--no-notify', '--bogus'], ['--bogus', '--no-notify'], ['--test-notification', '--no-notify'], ['--test-notification', 'sessions']]) {
    it(`S3 [${args.join(' ')}] is an unknown option: exit 2 and nothing is started`, () => {
      const run = runCli(binPath(), args);
      expect(run.status, describeRun(run)).toBe(2);
      expect(run.stderr, describeRun(run)).toContain('unknown option');
      expect(run.allows, describeRun(run)).toEqual([]);
      expect(run.blocks, describeRun(run)).toEqual([]);
    });
  }
});
