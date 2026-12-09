import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import config from '../vitest.config.js';
import { isolatedEnv, readPackage, readText, root, tempDir, writeTree } from './helpers.js';

// F5: the repository as a whole: CI equals the local matrix, the right files are tracked and the wrong
// ones are not, nothing private is in the public history, the texts and fields are filled in.
// These read the git index, so they are green only after the files are added (design section 8, step 6).
const CONTRACT = ['build', 'test', 'test:net', 'test:e2e', 'lint', 'typecheck', 'check:invariants', 'check:pack', 'check:paths'];

// Read-only git on the real repository with the environment as git gave it (inside the pre-commit hook
// that is the index of the commit being made).
function git(args: string[]): { status: number | null; stdout: string } {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout ?? '' };
}

const tracked = (): string[] => git(['ls-files']).stdout.split('\n').filter(Boolean);

// The `npm ...` commands of a text, comment lines dropped, as names (`test` for `npm test`).
function npmNames(text: string): string[] {
  const names: string[] = [];
  for (const line of text.split('\n')) {
    const stripped = line.trim().replace(/^- run:\s*/, '');
    if (stripped.startsWith('#')) continue;
    const name = /^npm (?:run )?([\w:-]+)/.exec(stripped)?.[1];
    if (name && name !== 'ci') names.push(name);
  }
  return names;
}

interface Job {
  'runs-on': string;
  'timeout-minutes'?: number;
  strategy?: { matrix: { node: number[] } };
  steps: Record<string, unknown>[];
  [key: string]: unknown;
}
interface Workflow {
  on: { push: { branches: string[] }; pull_request: { branches: string[] } };
  concurrency: Record<string, unknown>;
  jobs: Record<string, Job>;
}

// A step may not be skipped or allowed to fail, with one exception that cannot hide a red run: collecting
// the Playwright results of a failed job (an `upload-artifact` step with `if: failure()` and no `run`).
function mayBeConditional(step: Record<string, unknown>): boolean {
  return typeof step.uses === 'string' && /^actions\/upload-artifact@/.test(step.uses) && step.if === 'failure()' && !('run' in step);
}
function skippable(step: Record<string, unknown>): boolean {
  if ('continue-on-error' in step) return true;
  return 'if' in step && !mayBeConditional(step);
}

