import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readPack } from '../scripts/check-pack.mjs';
import { binPath, describeRun, guardUrl, isolatedEnv, readPackage, root, run, runCli, tempDir } from './helpers.js';
import { LOG_ENV, parseLog } from './net-log.mjs';

// Card N7a, slice A: the first line of the CLI looks at the runtime. A Node older than the engines of package.json and Windows get
// one line on stderr and exit 1, before the rest of the program is read (the program uses what an old Node cannot parse).
// A real old Node and a real Windows are not on this machine: two preloads put the two values the shim reads (process.versions.node,
// process.platform) in their place, and the real built bin runs under them. The manual log old-node.log is the run on a real old Node.
const fixture = (name: string) => join(root, 'test', 'fixtures', name);
const node20 = fixture('runtime-node20.mjs');
const win32 = fixture('runtime-win32.mjs');
// The major version the package asks for, from its own engines field (">=22" → 22), not a literal.
const MIN = Number(/\d+/.exec((readPackage().engines as { node: string }).node)?.[0]);
const OLD_NODE = (version: string) => `crewload needs Node.js ${MIN} or newer (you have ${version}). Update Node and run again.`;
const WINDOWS = 'Windows is not supported in this version. Use WSL (Windows Subsystem for Linux).';
const VERSION_LINE = new RegExp(`^${readPackage().version.replaceAll('.', '\\.')} \\(built \\d{4}-\\d{2}-\\d{2}\\)\\n$`);

describe('checkRuntime (U1)', () => {
  it('U1 the engines of package.json name a major version', () => {
    expect(MIN).toBeGreaterThanOrEqual(22);
  });
  it('U1 refuses a Node older than the engines, by the text of the card, on every platform but Windows', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    for (const version of ['20.11.0', `${MIN - 1}.99.0`, '9.11.2', '18.19.1']) {
      for (const platform of ['darwin', 'linux']) {
        expect(checkRuntime(version, platform), `${version} on ${platform}`).toEqual({ ok: false, text: OLD_NODE(version) });
      }
    }
  });
  it('U1 on Windows says so first, whatever the Node (a person who updates Node must not meet a second refusal)', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    for (const version of ['20.11.0', `${MIN}.0.0`, '24.11.1']) {
      expect(checkRuntime(version, 'win32'), version).toEqual({ ok: false, text: WINDOWS });
    }
  });
  it('U1 lets through the engines version and every newer one, on Linux, macOS and others', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    for (const version of [`${MIN}.0.0`, `${MIN}.0.0-rc.1`, '23.11.0', '24.11.1', '100.0.0']) {
      for (const platform of ['linux', 'darwin', 'freebsd']) {
        expect(checkRuntime(version, platform), `${version} on ${platform}`).toEqual({ ok: true });
      }
    }
  });
  it('U1 refuses a version it cannot read (a wrong answer must not start the program)', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    for (const version of ['', 'garbage', 'v22']) expect(checkRuntime(version, 'linux').ok, version).toBe(false);
  });
});

