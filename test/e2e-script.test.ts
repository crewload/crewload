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