describe('ci.yml equals the local matrix (S16)', () => {
  const workflow = parse(readText('.github/workflows/ci.yml')) as Workflow;
  const jobs = Object.values(workflow.jobs);
  const job = workflow.jobs.check as Job;
  const steps = job.steps;
  const allSteps = jobs.flatMap((j) => j.steps);

  it('runs on push and pull request to main only, and cancels superseded runs', () => {
    expect(workflow.on.push.branches).toEqual(['main']);
    expect(workflow.on.pull_request.branches).toEqual(['main']);
    expect(workflow.concurrency['cancel-in-progress']).toBe(true);
  });
  it('the check job runs on Node 22 and 24 after `npm ci`', () => {
    expect(job.strategy?.matrix.node).toEqual([22, 24]);
    expect(steps.some((s) => s.run === 'npm ci')).toBe(true);
  });
  // GitHub forces the actions built for Node 20 onto Node 24 and warns in every job. The floor of each action
  // is the first release on Node 24 (the invariant); which release above it the file names is a choice, so
  // the exact tag is not read here. The two keys after the floors are what make the matrix cells real: the
  // runner installs the Node the cell names, on the image the local matrix copies.
  it('the actions of the workflow are on a Node 24 release, and the check job follows the matrix on Ubuntu', () => {
    const floors: Record<string, number> = { 'actions/checkout': 5, 'actions/setup-node': 5, 'actions/upload-artifact': 6 };
    const problems: string[] = [];
    for (const [jobName, j] of Object.entries(workflow.jobs)) {
      for (const step of j.steps) {
        if (typeof step.uses !== 'string') continue;
        const [action = '', ref = ''] = step.uses.split('@');
        const floor = floors[action];
        if (floor === undefined) {
          problems.push(`${jobName}: ${step.uses} is not one of ${Object.keys(floors).join(', ')}`);
          continue;
        }
        const major = /^v(\d+)(?:\.\d+){0,2}$/.exec(ref)?.[1];
        if (major === undefined) problems.push(`${jobName}: ${step.uses} is not a release tag`);
        else if (Number(major) < floor) problems.push(`${jobName}: ${step.uses} is below v${floor}`);
      }
    }
    if (!String(job['runs-on']).startsWith('ubuntu')) problems.push(`check: runs-on is ${String(job['runs-on'])}, not ubuntu`);
    const setup = steps.find((s) => typeof s.uses === 'string' && s.uses.startsWith('actions/setup-node@'));
    const nodeVersion = (setup?.with as { 'node-version'?: unknown } | undefined)?.['node-version'];
    if (nodeVersion !== '${{ matrix.node }}') problems.push(`check: setup-node node-version is ${String(nodeVersion)}, not the matrix`);
    expect(problems).toEqual([]);
  });
  it('no step of any job can pass by being skipped or allowed to fail, and no job either', () => {
    for (const step of allSteps) expect(skippable(step), JSON.stringify(step)).toBe(false);
    for (const j of jobs) {
      expect(j).not.toHaveProperty('continue-on-error');
      expect(j).not.toHaveProperty('if');
    }
  });
  it('the one conditional step allowed is the collection of the results of a failed run (S8b)', () => {
    const upload = { uses: 'actions/upload-artifact@v7', if: 'failure()', with: { path: 'test-results/linux' } };
    expect(skippable(upload)).toBe(false);
    expect(skippable({ ...upload, if: 'always()' })).toBe(true);
    expect(skippable({ ...upload, if: 'success()' })).toBe(true);
    expect(skippable({ ...upload, 'continue-on-error': true })).toBe(true);
    expect(skippable({ ...upload, run: 'npm run test:e2e' })).toBe(true);
    expect(skippable({ uses: 'actions/checkout@v7', if: 'failure()' })).toBe(true);
    expect(skippable({ run: 'npm run test:e2e', if: 'failure()' })).toBe(true);
    expect(skippable({ run: 'npm run test:e2e' })).toBe(false);
  });
  it('the set of commands of the workflow (every job) equals the set of the pre-push hook, and holds the nine of the contract', () => {
    const inCi = new Set(allSteps.map((s) => (typeof s.run === 'string' ? npmNames(s.run) : [])).flat());
    const inHook = new Set(npmNames(readText('.husky/pre-push')));
    expect([...inCi].sort()).toEqual([...inHook].sort());
    for (const name of CONTRACT) expect(inCi.has(name)).toBe(true);
    const scripts = Object.keys(readPackage().scripts as Record<string, string>);
    for (const name of inCi) expect(scripts).toContain(name);
  });
  it('the e2e job runs the suite of the Linux image on Ubuntu, with a timeout, in a job of its own (S8b)', () => {
    const e2e = workflow.jobs.e2e as Job;
    expect(e2e).toBeDefined();
    expect(e2e['runs-on']).toBe('ubuntu-latest');
    expect(e2e['timeout-minutes']).toBeGreaterThan(0);
    expect(e2e['timeout-minutes']).toBeLessThanOrEqual(30);
    expect(e2e.steps.filter((s) => s.run === 'npm run test:e2e')).toHaveLength(1);
    expect(steps.some((s) => typeof s.run === 'string' && npmNames(s.run).includes('test:e2e'))).toBe(false);
    const upload = e2e.steps.filter((s) => typeof s.uses === 'string' && s.uses.startsWith('actions/upload-artifact@'));
    expect(upload).toHaveLength(1);
    expect((upload[0]?.with as { path: string }).path).toBe('test-results/linux');
  });
  // CL-CI-PARITY: scripts/ci-local.sh reads the steps and the cells of the check job from the workflow (it has no list
  // of its own). The script is only run here, inside the `it`s: before it exists these two are red, the file collects.
  const localScript = (args: string[], cwd: string, home: string) => {
    const result = spawnSync('/bin/bash', [join(root, 'scripts', 'ci-local.sh'), ...args], { cwd, encoding: 'utf8', timeout: 30_000, env: isolatedEnv(home) });
    return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
  };
  it('scripts/ci-local.sh lists the run steps of the check job and the cells of its matrix, as the workflow and the hook have them', () => {
    const home = tempDir();
    try {
      const own = steps.flatMap((s) => (typeof s.run === 'string' ? [s.run] : []));
      const listed = localScript(['--list', root], root, home);
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout.split('\n').filter(Boolean)).toEqual(own);
      expect(own[0]).toBe('npm ci');
      const withoutE2e = (names: string[]) => names.filter((n) => n !== 'test:e2e').sort();
      const names = npmNames(own.join('\n'));
      for (const name of CONTRACT.filter((n) => n !== 'test:e2e')) expect(names).toContain(name);
      expect(withoutE2e([...new Set(names)])).toEqual(withoutE2e([...new Set(npmNames(readText('.husky/pre-push')))]));
      const cells = localScript(['--cells', root], root, home);
      expect(cells.status, cells.stderr).toBe(0);
      expect(cells.stdout.split('\n').filter(Boolean)).toEqual((job.strategy?.matrix.node ?? []).map(String));
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it('scripts/ci-local.sh takes the steps and the cells from the workflow it is given, not from a list of its own (planted)', () => {
    const home = tempDir();
    const dir = tempDir();
    try {
      writeTree(dir, {
        '.github/workflows/ci.yml': [
          'name: planted',
          'on:',
          '  push:',
          '    branches: [main]',
          'jobs:',
          '  docs:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - run: npm run decoy-first',
          '  check-docs:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - run: npm run decoy-mask',
          '  check:',
          '    runs-on: ubuntu-latest',
          '    strategy:',
          '      matrix:',
          '        node: [22, 24, 26]',
          '    steps:',
          '      - uses: actions/checkout@v7',
          '      - uses: actions/setup-node@v7',
          '        with:',
          '          node-version: ${{ matrix.node }}',
          '      - run: npm ci',
          '      - run: npm run planted-a',
          '      - run: npm run lint:planted',
          '      - run: npm test',
          '  e2e:',
          '    runs-on: ubuntu-latest',
          '    steps:',
          '      - run: npm run test:e2e',
          '',
        ].join('\n'),
      });
      const listed = localScript(['--list', dir], dir, home);
      expect(listed.status, listed.stderr).toBe(0);
      expect(listed.stdout.split('\n').filter(Boolean)).toEqual(['npm ci', 'npm run planted-a', 'npm run lint:planted', 'npm test']);
      const cells = localScript(['--cells', dir], dir, home);
      expect(cells.status, cells.stderr).toBe(0);
      expect(cells.stdout.split('\n').filter(Boolean)).toEqual(['22', '24', '26']);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('a commented-out step is not counted (the helper reads the YAML text without comment lines)', () => {
    expect(npmNames('# - run: npm run check:pack\n- run: npm run lint\n')).toEqual(['lint']);
  });
});

describe('manifest (S17)', () => {
  it('tracks the files the contour stands on', () => {
    const files = tracked();
    for (const must of [
      '.husky/pre-commit',
      '.husky/pre-push',
      '.github/workflows/ci.yml',
      '.github/ISSUE_TEMPLATE/new-agent.yml',
      'docs/e2e-paths.catalogue.json',
      'scripts/check-invariants.mjs',
      'scripts/check-pack.mjs',
      'scripts/check-path-coverage.mjs',
      // N7a: the build starts from nothing and stamps the day of the build; the stub of the stamp is in src/.
      'scripts/clean.mjs',
      'scripts/stamp-build.mjs',
      'src/build-info.ts',
      'scripts/e2e-linux.sh',
      // CL-CI-PARITY: the local matrix of CI (the three scripts and their test).
      'scripts/ci-local.sh',
      'scripts/ci-local-cell.sh',
      'scripts/ci-steps.mjs',
      'test/ci-local.test.ts',
      'scripts/serve-stand.mjs',
      'playwright.config.ts',
      'e2e/map-stand.spec.ts',
      'packages/map/harness/build.mjs',
      'packages/kit/fonts/OFL.txt',
      'packages/kit/fonts/PROVENANCE.json',
      'packages/kit/package.json',
      'packages/kit/tsconfig.json',
      'packages/kit/tsconfig.build.json',
      'packages/kit/src/index.ts',
      'packages/kit/tokens/tokens.css',
      'packages/kit/tokens/PROVENANCE.json',
      'packages/kit/styles/reset.css',
      'packages/kit/styles/reset.PROVENANCE.json',
      'packages/kit/styles/base.css',
      'packages/kit/styles/base.PROVENANCE.json',
      'packages/kit/theme.js',
      'scripts/build-kit-specimen.mjs',
      'e2e/kit-specimen.spec.ts',
      'test/e2e-script.test.ts',
      'test/net-guard.mjs',
      'package-lock.json',
      'LICENSE',
      'SECURITY.md',
      // N7: the history of the releases, the same text for GitHub and for a reader of the repository.
      'CHANGELOG.md',
      // N7 (slice B): the picture of the map the README shows.
      'docs/map.png',
      // N7 (slice C): the sentence of the purpose, kept beside the README it must stand in (test/readme.test.ts, R1).
      'docs/purpose.txt',
    ]) {
      expect(files, must).toContain(must);
    }
    expect(files.some((f) => /^test\/mutants\/.+\.patch$/.test(f))).toBe(true);
  });
  it('tracks nothing of the build, the dependencies, the secrets or the logs', () => {
    for (const file of tracked()) {
      expect(file).not.toMatch(/^(dist|node_modules|coverage)\//);
      expect(file).not.toMatch(/(^|\/)\.env/);
      expect(file).not.toMatch(/\.log$/);
    }
  });
  it('builds and type-checks the screen kit, and ignores its built pages (G4)', () => {
    const scripts = readPackage().scripts as Record<string, string>;
    expect(scripts.build).toContain('build:kit');
    // D4: the strings of the sheets are made from the files of the kit in the kit's own build, so the web gets the same copy.
    expect((scripts['build:kit'] ?? '').split(' && ')).toEqual(['tsc -p packages/kit/tsconfig.build.json', 'node scripts/build-kit-sheets.mjs', 'node scripts/build-kit-specimen.mjs']);
    expect(scripts.typecheck).toContain('packages/kit/tsconfig.json');
    // D16: the modules are built first, `src/` is built next, and the copy of the module builds comes last; a clean clone type-checks
    // only after the modules are built (their .d.ts are what `#kit` and `#map` point TypeScript at).
    // N7a: everything built is removed before (a renamed file leaves nothing behind) and the day of the build is stamped after.
    const steps = (scripts.build ?? '').split(' && ');
    expect(steps).toEqual([
      'node scripts/clean.mjs',
      'npm run build:map',
      'npm run build:kit',
      'tsc -p tsconfig.build.json',
      'node scripts/copy-modules.mjs',
      'node scripts/stamp-build.mjs',
    ]);
    expect(scripts.pretypecheck).toBe('npm run build:map && npm run build:kit');
    expect(readPackage().imports).toEqual({
      '#kit': { types: './packages/kit/dist/index.d.ts', default: './dist/kit/index.js' },
      '#kit/sheets': { types: './packages/kit/dist/sheets.d.ts', default: './dist/kit/sheets.js' },
      '#map': { types: './packages/map/dist/index.d.ts', default: './dist/map/index.js' },
    });
    expect(git(['check-ignore', '-q', 'packages/kit/harness/out/specimen.html']).status).toBe(0);
    for (const path of ['packages/kit/src/index.ts', 'packages/kit/package.json', 'packages/kit/tokens/tokens.css', 'packages/kit/styles/reset.css']) {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(git(['check-ignore', '-q', path]).status, path).toBe(1);
    }
  });
  it('names, on every path that touches the stand, what the stand reads from the screen kit (G8)', () => {
    const rows = JSON.parse(readFileSync(join(root, 'docs/e2e-paths.catalogue.json'), 'utf8')) as { id: string; touches: string[] }[];
    const stand = rows.filter((row) => row.touches.includes('packages/map/harness/*'));
    expect(stand.length).toBeGreaterThan(10);
    const kit = ['packages/kit/tokens/*', 'packages/kit/fonts/*', 'packages/kit/styles/reset.css'];
    expect(stand.filter((row) => !kit.every((path) => row.touches.includes(path))).map((row) => row.id)).toEqual([]);
  });
  it('ignores the same things (a patch under test/mutants is not swallowed by .gitignore)', () => {
    for (const path of ['dist/cli.js', 'node_modules/x/index.js', '.env', '.env.local', 'x.log']) {
      expect(git(['check-ignore', '-q', path]).status, path).toBe(0);
    }
    expect(git(['check-ignore', '-q', 'test/mutants/net-fetch.patch']).status).toBe(1);
  });
  it('ignores the darwin baselines and the Playwright results, never a linux baseline (the image shoots only linux)', () => {
    for (const path of ['e2e/__baselines__/default-darwin.png', 'packages/map/e2e/mock/a-darwin.png', 'test-results/linux/a/trace.zip', 'playwright-report/index.html']) {
      expect(git(['check-ignore', '-q', path]).status, path).toBe(0);
    }
    for (const path of ['e2e/__baselines__/default-linux.png', 'e2e/__baselines__/mock/default-dark-1440-linux.png']) {
      expect(git(['check-ignore', '-q', path]).status, path).toBe(1);
    }
  });
  it('ignores the pages the stand builds, never the fonts it builds them from', () => {
    expect(git(['check-ignore', '-q', 'packages/map/harness/out/fonts.html']).status).toBe(0);
    expect(git(['check-ignore', '-q', 'packages/map/harness/out/manifest.json']).status).toBe(0);
    for (const path of ['packages/kit/fonts/montserrat-latin.woff2', 'packages/kit/fonts/fonts.css', 'packages/map/harness/build.mjs']) {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(git(['check-ignore', '-q', path]).status, path).toBe(1);
    }
  });
});

describe('public hygiene (S18)', () => {
  // The words of a private setup. Built from pieces: this file must not contain them whole.
  const forbidden = ['/Us' + 'ers/', '~/Pro' + 'jects', 'isaev' + 'ski', '@gma' + 'il.', 'webappski' + '-ops', '.cla' + 'ude/'];
  const attribution = ['co-authored' + '-by', '\u{1F916}'];
  // The one public path the page names (founder 08.12, header tip): the vendor's folder, never a path under it.
  const vendorFolder = '~/.cla' + 'ude/projects';
  const scrub = (text: string): string => text.replace(new RegExp(vendorFolder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w/.-])', 'g'), '');
  const hits = (text: string, words: string[]): string[] => words.filter((w) => text.toLowerCase().includes(w.toLowerCase()));

  it('the finder sees each planted word (positive control)', () => {
    for (const word of [...forbidden, ...attribution]) {
      expect(hits(`a ${word} b`, [...forbidden, ...attribution]), word).toEqual([word]);
    }
  });
  it('only the vendor folder itself passes (positive control)', () => {
    expect(hits(scrub(`<code>${vendorFolder}</code>`), forbidden)).toEqual([]);
    const claude = '.cla' + 'ude/';
    for (const text of [
      `${claude}agents/x.md`,
      `~/${claude}settings.local.json`,
      `~/${claude}settings.json`,
      `${vendorFolder}/-home-u-repo/a.jsonl`,
      `<code>${vendorFolder}</code> and ${claude}skills/x/SKILL.md`,
    ]) {
      expect(hits(scrub(text), forbidden), text).toEqual([claude]);
    }
  });
  it('no tracked file names a private path, address or workspace', () => {
    expect(tracked().length, 'the index is empty: git add first').toBeGreaterThan(0);
    for (const file of tracked()) {
      if (file === 'test/repo.test.ts' || file === 'package-lock.json') continue;
      const path = join(root, file);
      if (!existsSync(path)) continue;
      expect(hits(scrub(readFileSync(path, 'utf8')), forbidden), file).toEqual([]);
    }
  });
  // P-1 (code review, round 1): the comments of src/ went into dist/ with the code, and the package is frozen when it is published. The words of the
  // workspace (who decided, which hand-over file) and Cyrillic stay out of the sources, and no comment of src/ is built into dist/.
  // `dist/kit` and `dist/map` are the byte copies of the module builds (scripts/copy-modules.mjs): they are looked at for the words, not for comments.
  const workspace = [/\bfounder\b/i, /\bdirector\b/i, /\bhandoff\b/i, /team-radar/i, /[\u0400-\u04FF]/];
  const found = (text: string): string[] => workspace.filter((re) => re.test(text)).map((re) => String(re));
  const filesUnder = (dir: string, ext: string): string[] => readdirSync(join(root, dir), { recursive: true }).map(String).filter((f) => f.endsWith(ext)).sort().map((f) => join(dir, f));
  const commentLines = (text: string): string[] => text.split('\n').slice(1).filter((line) => /^\s*(\/\/|\/\*|\*)/.test(line));
  it('the finder sees each word of the workspace and Cyrillic, and a comment line (positive control)', () => {
    for (const text of ['the Founder said', 'a director', 'see HANDOFF', 'team-radar-mocks', 'Решения']) expect(found(text), text).toHaveLength(1);
    expect(found('a directory of folders'), 'a word that only starts like one').toEqual([]);
    expect(commentLines('#!/usr/bin/env node\n// a comment\n  /* two */\ncode();')).toEqual(['// a comment', '  /* two */']);
  });
  it('no source of src/ names a word of the workspace or writes Cyrillic (P-1)', () => {
    const sources = filesUnder('src', '.ts');
    expect(sources.length, 'the sources are found').toBeGreaterThan(10);
    for (const file of sources) expect(found(readText(file)), file).toEqual([]);
  });
  it('the built dist/ names no word of the workspace, and no comment of src/ is built into it (P-1)', () => {
    const built = filesUnder('dist', '.js');
    expect(built.length, 'the build is there').toBeGreaterThan(10);
    for (const file of built) expect(found(readText(file)), file).toEqual([]);
    for (const file of built.filter((f) => !f.startsWith(join('dist', 'kit')) && !f.startsWith(join('dist', 'map')))) expect(commentLines(readText(file)), file).toEqual([]);
  });
  it('the history has no attribution lines and only the project address (an empty history is fine)', () => {
    if (git(['rev-parse', '--verify', '-q', 'HEAD']).status !== 0) return;
    const log = git(['log', '--format=%B%x00%ae%x00%ce']).stdout;
    expect(hits(log, attribution)).toEqual([]);
    const addresses = new Set(
      log
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => /^[^\s@]+@[^\s@]+$/.test(l)),
    );
    for (const address of addresses) expect(address).toBe('info@webappski.com');
  });
  it('CLAUDE.md stays short', () => {
    expect(readText('CLAUDE.md').trimEnd().split('\n').length).toBeLessThanOrEqual(40);
  });
});

describe('texts and fields (S19)', () => {
  it('LICENSE is a filled-in MIT text', () => {
    const lines = readText('LICENSE').split('\n');
    expect(lines[0]).toBe('MIT License');
    expect(lines[2]).toMatch(/^Copyright \(c\) 20\d\d \S/);
    expect(readText('LICENSE')).not.toMatch(/[[<]/);
  });
  it('SECURITY.md names an address to write to', () => {
    expect(readText('SECURITY.md')).toMatch(/[\w.+-]+@[\w-]+\.[\w.-]+/);
  });
  it('the issue template is a valid form that asks for three requests, not for votes', () => {
    const form = parse(readText('.github/ISSUE_TEMPLATE/new-agent.yml')) as { name: string; description: string; body: { type: string; attributes: { value?: string } }[] };
    expect(form.name).toBeTruthy();
    expect(form.description).toBeTruthy();
    expect(Array.isArray(form.body) && form.body.length > 0).toBe(true);
    const note = form.body.find((b) => b.type === 'markdown')?.attributes.value ?? '';
    expect(note).toMatch(/three or more|at least three|3/i);
    expect(note.toLowerCase()).toContain('request');
  });
  it('package.json carries the fields the contour reads', () => {
    const pkg = readPackage() as unknown as { private?: boolean; type: string; license: string; engines: unknown; files: string[]; scripts: Record<string, string> };
    // the commit "chore: ready to publish 0.1.0" took the key away: npm refuses to publish a package that has it, and an agent never publishes
    expect(pkg).not.toHaveProperty('private');
    expect(pkg.type).toBe('module');
    expect(pkg.license).toBe('MIT');
    expect(pkg.engines).toEqual({ node: '>=22' });
    expect(pkg.files).toEqual(['dist', 'README.md', 'LICENSE', 'SECURITY.md']);
    const scripts = Object.keys(pkg.scripts);
    for (const name of [...CONTRACT, 'prepare']) expect(scripts, name).toContain(name);
    for (const name of ['preinstall', 'install', 'postinstall']) expect(scripts).not.toContain(name);
  });
  it('package.json names the issue form of the repository, where "Report this" will lead (D12)', () => {
    expect((readPackage() as unknown as { bugs?: unknown }).bugs).toEqual({ url: 'https://github.com/crewload/crewload/issues' });
  });
});

// N4 (S8g): the tests of the map module live in packages/map/test; Vitest has to reach them.
describe('the tests of the map module are in the run (S8g)', () => {
  it('the include of the config names packages/*/test and `vitest list packages/map` finds files', () => {
    expect(config.test?.include).toContain('packages/*/test/**/*.test.ts');
    const list = spawnSync(process.execPath, [join(root, 'node_modules', 'vitest', 'vitest.mjs'), 'list', 'packages/map'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(list.stderr).not.toContain('No test files found');
    expect(list.status).toBe(0);
    expect(list.stdout).toContain('packages/map/test/');
  });
});

// CI-03 (09.12, the first CI run of the repository, check (22) and (24) red): the first step of CI, `npm run check:paths`, lists the Playwright specs, which
// import src/, which imports `#kit` and `#map` from dist/. A fresh clone has no dist/; the local pre-push stayed green only because dist/ was left over from
// earlier builds. This copy has the tracked and the not-ignored files and nothing built, and runs the step as a clone does: the step builds first or it is red.
describe('check:paths on a copy with nothing built (CI-03)', () => {
  it('is green on the files of this clone with no dist/ anywhere, and leaves dist/ behind it', { timeout: 300_000 }, () => {
    const copy = tempDir();
    try {
      for (const file of git(['ls-files', '-z', '-co', '--exclude-standard']).stdout.split('\0').filter(Boolean)) {
        if (!existsSync(join(root, file))) continue;
        mkdirSync(dirname(join(copy, file)), { recursive: true });
        copyFileSync(join(root, file), join(copy, file));
      }
      symlinkSync(join(root, 'node_modules'), join(copy, 'node_modules'));
      for (const built of ['dist', 'packages/map/dist', 'packages/kit/dist']) expect(existsSync(join(copy, built)), `${built} is in the copy`).toBe(false);
      const run = spawnSync('npm', ['run', 'check:paths'], { cwd: copy, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
      expect(run.stdout).toMatch(/path catalogue: \d+ rows .* 0 problem\(s\)/);
      expect(existsSync(join(copy, 'dist', 'kit', 'index.js')), 'the step built the module it needs').toBe(true);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
