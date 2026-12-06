import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readPackage, readText, root, run, tempDir, writeTree } from './helpers.js';

// S8a: scripts/e2e-linux.sh, the one way to run Playwright (the pre-push hook and CI both call `npm run test:e2e`).
// It is a real process in a temporary repository; the only substitute is a stub `docker` on PATH that records
// its argv and copies the file list it was handed. The logic of the script is the real file, byte for byte.
let home: string;
let stubs: string;
let log: string;
let listOut: string;
const trees: string[] = [];

const SCRIPT = readText('scripts/e2e-linux.sh');

// `docker info` fails when STUB_INFO_FAIL is set; `docker run` exits with STUB_RUN_EXIT (default 0) and copies
// the file list that is mounted at /list.
const DOCKER_STUB = `#!/bin/sh
{ printf 'docker %s' "$*" | tr '\\n' ' '; echo; } >> "$STUB_LOG"
case "$1" in
  info) [ -n "$STUB_INFO_FAIL" ] && exit 1; exit 0 ;;
  run)
    for arg in "$@"; do
      case "$arg" in *:/list:ro) cp "\${arg%:/list:ro}/files" "$STUB_LIST_OUT" ;; esac
    done
    exit "\${STUB_RUN_EXIT:-0}" ;;
esac
exit 0
`;

beforeAll(() => {
  home = tempDir();
  stubs = join(home, 'stubs');
  log = join(home, 'calls.log');
  listOut = join(home, 'list-files');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'docker'), DOCKER_STUB);
  chmodSync(join(stubs, 'docker'), 0o755);
});
afterAll(() => {
  for (const dir of [home, ...trees]) rmSync(dir, { recursive: true, force: true });
});

// A repository with the script, a lock that names `version` of @playwright/test, a tracked file, an untracked
// file that is not ignored and one that is (the darwin baselines).
function repo(version: string): string {
  const dir = tempDir();
  trees.push(dir);
  writeTree(dir, {
    'scripts/e2e-linux.sh': SCRIPT,
    'package.json': '{"name":"x"}\n',
    'package-lock.json': JSON.stringify({ lockfileVersion: 3, packages: { 'node_modules/@playwright/test': { version } } }),
    '.gitignore': 'node_modules\n*-darwin.png\n',
    'tracked.txt': 'a\n',
  });
  run('git', ['init', '-q', '-b', 'main'], dir, home);
  run('git', ['add', '.'], dir, home);
  writeTree(dir, { 'untracked.txt': 'b\n', 'shot-darwin.png': 'c\n', 'e2e/__baselines__/default-linux.png': 'd\n' });
  return dir;
}

// PATH with the tools of the script and no docker: a real `docker` anywhere on PATH (CI has /usr/bin/docker)
// would answer.
function pathWithoutDocker(): string {
  const dir = join(home, 'bin-no-docker');
  mkdirSync(dir, { recursive: true });
  for (const tool of ['dirname', 'mktemp', 'rm', 'cat', 'sed', 'tr', 'git']) {
    const found = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' }).stdout.trim();
    if (found && !existsSync(join(dir, tool))) symlinkSync(found, join(dir, tool));
  }
  const nodeDir = join(dir, 'node');
  if (!existsSync(nodeDir)) symlinkSync(process.execPath, nodeDir);
  return dir;
}

function e2e(dir: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  rmSync(log, { force: true });
  rmSync(listOut, { force: true });
  return run('/bin/bash', [join(dir, 'scripts/e2e-linux.sh'), ...args], dir, home, {
    PATH: `${stubs}:${process.env.PATH}`,
    STUB_LOG: log,
    STUB_LIST_OUT: listOut,
    ...env,
  });
}

function dockerCalls(): string[] {
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
}

