import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isolatedEnv, root, run, tempDir, writeTree } from './helpers.js';

// CL-CI-PARITY: the local matrix of CI. `scripts/ci-local.sh` runs the steps of the `check` job of ci.yml in the
// image of each cell of its matrix (node:22, node:24) on a clone of HEAD, and `scripts/ci-local-cell.sh` is what
// runs inside one container. Real processes on temporary repositories; the only substitutes are a `docker` that
// records its argv (the logic of the script is under test, not Docker) and, for the runner of one cell, `node` and
// `npm` that answer their version. What the substitutes cannot prove (the real image, the real npm) is the live
// run of the card (c1-*.log). The scripts are only run here, inside the `it`s, never read at the top of the file:
// before they exist every test is red by itself and the file still collects.
const OUTER = join(root, 'scripts', 'ci-local.sh');
const CELL = join(root, 'scripts', 'ci-local-cell.sh');
// The seam between the two scripts: what the outer one hands to the container and the runner requires.
const RUNNER_ENV = ['CI_LOCAL_SHA', 'CI_LOCAL_CELL'];

const CHECK_YML = [
  'name: ci',
  'on:',
  '  push:',
  '    branches: [main]',
  'jobs:',
  '  check:',
  '    runs-on: ubuntu-latest',
  '    strategy:',
  '      fail-fast: false',
  '      matrix:',
  '        node: [22, 24]',
  '    steps:',
  '      - uses: actions/checkout@v7',
  '      - uses: actions/setup-node@v7',
  '        with:',
  '          node-version: ${{ matrix.node }}',
  '          cache: npm',
  '      - name: Install',
  '        run: npm ci',
  '      - run: npm run build',
  '      - run: npm test',
  '      - run: npm run test:net',
  '',
].join('\n');

// `docker info` and `pull` answer, `run` prints which image it was given and exits with the code asked for that cell.
const DOCKER_STUB = `#!/bin/sh
{ for a in "$@"; do printf '%s\\n' "$a"; done; echo '---'; } >> "$STUB_LOG"
case "$1" in
  info) exit 0 ;;
  pull) echo stub-pull-out; exit 0 ;;
  run)
    image=""
    for a in "$@"; do case "$a" in node:[0-9]*) image="$a" ;; esac; done
    echo "stub-run $image"
    case "$image" in
      node:22) exit "\${STUB_RUN_EXIT_22:-0}" ;;
      node:24) exit "\${STUB_RUN_EXIT_24:-0}" ;;
    esac
    exit 0 ;;
esac
exit 0
`;

let home: string;
let stubs: string;
const trees: string[] = [];

beforeAll(() => {
  home = tempDir();
  stubs = join(home, 'stubs');
  mkdirSync(stubs);
  writeFileSync(join(stubs, 'docker'), DOCKER_STUB);
  chmodSync(join(stubs, 'docker'), 0o755);
});
afterAll(() => {
  for (const dir of [home, ...trees]) rmSync(dir, { recursive: true, force: true });
});

interface Result {
  status: number | null;
  stdout: string;
  stderr: string;
}