describe('the shim of the bin (P0-P5)', () => {
  it('P0 the two preloads change what they say they change, and nothing else (control)', () => {
    const home = tempDir();
    try {
      const probe = (preload: string, expression: string) => run(process.execPath, ['--import', pathToFileURL(preload).href, '-p', expression], root, home);
      expect(probe(node20, "process.versions.node + ' ' + process.version + ' ' + process.platform").stdout.trim()).toBe(`20.11.0 v20.11.0 ${process.platform}`);
      expect(probe(win32, "process.platform + ' ' + process.versions.node").stdout.trim()).toBe(`win32 ${process.versions.node}`);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  it('P1 @path:cli-preflight-old-node: a Node 20 gets one line on stderr and exit 1, with no output and no stack trace', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    for (const args of [[], ['--version']]) {
      const result = runCli(binPath(), args, { preload: [node20], timeoutMs: 5000 });
      const refusal = checkRuntime('20.11.0', process.platform);
      expect(refusal.ok).toBe(false);
      expect(result.status, describeRun(result)).toBe(1);
      expect(result.stdout, describeRun(result)).toBe('');
      expect(result.stderr, describeRun(result)).toBe(`${refusal.ok ? '' : refusal.text}\n`);
      // the network guard was armed and caught nothing: the shim reached nothing outside
      expect(result.armed, describeRun(result)).toBe(1);
      expect(result.blocks, describeRun(result)).toEqual([]);
    }
  });

  it('P2 @path:cli-preflight-windows: Windows gets one line about WSL and exit 1', () => {
    for (const args of [[], ['--version']]) {
      const result = runCli(binPath(), args, { preload: [win32], timeoutMs: 5000 });
      expect(result.status, describeRun(result)).toBe(1);
      expect(result.stdout, describeRun(result)).toBe('');
      expect(result.stderr, describeRun(result)).toBe(`${WINDOWS}\n`);
      expect(result.blocks, describeRun(result)).toEqual([]);
    }
  });

  it('P3 the Node of the engines itself is let through: --version prints the line of the build', () => {
    const dir = tempDir();
    try {
      const edge = join(dir, 'runtime-edge.mjs');
      writeFileSync(edge, `Object.defineProperty(process.versions, 'node', { value: '${MIN}.0.0', configurable: true });\n`);
      const result = runCli(binPath(), ['--version'], { preload: [edge], timeoutMs: 5000 });
      expect(result.status, describeRun(result)).toBe(0);
      expect(result.stdout, describeRun(result)).toMatch(VERSION_LINE);
      expect(result.stderr, describeRun(result)).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  // The shim must parse and run on a Node that cannot read the rest of the program: no static import (an ES module loads its whole
  // graph before the first line), no top-level await, none of the newer operators; and it reads only the two values the tests replace.
  it('P4 the shim and the check are written for an old parser', () => {
    for (const file of ['src/bin.ts', 'src/preflight.ts', 'dist/bin.js', 'dist/preflight.js']) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text, file).not.toMatch(/^\s*import\s+(?!\()/m);
      expect(text, file).not.toMatch(/^\s*export\s[^;]*\sfrom\s/m);
      expect(text, file).not.toMatch(/^\s*await\b/m);
      expect(text, file).not.toContain('process.env');
    }
    for (const file of ['src/bin.ts', 'src/preflight.ts']) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(text, file).not.toContain('?.');
      expect(text, file).not.toContain('??');
    }
    expect(readFileSync(join(root, 'src/bin.ts'), 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
    expect(readFileSync(join(root, 'dist/bin.js'), 'utf8').split('\n')[0]).toBe('#!/usr/bin/env node');
    // the check is a pure function: it reads nothing of the process (the shim hands it the two values)
    expect(readFileSync(join(root, 'src/preflight.ts'), 'utf8')).not.toMatch(/\bprocess\./);
  });

  // The path of a person: `npx crewload` installs the tarball, links the bin and runs the file by its shebang. The tarball of the
  // files `npm pack` would ship is installed into a prefix with a space in its name, and the linked bin is run, not dist/bin.js.
  it('P5 @path:cli-preflight-old-node: the installed package runs its linked bin, and an old Node is refused there too', async () => {
    const { checkRuntime } = await import('../src/preflight.js');
    const dir = tempDir();
    try {
      const home = join(dir, 'home');
      mkdirSync(home);
      const pack = readPack(root, isolatedEnv(dir));
      expect(pack.error).toBeUndefined();
      for (const file of pack.files ?? []) {
        mkdirSync(dirname(join(dir, 'pkg', file)), { recursive: true });
        cpSync(join(root, file), join(dir, 'pkg', file));
      }
      const packed = run('npm', ['pack', '--pack-destination', dir, '--ignore-scripts', '--foreground-scripts=false'], join(dir, 'pkg'), home, { HUSKY: '0' });
      expect(packed.status, packed.stderr).toBe(0);
      const tarball = /^(\S+\.tgz)$/m.exec(packed.stdout)?.[1] ?? '';
      expect(tarball, packed.stdout).not.toBe('');
      const prefix = join(dir, 'pre fix');
      const installed = run('npm', ['install', '-g', '--prefix', prefix, '--offline', '--ignore-scripts', '--no-audit', '--no-fund', join(dir, tarball)], dir, home, { HUSKY: '0' });
      expect(installed.status, installed.stderr).toBe(0);
      const bin = join(prefix, 'bin', 'crewload');
      const start = (imports: string[], log: string) =>
        spawnSync(bin, ['--version'], {
          encoding: 'utf8',
          timeout: 15000,
          env: { PATH: dirname(process.execPath), HOME: home, NODE_OPTIONS: [guardUrl, ...imports].map((url) => `--import=${url}`).join(' '), [LOG_ENV]: log },
        });
      const normal = start([], join(dir, 'normal.log'));
      expect(normal.status, normal.stderr).toBe(0);
      expect(normal.stdout).toMatch(VERSION_LINE);
      const old = start([pathToFileURL(node20).href], join(dir, 'old.log'));
      const refusal = checkRuntime('20.11.0', process.platform);
      expect(old.status, old.stderr).toBe(1);
      expect(old.stdout).toBe('');
      expect(old.stderr).toBe(`${refusal.ok ? '' : refusal.text}\n`);
      for (const log of ['normal.log', 'old.log']) {
        const seen = parseLog(readFileSync(join(dir, log), 'utf8'));
        expect(seen.armed, log).toBe(1);
        expect(seen.blocks, log).toEqual([]);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