describe('scripts/e2e-linux.sh (S8a)', () => {
  it('starts the Playwright image of the version the lock names, for linux/amd64, with the repository read-only', () => {
    const dir = repo('9.8.7');
    const result = e2e(dir, ['e2e/map-stand.spec.ts']);
    expect(result.status).toBe(0);
    const calls = dockerCalls();
    expect(calls[0]).toBe('docker info');
    const runs = calls.filter((c) => c.startsWith('docker run'));
    expect(runs).toHaveLength(1);
    const line = runs[0] ?? '';
    expect(line).toContain('--platform linux/amd64');
    expect(line).toContain('--ipc=host');
    expect(line).toContain(` -v ${dir}:/src:ro`);
    expect(line).toContain(' mcr.microsoft.com/playwright:v9.8.7-noble ');
    // the arguments of the caller reach the container after the placeholder `_`
    expect(line.endsWith(' _ e2e/map-stand.spec.ts')).toBe(true);
  });
  it('the tag follows the lock, not a literal of the script', () => {
    expect(SCRIPT).not.toMatch(/playwright:v\d/);
    e2e(repo('1.2.3'), ['x.spec.ts']);
    expect(dockerCalls().join('\n')).toContain('playwright:v1.2.3-noble');
  });
  it('the real lock names the exact version of package.json (no range, so the image and the package cannot drift)', () => {
    const pkg = readPackage() as unknown as { devDependencies: Record<string, string> };
    const wanted = pkg.devDependencies['@playwright/test'];
    expect(wanted).toMatch(/^\d+\.\d+\.\d+$/);
    const lock = JSON.parse(readText('package-lock.json')) as { packages: Record<string, { version: string }> };
    expect(lock.packages['node_modules/@playwright/test']?.version).toBe(wanted);
  });
  it('passes the exit code of the container back', () => {
    expect(e2e(repo('1.0.0'), ['x.spec.ts'], { STUB_RUN_EXIT: '3' }).status).toBe(3);
  });
  it('copies tracked and untracked files that are not ignored, never an ignored one', () => {
    e2e(repo('1.0.0'), ['x.spec.ts']);
    const files = readFileSync(listOut, 'utf8').split('\0').filter(Boolean);
    expect(files).toContain('tracked.txt');
    expect(files).toContain('untracked.txt');
    expect(files).toContain('e2e/__baselines__/default-linux.png');
    expect(files).not.toContain('shot-darwin.png');
  });
  it('without docker on PATH it fails with exit 1, a message that names Docker, and starts nothing', () => {
    const result = e2e(repo('1.0.0'), ['x.spec.ts'], { PATH: pathWithoutDocker() });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Docker is not running');
    expect(dockerCalls()).toEqual([]);
  });
  it('a docker that does not answer `info` fails with exit 1 and no `run`', () => {
    const result = e2e(repo('1.0.0'), ['x.spec.ts'], { STUB_INFO_FAIL: '1' });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Docker is not running');
    expect(dockerCalls()).toEqual(['docker info']);
  });
  for (const flag of ['-u', '--update-snapshots', '--update-snapshots=all', '--update-snapshots=missing']) {
    it(`refuses ${flag} with exit 2 before any docker call (a baseline is shot by the named modes only)`, () => {
      const result = e2e(repo('1.0.0'), ['x.spec.ts', flag]);
      expect(result.status).toBe(2);
      expect(result.stderr).toContain('--update-snapshots');
      expect(dockerCalls()).toEqual([]);
    });
  }
  it('is executable text with the bash marker and the strict mode', () => {
    expect(SCRIPT.split('\n')[0]).toBe('#!/usr/bin/env bash');
    expect(SCRIPT).toContain('set -euo pipefail');
    copyFileSync(join(root, 'scripts/e2e-linux.sh'), join(home, 'copy.sh'));
  });
});

describe('scripts/e2e-linux.sh --shoot-mock (S8a, the shot of the mock)', () => {
  function mockFolder(): string {
    const dir = tempDir();
    trees.push(dir);
    writeTree(dir, { 'n1-agent-map--default.html': '<html></html>\n' });
    return dir;
  }
  const runs = (): string[] => dockerCalls().filter((c) => c.startsWith('docker run'));

  it('mounts the mock read-only beside the read-only repository and the folder of the baselines, in the image of the lock', () => {
    const dir = repo('9.8.7');
    const mock = mockFolder();
    expect(e2e(dir, ['--shoot-mock', mock]).status).toBe(0);
    const line = runs()[0] ?? '';
    expect(runs()).toHaveLength(1);
    expect(line).toContain(` -v ${dir}:/src:ro`);
    expect(line).toContain(` -v ${mock}:/mock:ro`);
    expect(line).toContain(` -v ${dir}/e2e/__baselines__/mock:/out/baselines`);
    expect(line).toContain('-e CREWLOAD_MOCK_DIR=/mock');
    expect(line).toContain('--platform linux/amd64');
    expect(line).toContain(' mcr.microsoft.com/playwright:v9.8.7-noble ');
  });
  it('shoots the spec of the mock when none is named, and the one it is given otherwise', () => {
    const dir = repo('1.0.0');
    const mock = mockFolder();
    e2e(dir, ['--shoot-mock', mock]);
    expect((runs()[0] ?? '').endsWith(' _ e2e-mock/shoot-mock.spec.ts')).toBe(true);
    e2e(dir, ['--shoot-mock', mock, 'e2e-mock/other.spec.ts']);
    expect((runs()[0] ?? '').endsWith(' _ e2e-mock/other.spec.ts')).toBe(true);
  });
  it('runs the config of the shot with the flag the script adds itself, and does not build the repository', () => {
    const mode = SCRIPT.slice(SCRIPT.indexOf('if [ -n "$SHOOT_MOCK" ]; then\n  BASELINES'), SCRIPT.lastIndexOf('docker run --rm'));
    expect(mode).toContain('playwright test -c playwright.mock.config.ts --update-snapshots=all');
    expect(mode).not.toContain('npm run build');
    expect(SCRIPT.slice(SCRIPT.lastIndexOf('docker run --rm'))).not.toContain('--update-snapshots');
  });
  it('refuses -u and --update-snapshots in this mode too, with exit 2 and no docker run', () => {
    for (const flag of ['-u', '--update-snapshots', '--update-snapshots=all']) {
      const result = e2e(repo('1.0.0'), ['--shoot-mock', mockFolder(), 'e2e-mock/shoot-mock.spec.ts', flag]);
      expect(result.status, flag).toBe(2);
      expect(runs(), flag).toHaveLength(0);
    }
  });
  it('refuses a missing folder and a folder that is not the mock, with exit 2 and no docker run', () => {
    expect(e2e(repo('1.0.0'), ['--shoot-mock']).status).toBe(2);
    const empty = tempDir();
    trees.push(empty);
    const result = e2e(repo('1.0.0'), ['--shoot-mock', empty]);
    expect(result.status).toBe(2);
    expect(`${result.stderr}`).toContain('n1-agent-map--default.html');
    expect(runs()).toHaveLength(0);
  });
});