// A script of this repository in /bin/bash (3.2 on a Mac, newer on a runner), with the isolated environment.
function sh(script: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Result {
  const result = spawnSync('/bin/bash', [script, ...args], { cwd, encoding: 'utf8', timeout: 30_000, env: { ...isolatedEnv(home), ...env } });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

const lines = (text: string): string[] => text.split('\n').filter(Boolean);

function tmp(): string {
  const dir = tempDir();
  trees.push(dir);
  return dir;
}

function git(dir: string, args: string[]): string {
  return run('git', ['-c', 'user.name=ci-parity', '-c', 'user.email=ci-parity@example.test', ...args], dir, home).stdout.trim();
}

// A repository of `commits` commits, the last one holding `ci.yml` (and nothing else, unless `files` says).
function repo(ci: string | null, commits = 1, files: Record<string, string> = {}): string {
  const dir = tmp();
  run('git', ['init', '-q', '-b', 'main'], dir, home);
  for (let i = 1; i <= commits; i++) {
    const tree: Record<string, string> = { ...files, 'note.txt': `commit ${i}\n` };
    if (ci !== null && i === commits) tree['.github/workflows/ci.yml'] = ci;
    writeTree(dir, tree);
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', `commit ${i}`]);
  }
  return dir;
}

const withStubs = (log: string, extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  PATH: `${stubs}:${process.env.PATH ?? ''}`,
  STUB_LOG: log,
  ...extra,
});

// The calls the docker stub recorded: one argv per call (the stub writes one element per line and `---` between calls).
function calls(log: string): string[][] {
  if (!existsSync(log)) return [];
  const out: string[][] = [];
  let current: string[] = [];
  for (const line of readFileSync(log, 'utf8').split('\n')) {
    if (line === '---') {
      out.push(current);
      current = [];
    } else if (line !== '' || current.length > 0) current.push(line);
  }
  return out;
}

const values = (argv: string[], flag: string): string[] => argv.flatMap((a, i) => (a === flag ? [argv[i + 1] ?? ''] : []));

describe('scripts/ci-local.sh: the steps and the cells of the workflow (L)', () => {
  it('--list: the filter keeps the steps in the order of the file, no match or a broken pattern is exit 2, --test-args reaches only npm test', () => {
    const dir = tmp();
    writeTree(dir, { '.github/workflows/ci.yml': CHECK_YML });
    const list = (...args: string[]): Result => sh(OUTER, ['--list', dir, ...args], home, withStubs(join(home, 'list-calls.log')));
    expect(lines(list().stdout)).toEqual(['npm ci', 'npm run build', 'npm test', 'npm run test:net']);
    expect(list().status).toBe(0);
    expect(lines(list('npm run build|npm ci').stdout)).toEqual(['npm ci', 'npm run build']);
    for (const bad of ['^nothing$', '(']) {
      const refused = list(bad);
      expect(refused.status, bad).toBe(2);
      expect(refused.stdout, bad).toBe('');
    }
    const key = ['--test-args', 'a.test.ts -t "x|y"'];
    expect(lines(list('^npm (run )?(ci|build|test)$', ...key).stdout)).toEqual(['npm ci', 'npm run build', 'npm test -- a.test.ts -t "x|y"']);
    expect(lines(list('npm ci|npm test', ...key).stdout)).toEqual(['npm ci', 'npm test -- a.test.ts -t "x|y"']);
    expect(lines(list('npm run test:net', ...key).stdout)).toEqual(['npm run test:net']);
    expect(calls(join(home, 'list-calls.log'))).toEqual([]);
  });

  it('refuses what it cannot run as CI does: an env key of a step, an expression in run, another action, a container, no check job', () => {
    const control = tmp();
    writeTree(control, { '.github/workflows/ci.yml': CHECK_YML });
    expect(sh(OUTER, ['--list', control], home).status).toBe(0);
    const plants: Array<[string, string, string]> = [
      ['env', '      - run: npm run build\n', '      - run: npm run build\n        env:\n          X: "1"\n'],
      ['${{', '      - run: npm run build\n', '      - run: echo "${{ matrix.node }}"\n'],
      ['actions/cache', '      - run: npm run build\n', '      - uses: actions/cache@v7\n      - run: npm run build\n'],
      ['container', '    runs-on: ubuntu-latest\n', '    runs-on: ubuntu-latest\n    container: node:22\n'],
      ['check', '  check:\n', '  build:\n'],
    ];
    for (const [word, from, to] of plants) {
      expect(CHECK_YML.split(from).length, word).toBe(2);
      const dir = tmp();
      writeTree(dir, { '.github/workflows/ci.yml': CHECK_YML.replace(from, () => to) });
      const refused = sh(OUTER, ['--list', dir], home);
      expect(refused.status, word).toBe(2);
      expect(refused.stdout, word).toBe('');
      const first = refused.stderr.split('\n')[0] ?? '';
      expect(first, word).toMatch(/^refused:/);
      expect(first, word).toContain(word);
    }
  });
});

describe('scripts/ci-local.sh: run mode (O)', () => {
  it('a pull and a run per cell in the image of the matrix, the mounts, the steps and the exit code of the cells', () => {
    const src = repo(CHECK_YML);
    const sha = git(src, ['rev-parse', 'HEAD']);
    const log = join(home, 'o1-calls.log');
    const env = withStubs(log);
    expect(spawnSync('/bin/sh', ['-c', 'command -v docker'], { encoding: 'utf8', env: { ...isolatedEnv(home), ...env } }).stdout.trim()).toBe(join(stubs, 'docker'));

    const green = sh(OUTER, [src, 'all'], home, env);
    expect(green.status).toBe(0);
    const out = lines(green.stdout);
    expect(out[0]).toBe('stub-run node:22');
    expect(out.at(-1)).toBe('exit 0');
    expect(green.stdout).not.toContain('stub-pull-out');
    const docker = calls(log).filter((c) => c[0] === 'pull' || c[0] === 'run');
    expect(docker.map((c) => `${c[0]} ${c.find((a) => /^node:\d+$/.test(a)) ?? ''}`)).toEqual(['pull node:22', 'run node:22', 'pull node:24', 'run node:24']);
    for (const cell of ['22', '24']) {
      const pull = docker.find((c) => c[0] === 'pull' && c.includes(`node:${cell}`)) ?? [];
      expect(pull).toEqual(['pull', '--platform', 'linux/amd64', '-q', `node:${cell}`]);
      const ran = docker.find((c) => c[0] === 'run' && c.includes(`node:${cell}`)) ?? [];
      expect(values(ran, '--platform')).toEqual(['linux/amd64']);
      expect(ran.filter((a) => /^node:\d+$/.test(a))).toEqual([`node:${cell}`]);
      expect(ran.filter((a) => a.includes('node:'))).toEqual([`node:${cell}`]);
      expect(new Set(values(ran, '-v'))).toEqual(
        new Set([`${realpathSync(src)}:/src:ro`, `${realpathSync(root)}/scripts/ci-local-cell.sh:/ci/cell.sh:ro`, 'crewload-npm-cache:/npm-cache']),
      );
      expect(values(ran, '-v')).toHaveLength(3);
      for (const name of RUNNER_ENV) expect(values(ran, '-e')).toContain(`${name}=${name === 'CI_LOCAL_SHA' ? sha : cell}`);
      const tail = ran.slice(ran.indexOf('/ci/cell.sh') + 1);
      expect(tail).toEqual(['npm ci', 'npm run build', 'npm test', 'npm run test:net']);
      expect(tail).toEqual(lines(sh(OUTER, ['--list', src], home).stdout));
    }

    // The filter and the key reach the container exactly as `--list` prints them (one parser, one dialect: JS only).
    const filterArgs = ['^npm (?:ci|test)$', '--test-args', 'a.test.ts -t "x|y"'];
    rmSync(log);
    expect(sh(OUTER, [src, '22', ...filterArgs], home, env).status).toBe(0);
    const ran = calls(log).find((c) => c[0] === 'run') ?? [];
    const tail = ran.slice(ran.indexOf('/ci/cell.sh') + 1);
    expect(tail).toEqual(['npm ci', 'npm test -- a.test.ts -t "x|y"']);
    expect(tail).toEqual(lines(sh(OUTER, ['--list', src, ...filterArgs], home).stdout));

    // The code of the first red cell is the code of the run, and a red cell does not stop the other one.
    rmSync(log);
    const red22 = sh(OUTER, [src, 'all'], home, withStubs(log, { STUB_RUN_EXIT_22: '3' }));
    expect(red22.status).toBe(3);
    expect(lines(red22.stdout).at(-1)).toBe('exit 3');
    expect(calls(log).filter((c) => c[0] === 'run')).toHaveLength(2);
    const red24 = sh(OUTER, [src, 'all'], home, withStubs(join(home, 'o1b-calls.log'), { STUB_RUN_EXIT_24: '5' }));
    expect(red24.status).toBe(5);
    expect(lines(red24.stdout).at(-1)).toBe('exit 5');
  });

  it('refuses before any docker call: a modified or untracked ci.yml, a source that is not a repository', () => {
    const modified = repo(CHECK_YML);
    writeFileSync(join(modified, '.github/workflows/ci.yml'), `${CHECK_YML}      - run: npm run added\n`);
    const untracked = repo(null);
    writeTree(untracked, { '.github/workflows/ci.yml': CHECK_YML });
    const bare = tmp();
    writeTree(bare, { '.github/workflows/ci.yml': CHECK_YML });
    const cases: Array<[string, string]> = [
      ['modified', modified],
      ['untracked', untracked],
      ['not a repository', bare],
    ];
    for (const [name, src] of cases) {
      const log = join(home, `o5-${name.replace(/ /g, '-')}.log`);
      const refused = sh(OUTER, [src, 'all'], home, withStubs(log));
      expect(refused.status, name).toBe(2);
      expect(calls(log), name).toEqual([]);
      if (name === 'modified') expect(refused.stderr).toContain('ci.yml');
    }
  });
});

describe('scripts/ci-local-cell.sh: the runner of one cell (K)', () => {
  it('header, shallow clone of HEAD, steps in order, the first red step stops it with its code', () => {
    const src = repo(CHECK_YML, 2);
    const sha = git(src, ['rev-parse', 'HEAD']);
    const marks = tmp();
    const bin = join(home, 'k-bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, 'node'), '#!/bin/sh\necho v99.0.0\n');
    writeFileSync(join(bin, 'npm'), '#!/bin/sh\necho 9.9.9\n');
    chmodSync(join(bin, 'node'), 0o755);
    chmodSync(join(bin, 'npm'), 0o755);
    const work = join(tmp(), 'clone');
    const steps = [`printf '%s\\n' "x|y" '$HOME' > "${marks}/1"`, 'exit 7', `touch "${marks}/3"`];
    const result = sh(CELL, steps, home, {
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      CI_LOCAL_SRC: src,
      CI_LOCAL_WORK: work,
      CI_LOCAL_SHA: sha,
      CI_LOCAL_CELL: '22',
    });
    expect(result.status).toBe(7);
    const out = lines(result.stdout);
    const arch = spawnSync('uname', ['-m'], { encoding: 'utf8' }).stdout.trim();
    expect(out.slice(0, 3)).toEqual([`clone ${sha} cell 22 arch ${arch} shallow true`, 'node v99.0.0', 'npm 9.9.9']);
    expect(out).toContain(`--- step 1/3: ${steps[0]}`);
    expect(out).toContain('--- step 2/3: exit 7');
    expect(out).toContain('red: step 2/3 (code 7)');
    expect(out.some((l) => l.startsWith('--- step 3/3'))).toBe(false);
    expect(out.at(-1)).toBe('exit 7');
    expect(readFileSync(join(marks, '1'), 'utf8')).toBe('x|y\n$HOME\n');
    expect(existsSync(join(marks, '3'))).toBe(false);
    expect(git(work, ['rev-parse', '--is-shallow-repository'])).toBe('true');
    expect(git(work, ['rev-list', '--count', 'HEAD'])).toBe('1');
    expect(git(work, ['rev-parse', 'HEAD'])).toBe(sha);
    expect(git(src, ['rev-list', '--count', 'HEAD'])).toBe('2');
  });
});