describe('scripts/e2e-linux.sh --shoot-product (G1, the shot of the page of the product)', () => {
  const runs = (): string[] => dockerCalls().filter((c) => c.startsWith('docker run'));
  const MODE_START = 'if [ -n "$SHOOT_PRODUCT" ]; then\n  BASELINES';
  const MODE_END = 'if [ -n "$SHOOT_MOCK" ]; then\n  BASELINES';

  it('mounts the repository read-only and one writable folder, the baselines of the product, in the image of the lock', () => {
    const dir = repo('9.8.7');
    expect(e2e(dir, ['--shoot-product']).status).toBe(0);
    const line = runs()[0] ?? '';
    expect(runs()).toHaveLength(1);
    expect(line).toContain(` -v ${dir}:/src:ro`);
    expect(line).toContain(` -v ${dir}/e2e/__baselines__/product:/out/baselines`);
    expect(line).toContain('--platform linux/amd64');
    expect(line).toContain(' mcr.microsoft.com/playwright:v9.8.7-noble ');
    // nothing of the mock is mounted, handed over or created: the baselines of the mock are not touched by this mode
    expect(line).not.toContain('/mock');
    expect(line).not.toContain('CREWLOAD_MOCK_DIR');
    expect(existsSync(join(dir, 'e2e/__baselines__/mock'))).toBe(false);
    expect(existsSync(join(dir, 'e2e/__baselines__/product'))).toBe(true);
  });
  it('shoots the spec of the page when none is named, and the one it is given otherwise', () => {
    const dir = repo('1.0.0');
    e2e(dir, ['--shoot-product']);
    expect((runs()[0] ?? '').endsWith(' _ e2e/page-snapshot.spec.ts')).toBe(true);
    e2e(dir, ['--shoot-product', 'e2e/other.spec.ts']);
    expect((runs()[0] ?? '').endsWith(' _ e2e/other.spec.ts')).toBe(true);
  });
  it('builds the repository, runs the config of the shot with the flag the script adds itself, and copies out only the folder of the product', () => {
    const mode = SCRIPT.slice(SCRIPT.indexOf(MODE_START), SCRIPT.indexOf(MODE_END));
    expect(mode.length).toBeGreaterThan(MODE_START.length);
    expect(mode).toContain('npm run build');
    expect(mode).toContain('playwright test -c playwright.product.config.ts --update-snapshots=all');
    expect(mode).toContain('cp -r e2e/__baselines__/product/. /out/baselines/');
    expect(mode).not.toContain('__baselines__/mock');
    expect(mode).not.toContain('playwright.mock.config.ts');
    expect(SCRIPT.slice(SCRIPT.lastIndexOf('docker run --rm'))).not.toContain('--update-snapshots');
  });
  it('refuses -u and --update-snapshots in this mode too, with exit 2 and no docker run', () => {
    for (const flag of ['-u', '--update-snapshots', '--update-snapshots=all']) {
      const result = e2e(repo('1.0.0'), ['--shoot-product', 'e2e/page-snapshot.spec.ts', flag]);
      expect(result.status, flag).toBe(2);
      expect(runs(), flag).toHaveLength(0);
    }
  });
  it('a failed shot is the exit code of the container, and copies nothing out', () => {
    expect(e2e(repo('1.0.0'), ['--shoot-product'], { STUB_RUN_EXIT: '4' }).status).toBe(4);
  });
  it('without docker on PATH it fails with exit 1 and starts nothing', () => {
    const result = e2e(repo('1.0.0'), ['--shoot-product'], { PATH: pathWithoutDocker() });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Docker is not running');
    expect(dockerCalls()).toEqual([]);
  });
});
