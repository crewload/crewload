import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../vitest.config.js';
import { RULES } from '../scripts/check-invariants.mjs';
import { orphans, readPack } from '../scripts/check-pack.mjs';
import { binPath, isolatedEnv, readPackage, readText, root, run, runCli, tempDir, writeTree } from './helpers.js';

// F3: the three guard scripts and the skip/only rule, each run as a real process. Every violation is
// planted in a temporary tree (never in the working tree), so a bad fixture cannot redden the real guard.
let home: string;
const trees: string[] = [];

beforeAll(() => {
  home = tempDir();
});
afterAll(() => {
  for (const dir of [home, ...trees]) rmSync(dir, { recursive: true, force: true });
});

function tree(files: Record<string, string>): string {
  const dir = tempDir();
  trees.push(dir);
  writeTree(dir, files);
  return dir;
}

function node(script: string, rootDir?: string) {
  const args = [join(root, 'scripts', script)];
  if (rootDir) args.push('--root', rootDir);
  return run(process.execPath, args, rootDir ?? root, home);
}

describe('check:invariants (S11)', () => {
  const clean = { 'src/cli.ts': 'export const x = 1;\n', 'README.md': '# crewload\n' };

  it('is clean on the real tree and scans at least two files', () => {
    const result = node('check-invariants.mjs');
    expect(result.status).toBe(0);
    const scanned = Number(/scanned (\d+) files/.exec(result.stdout)?.[1]);
    expect(scanned).toBeGreaterThanOrEqual(2);
  });

  // Every rule of the script x every place of the public surface (design S11).
  const places: [string, string][] = [
    ['src', 'src/planted.ts'],
    ['README', 'README.md'],
    ['test/fixtures', 'test/fixtures/planted.json'],
    ['package.json', 'package.json'],
    ['SECURITY', 'SECURITY.md'],
    // N7: the history of the releases is public surface too.
    ['CHANGELOG', 'CHANGELOG.md'],
    ['issue template', '.github/ISSUE_TEMPLATE/planted.yml'],
    // N4 (S4i): the module of the map is public surface too.
    ['packages/map/src', 'packages/map/src/planted.ts'],
    ['packages/map/fixtures', 'packages/map/fixtures/planted.json'],
    ['packages/map/harness', 'packages/map/harness/planted.mjs'],
    // N18 (G1): the screen kit is public surface as a whole.
    ['packages/kit/src', 'packages/kit/src/planted.ts'],
    ['packages/kit/test/fixtures', 'packages/kit/test/fixtures/planted.json'],
    ['packages/kit/styles', 'packages/kit/styles/planted.css'],
    ['packages/kit/tokens', 'packages/kit/tokens/planted.json'],
    ['packages/kit/harness', 'packages/kit/harness/planted.mjs'],
    ['packages/kit/theme.js', 'packages/kit/theme.js'],
    ['packages/kit/fonts/fonts.css', 'packages/kit/fonts/fonts.css'],
    ['packages/kit/package.json', 'packages/kit/package.json'],
  ];
  // A rule with its own `scope` (a list of path prefixes) is pinned by C3 below, with the places written out by hand.
  for (const rule of RULES.filter((rule) => (rule as { scope?: string[] }).scope === undefined)) {
    for (const [place, path] of places) {
      it(`finds "${rule.id}" in ${place}`, () => {
        const dir = tree({ ...clean, [path]: `line one\nsay ${rule.example} here\n` });
        const result = node('check-invariants.mjs', dir);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`${path}:2:`);
      });
    }
  }

  // N4 (S4i): the built pages of the stand and the binary fonts are not source; only text of a known kind is read.
  it('S4i does not read packages/map/harness/out, nor a binary file, nor an unknown kind of file', () => {
    const planted = 'say leaderboard here\n';
    const dir = tree({
      ...clean,
      'packages/map/src/ok.ts': 'export const x = 1;\n',
      'packages/map/harness/out/page.html': planted,
      'packages/map/harness/fonts/face.woff2': planted,
      'packages/map/harness/notes.bin': planted,
    });
    const result = node('check-invariants.mjs', dir);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  // N18 (G1): what the kit builds, its tests and its binary fonts are not read.
  it('G1 does not read packages/kit/harness/out, dist, test, nor a font', () => {
    const planted = 'say leaderboard here\n';
    const dir = tree({
      ...clean,
      'packages/kit/src/ok.ts': 'export const x = 1;\n',
      'packages/kit/harness/out/specimen.html': planted,
      'packages/kit/dist/index.js': planted,
      'packages/kit/test/planted.ts': planted,
      'packages/kit/fonts/face.woff2': planted,
    });
    const result = node('check-invariants.mjs', dir);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  it('S4i reads every text kind of the module: .ts .mjs .js .json .html .css .md', () => {
    for (const ext of ['ts', 'mjs', 'js', 'json', 'html', 'css', 'md']) {
      const path = `packages/map/harness/planted.${ext}`;
      const result = node('check-invariants.mjs', tree({ ...clean, [path]: 'say leaderboard here\n' }));
      expect(result.status, ext).toBe(1);
      expect(result.stderr, ext).toContain(`${path}:1:`);
    }
  });

  // S42 (finding C0-05): the forms the first edition of the regular expressions missed, per rule, written here from
  // the list of the product rules (not taken from `rule.example`). Every positive form sits on its own line of
  // src/planted.ts; the prose forms that must stay allowed are planted in a second tree.
  // Built from pieces: a tracked file must not hold the folder of a private setup whole (test/repo.test.ts, S18).
  const CLAUDE_DIR = '.cla' + 'ude';
  const FORMS: Record<string, string[]> = {
    'ranking-of-people': [
      'leaderboard', 'leader board', 'leader_board', 'leader-boards', 'top performers', 'top 10 developers',
      'top 5 contributors', 'best developer', 'best performer', 'ranking of people', 'ranked developers',
      'rank engineers', 'developer score', 'productivity_score', 'velocity-score', 'velocity per person',
      'velocity per developer',
    ],
    'estimate-voting': ['planning poker', 'planning-poker', 'planningpoker', 'reveal cards', 'revealed card', 'vote', 'votes'],
    'person-level-field': [
      'assignee_email', 'owner-name', 'userName', 'user-email', 'person_load', 'assigneeVelocity', 'displayName',
      'emailAddress', 'avatarUrls',
    ],
    'code-access-scope': ['read:repo', 'write:jira', 'manage:jira', 'contents:read', 'READ:REPO'],
    // C1 (N7a, FB-97): where the credentials of an agent live: the file by its name wherever the path is built, the word
    // "credentials" only on a line that names .claude or .codex (either order); case does not matter (APFS).
    'agent-credential-files': [
      `read ~/${CLAUDE_DIR}/.credentials.json`, "join(configDir, '.credentials.json')", "join(codexHome, 'auth.json')",
      '~/.codex/auth.json', `cat ~/${CLAUDE_DIR.replace('c', 'C')}/.Credentials.json`, 'the .claude credentials', 'the credentials of .codex',
      '$CLAUDE_CONFIG_DIR/.credentials.json', '"auth.json"',
    ],
  };
  const PROSE = ['user email', 'userland', 'owner', 'top-level', 'leaders of the pack', 'ranking', 'devote', 'revealed'];

  it('S42 every rule of the script has forms in the table', () => {
    expect(Object.keys(FORMS).sort()).toEqual(RULES.map((rule) => rule.id).sort());
  });
  for (const [ruleId, forms] of Object.entries(FORMS)) {
    describe(`S42 rule ${ruleId}`, () => {
      let result: ReturnType<typeof node>;
      beforeAll(() => {
        result = node('check-invariants.mjs', tree({ ...clean, 'src/planted.ts': `${forms.map((form) => `say ${form} here`).join('\n')}\n` }));
      });
      forms.forEach((form, index) => {
        it(`finds "${form}" with its line`, () => {
          expect(result.status).toBe(1);
          expect(result.stderr).toContain(`src/planted.ts:${index + 1}:`);
        });
      });
    });
  }
  it('S42 prose that is not a violation passes', () => {
    const result = node('check-invariants.mjs', tree({ ...clean, 'src/planted.ts': `${PROSE.map((text) => `say ${text} here`).join('\n')}\n` }));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  // C2 (N7a): what must stay allowed next to the credentials rule: the four lines of the real tree that name .claude or
  // code.claude.com, and the near misses of the file names (a rule as wide as `credentials|auth` fails on these).
  const CREDENTIAL_PROSE = [
    "join(homedir(), '.claude', 'projects')", '~/.claude/projects', 'code.claude.com/docs/en/tools-reference',
    'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC', 'no account and no credentials are needed', 'oauth.json',
    "join(homedir(), '.codex', 'sessions')", 'author.json',
  ];
  it('C2 prose and names that are not the credentials of an agent pass', () => {
    const files = { ...clean, 'src/planted.ts': `${CREDENTIAL_PROSE.map((text) => `say ${text} here`).join('\n')}\n` };
    const result = node('check-invariants.mjs', tree(files));
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });

  // C3 (N7a, R-7): the credentials rule reads the code that ends up in the package (src/, the two modules) and not the words
  // about it. The README of 0.1.0 does not name those files at all (N7, R6 of test/readme.test.ts reads it against this same rule).
  it('C3 the credentials rule reads src/ and the sources of the two modules', () => {
    for (const path of ['src/planted.ts', 'packages/kit/src/planted.ts', 'packages/map/src/planted.ts']) {
      const result = node('check-invariants.mjs', tree({ ...clean, [path]: 'line one\nsay .credentials.json here\n' }));
      expect(result.status, path).toBe(1);
      expect(result.stderr, path).toContain(`${path}:2:`);
    }
  });
  it('C3 the credentials rule does not read the words about it', () => {
    const outside = [
      'README.md', 'SECURITY.md', 'package.json', 'test/fixtures/planted.json', '.github/ISSUE_TEMPLATE/planted.yml',
      'packages/map/fixtures/planted.json', 'packages/kit/styles/planted.css',
    ];
    for (const path of outside) {
      const result = node('check-invariants.mjs', tree({ ...clean, [path]: 'line one\nsay .credentials.json here\n' }));
      expect(result.stderr, path).toBe('');
      expect(result.status, path).toBe(0);
    }
  });

  it('exits 2 when src/ is missing', () => {
    expect(node('check-invariants.mjs', tree({ 'README.md': '# x\n' })).status).toBe(2);
  });
  it('exits 2 when README.md is missing', () => {
    expect(node('check-invariants.mjs', tree({ 'src/cli.ts': 'x\n' })).status).toBe(2);
  });
});

describe('check:pack (S12)', () => {
  // A copy of the real package files: the guard looks at what `npm pack` would ship from this tree.
  function packTree(change: (pkg: Record<string, unknown>) => void = () => {}, extra: Record<string, string> = {}, without: string[] = []): string {
    const pkg = readPackage() as Record<string, unknown>;
    change(pkg);
    const files: Record<string, string> = {
      'package.json': `${JSON.stringify(pkg, null, 2)}\n`,
      'README.md': readText('README.md'),
      LICENSE: readText('LICENSE'),
      'SECURITY.md': readText('SECURITY.md'),
      'dist/cli.js': '#!/usr/bin/env node\n',
      'dist/bin.js': '#!/usr/bin/env node\n',
      'dist/preflight.js': 'export {};\n',
      'dist/build-info.js': "export const BUILT = '2031-02-03';\n",
      // K0: every dist/**/*.js has the source it is built from (dist/kit/sheets.js is the one file the kit writes itself).
      'src/cli.ts': 'x\n',
      'src/bin.ts': 'x\n',
      'src/preflight.ts': 'x\n',
      'src/build-info.ts': 'x\n',
      'packages/kit/src/index.ts': 'x\n',
      'packages/map/src/index.ts': 'x\n',
      'dist/kit/index.js': 'export {};\n',
      'dist/kit/sheets.js': 'export {};\n',
      'dist/map/index.js': 'export {};\n',
      // D4: the page asks nothing from outside, so the two faces and the licence ride in the package, three paths and no pattern.
      'dist/assets/fonts/jetbrains-mono-latin.woff2': 'face\n',
      'dist/assets/fonts/montserrat-latin.woff2': 'face\n',
      'dist/assets/fonts/OFL.txt': readText('packages/kit/fonts/OFL.txt'),
      ...extra,
    };
    for (const path of without) delete files[path];
    return tree(files);
  }

  it('passes on the real tree (the build ran in pretest)', () => {
    const result = node('check-pack.mjs');
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/pack: \d+ files/);
  });
  it('passes on a clean copy (positive control)', () => {
    const result = node('check-pack.mjs', packTree());
    expect(result.status, result.stderr).toBe(0);
  });
  // D16: the screen kit and the map module ship as a copy of their build under dist/kit/ and dist/map/; the page of the server imports them.
  // D4: the strings of the sheets (dist/kit/sheets.js), the two faces and the licence of the faces are the rest of what the page needs.
  const PAGE_FILES = ['dist/kit/index.js', 'dist/kit/sheets.js', 'dist/map/index.js', 'dist/assets/fonts/jetbrains-mono-latin.woff2', 'dist/assets/fonts/montserrat-latin.woff2', 'dist/assets/fonts/OFL.txt'];
  for (const path of PAGE_FILES) {
    it(`fails when ${path} is missing from the package`, () => {
      const result = node('check-pack.mjs', packTree(undefined, {}, [path]));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(`missing from the package: ${path}`);
    });
  }

  // K5 (Р-12): every run of the CLI goes bin.js → preflight.js → cli.js → build-info.js; a package without one of them fails on the first line.
  for (const path of ['dist/bin.js', 'dist/preflight.js', 'dist/build-info.js']) {
    it(`K5 fails when ${path} is missing from the package`, () => {
      const result = node('check-pack.mjs', packTree(undefined, {}, [path]));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(`missing from the package: ${path}`);
    });
  }
  // K1, K2 (Р-1): a dist/**/*.js nobody builds any more (the source was renamed, the build did not clean) is refused, by name.
  it('K1 fails on dist/**/*.js without src/<p>.ts and names every such file', () => {
    const result = node('check-pack.mjs', packTree(undefined, { 'dist/old-name.js': 'x\n', 'dist/gone/nested.js': 'x\n' }));
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('no source for dist/old-name.js (expected src/old-name.ts)');
    expect(result.stderr).toContain('no source for dist/gone/nested.js (expected src/gone/nested.ts)');
  });
  it('K2 fails on dist/kit/ and dist/map/ files without packages/<name>/src/<p>.ts', () => {
    const result = node('check-pack.mjs', packTree(undefined, { 'dist/map/old-name.js': 'x\n', 'dist/kit/old-name.js': 'x\n' }));
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('no source for dist/map/old-name.js (expected packages/map/src/old-name.ts)');
    expect(result.stderr).toContain('no source for dist/kit/old-name.js (expected packages/kit/src/old-name.ts)');
  });
  it('K0 dist/kit/sheets.js has no source and is not refused for it', () => {
    const result = node('check-pack.mjs', packTree());
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('sheets.js');
  });

  const scripts = (name: string) => (pkg: Record<string, unknown>) => {
    pkg.scripts = { ...(pkg.scripts as object), [name]: 'node x.js' };
  };
  for (const name of ['preinstall', 'install', 'postinstall']) {
    it(`fails on a ${name} script`, () => {
      const result = node('check-pack.mjs', packTree(scripts(name)));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(name);
    });
  }
  it('fails on .env listed in files', () => {
    const dir = packTree((pkg) => {
      pkg.files = [...(pkg.files as string[]), '.env'];
    }, { '.env': 'SECRET=1\n' });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('.env');
  });
  it('fails on test/ listed in files', () => {
    const dir = packTree((pkg) => {
      pkg.files = [...(pkg.files as string[]), 'test'];
    }, { 'test/x.js': 'x\n' });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('test/x.js');
  });
  it('fails on a fourth file in dist/assets/', () => {
    const result = node('check-pack.mjs', packTree(undefined, { 'dist/assets/fonts/extra.woff2': 'face\n' }));
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('not allowed in the package: dist/assets/fonts/extra.woff2');
  });
  it('fails on dist/test/x.js', () => {
    const result = node('check-pack.mjs', packTree(undefined, { 'dist/test/x.js': 'x\n' }));
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('not allowed in the package: dist/test/x.js');
  });
  it('fails on a native addon', () => {
    const result = node('check-pack.mjs', packTree(undefined, { 'dist/x.node': 'x\n' }));
    expect(result.status, result.stderr).toBe(1);
  });
  it('fails on runtime dependencies', () => {
    const dir = packTree((pkg) => {
      pkg.dependencies = { left: '1.0.0' };
    });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
  });
  it('fails on private: false', () => {
    const dir = packTree((pkg) => {
      pkg.private = false;
    });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
  });
  it('fails when dist/ is missing', () => {
    const dir = packTree();
    rmSync(join(dir, 'dist'), { recursive: true });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('dist/cli.js');
  });
  it('fails on an engines.node other than >=22', () => {
    const dir = packTree((pkg) => {
      pkg.engines = { node: '>=18' };
    });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(1);
  });
  // npm 10 (the one Node 22 ships) runs `prepare` even with --ignore-scripts; what it says must not reach the JSON.
  it('reads the pack of a copy whose prepare script writes to stdout', () => {
    const dir = packTree((pkg) => {
      pkg.scripts = { prepare: 'node noise.cjs' };
    }, { 'noise.cjs': "process.stdout.write('PREPARE-SAYS');\n" });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/pack: \d+ files/);
    // positive control: the script does write to the stdout of a plain pack
    expect(run('npm', ['pack', '--dry-run', '--json'], dir, home).stdout).toContain('PREPARE-SAYS');
  });
  it('runs no prepack or postpack script and writes no tarball', () => {
    const dir = packTree((pkg) => {
      pkg.scripts = { prepack: 'node mark.cjs prepack', postpack: 'node mark.cjs postpack' };
    }, { 'mark.cjs': "require('node:fs').writeFileSync(`ran-${process.argv[2]}`, '');\n" });
    const traces = () => readdirSync(dir).filter((f) => f.startsWith('ran-') || f.endsWith('.tgz')).sort();
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(0);
    expect(traces()).toEqual([]);
    // positive control: a real pack of the same copy leaves all three
    expect(run('npm', ['pack'], dir, home).status).toBe(0);
    expect(traces()).toEqual([`crewload-${readPackage().version}.tgz`, 'ran-postpack', 'ran-prepack']);
  });
  it('says what npm printed when it cannot read the pack', () => {
    const dir = packTree((pkg) => {
      delete pkg.version;
    });
    const result = node('check-pack.mjs', dir);
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain('"error"');
  });
});

describe('check:paths (S13)', () => {
  const catalogue = JSON.parse(readText('docs/e2e-paths.catalogue.json')) as Record<string, unknown>[];
  const row = { ...catalogue[0] };
  const goodTest = `import { it } from 'vitest';\nit('prints the version @path:${row.id}', () => {});\n`;

  // A tree the guard can list tests in: its own vitest config, the real node_modules by symlink, the files the row touches.
  function pathsTree(rows: unknown[], tests: Record<string, string>): string {
    const dir = tree({
      'package.json': '{ "type": "module" }\n',
      'vitest.config.ts': readText('vitest.config.ts'),
      'docs/e2e-paths.catalogue.json': `${JSON.stringify(rows, null, 2)}\n`,
      'src/cli.ts': 'x\n',
      'src/build-info.ts': 'x\n',
      'scripts/stamp-build.mjs': 'x\n',
      'tsconfig.build.json': '{}\n',
      ...tests,
    });
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
    return dir;
  }
  const one = [row];

  it('is green on the real tree: every row covered', () => {
    const result = node('check-path-coverage.mjs');
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`${catalogue.length} rows — ${catalogue.length} covered`);
  });
  it('is green on a one-row tree (positive control)', () => {
    const result = node('check-path-coverage.mjs', pathsTree(one, { 'test/a.test.ts': goodTest }));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('1 rows — 1 covered');
  });

  const failing: [string, unknown[], Record<string, string>, string][] = [
    ['the tag is removed from the title', one, { 'test/a.test.ts': "import { it } from 'vitest';\nit('prints the version', () => {});\n" }, `row ${row.id}`],
    ['the tag is on a skipped test', one, { 'test/a.test.ts': `import { it } from 'vitest';\nit.${'skip'}('v @path:${row.id}', () => {});\n` }, `row ${row.id}`],
    ['the tag is on a conditionally skipped test', one, { 'test/a.test.ts': `import { it } from 'vitest';\nit.${'ski' + 'pIf'}(true)('v @path:${row.id}', () => {});\n` }, `row ${row.id}`],
    ['the tag is only on the describe', one, { 'test/a.test.ts': `import { describe, it } from 'vitest';\ndescribe('d @path:${row.id}', () => { it('plain', () => {}); });\n` }, `row ${row.id}`],
    ['the tag is only in a comment', one, { 'test/a.test.ts': `import { it } from 'vitest';\n// @path:${row.id}\nit('plain', () => {});\n` }, `row ${row.id}`],
    ['a tag has no row', one, { 'test/a.test.ts': `${goodTest}it('ghost @path:ghost', () => {});\n` }, 'tag @path:ghost'],
    ['a row has an unknown state', [{ ...row, state: 'x' }], { 'test/a.test.ts': goodTest }, 'state must be'],
    ['the tag of a row differs from @path:id', [{ ...row, tag: '@path:other' }], { 'test/a.test.ts': goodTest }, 'tag must be'],
    ['touches has a dead glob', [{ ...row, touches: ['src/*.nothing'] }], { 'test/a.test.ts': goodTest }, 'matches no file'],
    ['accepted has no founder word', [{ ...row, status: 'accepted' }], { 'test/a.test.ts': goodTest }, 'accepted without'],
    ['the test sits outside the include of the config', one, { 'other/a.test.ts': goodTest }, `row ${row.id}`],
  ];
  for (const [name, rows, tests, expected] of failing) {
    it(`fails when ${name}`, () => {
      const result = node('check-path-coverage.mjs', pathsTree(rows, tests));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(expected);
    });
  }

  // S43: the six states of the source of Claude Code are known to the guard; a typo is refused.
  for (const state of ['claude-ok', 'claude-not-found', 'claude-version-too-old', 'claude-bad-output', 'claude-timeout', 'claude-stopped']) {
    it(`S43 accepts the state ${state}`, () => {
      const result = node('check-path-coverage.mjs', pathsTree([{ ...row, state }], { 'test/a.test.ts': goodTest }));
      expect(result.status).toBe(0);
    });
  }
  it('S43 refuses a state with a trailing space', () => {
    const result = node('check-path-coverage.mjs', pathsTree([{ ...row, state: 'claude-timeout ' }], { 'test/a.test.ts': goodTest }));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('state must be');
  });

  it('accepts a row the founder accepted in writing (positive control)', () => {
    const accepted = [{ ...row, status: 'accepted', accepted: { by: 'founder', date: '2026-11-27', reason: 'no test yet' } }];
    expect(node('check-path-coverage.mjs', pathsTree(accepted, {})).status).toBe(0);
  });

  // S8c: the tests of Playwright count as well. A tree with a Playwright config is listed by
  // `playwright test --list`; a tree without one (every tree above) lists nothing and is not an error.
  const stand = { ...row, id: 'map-stand-offline', tag: '@path:map-stand-offline', input: 'data', state: 'map-default', touches: ['src/cli.ts'] };
  const pwConfig = { 'playwright.config.ts': "export default { testDir: './e2e', testMatch: '*.spec.ts' };\n" };
  const pwSpec = (title: string, call = 'test') =>
    ({ 'e2e/a.spec.ts': `import { test } from '@playwright/test';\n${call}('${title}', async () => {});\n` }) as Record<string, string>;
  const pwTree = (rows: unknown[], specs: Record<string, string>) => pathsTree(rows, { ...pwConfig, ...specs });

  it('S8c: a tag in the title of a Playwright test covers its row', () => {
    const result = node('check-path-coverage.mjs', pwTree([stand], pwSpec(`the page draws ${stand.tag}`)));
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('1 rows — 1 covered');
  });
  const pwFailing: [string, Record<string, string>, string][] = [
    ['the tag is removed from the title of the Playwright test', pwSpec('the page draws'), `row ${stand.id}`],
    ['the tag has a typo', pwSpec('the page draws @path:map-stand-offlin'), 'tag @path:map-stand-offlin'],
    ['the Playwright test is skipped', pwSpec(`the page draws ${stand.tag}`, 'test.' + 'skip'), `row ${stand.id}`],
    ['the Playwright test is marked fixme', pwSpec(`the page draws ${stand.tag}`, 'test.' + 'fixme'), `row ${stand.id}`],
    ['the Playwright spec sits outside the testDir', { 'other/a.spec.ts': pwSpec('x ' + stand.tag)['e2e/a.spec.ts'] as string }, `row ${stand.id}`],
  ];
  for (const [name, specs, expected] of pwFailing) {
    it(`S8c: fails when ${name}`, () => {
      const result = node('check-path-coverage.mjs', pwTree([stand], specs));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(expected);
    });
  }
  it('S8c: a Playwright spec that cannot be loaded is a refusal to list (exit 2), never a green row', () => {
    const result = node('check-path-coverage.mjs', pwTree([stand], { 'e2e/a.spec.ts': 'this is not a spec (\n' }));
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('cannot list the Playwright tests');
  });
  it('S8c: a Playwright config with no test in it is an empty list, not a refusal', () => {
    const result = node('check-path-coverage.mjs', pwTree([stand], {}));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`row ${stand.id}`);
  });
  it('S8c: no Playwright config means no Playwright list and no error (a row tagged only in Playwright is open)', () => {
    const result = node('check-path-coverage.mjs', pathsTree([stand], pwSpec(`x ${stand.tag}`)));
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`row ${stand.id}`);
  });
  const inputs = ['data', 'pointer', 'keyboard', 'touch'];
  const states = ['map-default', 'map-branch-window', 'map-many', 'map-empty', 'map-loading', 'map-compact', 'map-reduced-motion', 'map-motion-on', 'map-depth-5', 'map-depth-8', 'map-queue', 'waiting-some', 'waiting-none', 'notify-error', 'stuck', 'session-failed', 'no-journal', 'server'];
  for (const input of inputs) {
    it(`S8c accepts the input ${input}`, () => {
      expect(node('check-path-coverage.mjs', pwTree([{ ...stand, input }], pwSpec(`x ${stand.tag}`))).status).toBe(0);
    });
  }
  for (const state of states) {
    it(`S8c accepts the state ${state}`, () => {
      expect(node('check-path-coverage.mjs', pwTree([{ ...stand, state }], pwSpec(`x ${stand.tag}`))).status).toBe(0);
    });
  }
  for (const [field, value] of [['input', 'pointr'], ['input', 'data '], ['state', 'map-defualt'], ['state', 'map-default ']] as const) {
    it(`S8c refuses ${field} "${value}"`, () => {
      const result = node('check-path-coverage.mjs', pwTree([{ ...stand, [field]: value }], pwSpec(`x ${stand.tag}`)));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(`${field} must be`);
    });
  }
  it('S8c: the real catalogue has the row of the stand, covered by the Playwright test of the stand', () => {
    const found = catalogue.find((r) => r.id === 'map-stand-offline');
    expect(found).toBeDefined();
    expect(found).toMatchObject({ input: 'data', state: 'map-default', status: 'covered', paid: false });
    expect(String(found?.path)).toContain('packages/map/harness');
    expect(readText('e2e/map-stand.spec.ts')).toContain('@path:map-stand-offline');
  });
});

describe('no skipped or focused tests (S20)', () => {
  // Written in pieces: this file must not contain the markers it looks for.
  const markers = new RegExp(`\\.(on${'ly'}|ski${'p'}|to${'do'}|fix${'me'})\\b|ski${'pIf'}|run${'If'}|test\\.fa${'il'}\\b`);
  // Where the tests live, and which files are code (a baseline image is never read as text).
  const DIRS = ['test', 'e2e', 'e2e-mock', 'packages/map/test', 'packages/kit/test'];
  const CODE = /\.(ts|tsx|mjs|js|cjs)$/;

  function find(dir: string): string[] {
    if (!existsSync(dir)) return [];
    const hits: string[] = [];
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) hits.push(...find(full));
      else if (CODE.test(name) && markers.test(readFileSync(full, 'utf8'))) hits.push(full);
    }
    return hits;
  }
  const findAll = (base: string): string[] => DIRS.flatMap((d) => find(join(base, d)));

  it('every directory of tests of the real tree has none', () => {
    expect(findAll(root)).toEqual([]);
  });
  it('the real tree has a test directory and the Playwright one (the finder is not blind)', () => {
    expect(existsSync(join(root, 'test'))).toBe(true);
    expect(existsSync(join(root, 'e2e'))).toBe(true);
  });
  it('every directory of tests is read, the screen kit too (G2)', () => {
    const dir = tree({ 'packages/kit/test/a.test.ts': `it.${'only'}('x', () => {});\n` });
    expect(findAll(dir)).toHaveLength(1);
  });
  it('the finder sees a planted one (positive control)', () => {
    const dir = tree({ 'test/a.test.ts': `it.${'only'}('x', () => {});\n` });
    expect(find(join(dir, 'test'))).toHaveLength(1);
  });
  for (const [dir, planted] of [
    ['e2e', `test.${'fix' + 'me'}('x', async () => {});\n`],
    ['e2e', `test.${'fa' + 'il'}();\n`],
    ['e2e', `test.${'ski' + 'p'}('x', async () => {});\n`],
    ['e2e-mock', `test.${'on' + 'ly'}('x', async () => {});\n`],
    ['packages/map/test', `it.${'ski' + 'pIf'}(true)('x', () => {});\n`],
  ] as const) {
    it(`the finder sees ${planted.trim().slice(0, 14)}… in ${dir}`, () => {
      const base = tree({ [`${dir}/a.spec.ts`]: planted });
      expect(findAll(base)).toHaveLength(1);
    });
  }
  it('a baseline image is never read as text, and a word in prose is not a marker', () => {
    const base = tree({ 'e2e/__baselines__/a-linux.png': `x.${'ski' + 'p'}\n`, 'e2e/notes.md': `test.${'fix' + 'me'}\n`, 'e2e/b.spec.ts': 'const failure = 1; // a test that fails loudly\n' });
    expect(findAll(base)).toEqual([]);
  });
  it('the config forbids focused tests', () => {
    expect(config.test?.allowOnly).toBe(false);
  });
});

// N18 (G3), D16 (G3′): the package publishes what its own src/ builds, or the unchanged build of a module — nothing else lands in dist/.
const MODULE_BUILDS: Record<string, string> = { kit: 'packages/kit/dist', map: 'packages/map/dist' };
const jsFiles = (dir: string): string[] => (existsSync(dir) ? (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.js')).sort() : []);

// `files` are the paths the package would ship (as `npm pack` lists them), `dir` the tree they are read from.
function publishedCodeProblems(dir: string, files: string[]): string[] {
  // The sources of src/ are asked from the guard of the package (one rule, not two copies); the modules are compared byte for byte below.
  const problems: string[] = orphans(files.filter((p) => !/^dist\/(kit|map)\//.test(p)), dir);
  for (const path of files.filter((p) => /^dist\/(kit|map)\/.+\.js$/.test(p))) {
    const [, name = '', rest = ''] = /^dist\/(kit|map)\/(.+)$/.exec(path) ?? [];
    const build = join(dir, MODULE_BUILDS[name] ?? '', rest);
    if (!existsSync(build) || !readFileSync(build).equals(readFileSync(join(dir, path)))) problems.push(`${path}: not the unchanged build of its module`);
  }
  for (const [name, build] of Object.entries(MODULE_BUILDS)) {
    const packed = files.filter((p) => p.startsWith(`dist/${name}/`) && p.endsWith('.js')).map((p) => p.slice(`dist/${name}/`.length)).sort();
    if (JSON.stringify(packed) !== JSON.stringify(jsFiles(join(dir, build)))) problems.push(`dist/${name}/: the files differ from ${build}/`);
  }
  return problems;
}

describe('the published code comes from src/ or from the build of a module (G3′)', () => {
  it('the packed dist/ holds the build of src/ and the unchanged build of each module, and nothing else', () => {
    const pack = readPack(root, isolatedEnv(tempDir()));
    expect(pack.error).toBeUndefined();
    const files: string[] = pack.files ?? [];
    expect(files.filter((p) => /^dist\/.+\.js$/.test(p)).length).toBeGreaterThanOrEqual(1);
    expect(publishedCodeProblems(root, files)).toEqual([]);
  });

  // The three cases run on a copy of the real build, so the guard is shown to see each of them.
  const copy = (): { dir: string; files: string[] } => {
    const files = ['dist/cli.js'];
    const content: Record<string, string> = { 'src/cli.ts': 'x\n', 'dist/cli.js': 'x\n' };
    for (const [name, build] of Object.entries(MODULE_BUILDS)) {
      for (const file of jsFiles(join(root, build))) {
        content[`${build}/${file}`] = content[`dist/${name}/${file}`] = readText(`${build}/${file}`);
        files.push(`dist/${name}/${file}`);
      }
    }
    return { dir: tree(content), files };
  };
  it('is clean on the copy (positive control)', () => {
    const { dir, files } = copy();
    expect(files.length).toBeGreaterThan(2);
    expect(publishedCodeProblems(dir, files)).toEqual([]);
  });
  it('fails on an extra file in dist/kit/', () => {
    const { dir, files } = copy();
    writeTree(dir, { 'dist/kit/extra.js': 'x\n' });
    expect(publishedCodeProblems(dir, [...files, 'dist/kit/extra.js']).join('\n')).toContain('dist/kit/extra.js');
  });
  it('fails on one changed byte in dist/kit/index.js', () => {
    const { dir, files } = copy();
    writeTree(dir, { 'dist/kit/index.js': `${readText('packages/kit/dist/index.js')} ` });
    expect(publishedCodeProblems(dir, files).join('\n')).toContain('dist/kit/index.js');
  });
  it('fails on a file of packages/map/dist/ that the package lacks', () => {
    const { dir, files } = copy();
    const lacking = files.filter((p) => p !== 'dist/map/geometry.js');
    expect(lacking.length).toBe(files.length - 1);
    expect(publishedCodeProblems(dir, lacking).join('\n')).toContain('dist/map/');
  });
});

// D16: the copy of the module builds that scripts/copy-modules.mjs makes into dist/kit/ and dist/map/.
describe('copy-modules (D16)', () => {
  const build = (files: Record<string, string>) => tree({ 'dist/cli.js': 'x\n', ...files });
  const FONTS = ['jetbrains-mono-latin.woff2', 'montserrat-latin.woff2', 'OFL.txt'];
  const faces = Object.fromEntries(FONTS.map((name) => [`packages/kit/fonts/${name}`, `bytes of ${name}\n`]));
  const both = { 'packages/kit/dist/index.js': 'export const kit = 1;\n', 'packages/map/dist/index.js': 'export const map = 1;\n', ...faces };

  it('copies the .js of each module build into dist/<module>/ and clears what was there', () => {
    const dir = build({ ...both, 'packages/map/dist/core.js': 'export {};\n', 'dist/kit/stale.js': 'old\n' });
    const result = node('copy-modules.mjs', dir);
    expect(result.status, result.stderr).toBe(0);
    expect(jsFiles(join(dir, 'dist/kit'))).toEqual(['index.js']);
    expect(jsFiles(join(dir, 'dist/map'))).toEqual(['core.js', 'index.js']);
    expect(readFileSync(join(dir, 'dist/map/core.js'), 'utf8')).toBe('export {};\n');
  });
  it('copies no declaration file (check:pack would refuse the package)', () => {
    const dir = build({ ...both, 'packages/kit/dist/index.d.ts': 'export declare const kit = 1;\n', 'packages/map/dist/types.d.ts': 'export {};\n' });
    expect(node('copy-modules.mjs', dir).status).toBe(0);
    expect(readdirSync(join(dir, 'dist/kit'))).toEqual(['index.js']);
    expect(readdirSync(join(dir, 'dist/map'))).toEqual(['index.js']);
  });
  it('copies the two faces and their licence into dist/assets/fonts/ byte for byte, and clears what was there (D4)', () => {
    const dir = build({ ...both, 'dist/assets/fonts/old.woff2': 'stale\n' });
    expect(node('copy-modules.mjs', dir).status).toBe(0);
    expect(readdirSync(join(dir, 'dist/assets/fonts')).sort()).toEqual([...FONTS].sort());
    for (const name of FONTS) expect(readFileSync(join(dir, 'dist/assets/fonts', name), 'utf8'), name).toBe(`bytes of ${name}\n`);
  });
  for (const name of FONTS) {
    it(`exits 1 and names the file when packages/kit/fonts/${name} is missing (D4)`, () => {
      const files: Record<string, string> = { ...both };
      delete files[`packages/kit/fonts/${name}`];
      const result = node('copy-modules.mjs', build(files));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(`packages/kit/fonts/${name} is missing`);
    });
  }
  for (const name of ['kit', 'map']) {
    it(`exits 1 and names the command when packages/${name}/dist/index.js is missing`, () => {
      const files: Record<string, string> = { ...both };
      delete files[`packages/${name}/dist/index.js`];
      const result = node('copy-modules.mjs', build(files));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(`packages/${name}/dist/index.js is missing: run \`npm run build:${name}\``);
    });
  }
});

// B2 (Р-2): the build starts from nothing — dist/ and the two module builds are removed (a fresh clone has none of them).
describe('clean (B2)', () => {
  it('removes dist/, packages/map/dist/ and packages/kit/dist/ and nothing else', () => {
    const dir = tree({ 'dist/old-name.js': 'x\n', 'dist/gone/nested.js': 'x\n', 'packages/map/dist/a.js': 'x\n', 'packages/kit/dist/b.js': 'x\n', 'packages/kit/src/index.ts': 'x\n', 'src/cli.ts': 'x\n' });
    const result = node('clean.mjs', dir);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toBe('');
    expect(['dist', 'packages/map/dist', 'packages/kit/dist'].filter((path) => existsSync(join(dir, path)))).toEqual([]);
    expect(existsSync(join(dir, 'packages/kit/src/index.ts')) && existsSync(join(dir, 'src/cli.ts'))).toBe(true);
  });
  it('exits 0 and says nothing on a tree that has no build yet', () => {
    const result = node('clean.mjs', tree({ 'src/cli.ts': 'x\n' }));
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toBe('');
  });
});

// B1 (Р-2): `npm run build` of a copy that holds the leftovers of renamed files leaves none of them in dist/, and the guard of the package passes.
describe('build (B1)', () => {
  it('B1 leaves no file nobody builds any more, in dist/ and in the copy of the modules', () => {
    const dir = tempDir();
    trees.push(dir);
    const listed = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: root, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);
    for (const path of listed.filter((p) => existsSync(join(root, p)))) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      cpSync(join(root, path), join(dir, path));
    }
    symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
    const leftovers = ['dist/old-name.js', 'dist/gone/nested.js', 'packages/map/dist/old-name.js', 'packages/kit/dist/old-kit.js'];
    writeTree(dir, Object.fromEntries(leftovers.map((path) => [path, 'export {};\n'])));
    const built = run('npm', ['run', 'build'], dir, home, { HUSKY: '0' });
    expect(built.status, built.stderr).toBe(0);
    const left = [...leftovers, 'dist/map/old-name.js', 'dist/kit/old-kit.js'].filter((path) => existsSync(join(dir, path)));
    expect(left).toEqual([]);
    expect(readFileSync(join(dir, 'dist/build-info.js'), 'utf8')).toMatch(/^export const BUILT = '\d{4}-\d{2}-\d{2}';\n$/);
    const checked = node('check-pack.mjs', dir);
    expect(checked.status, checked.stderr).toBe(0);
  }, 180_000);
});

// D1 (Р-6): the date of the build is the UTC day, one build one date on any machine.
describe('stamp-build (D1)', () => {
  it('D1 writes the UTC day of the build into dist/build-info.js, in a zone where the local day is the next one', () => {
    const copy = tempDir();
    trees.push(copy);
    cpSync(join(root, 'dist'), join(copy, 'dist'), { recursive: true });
    writeFileSync(join(copy, 'package.json'), JSON.stringify({ ...readPackage(), version: '9.9.9-sentinel' }));
    const clock = join(root, 'test', 'fixtures', 'clock-2031.mjs');
    const env = { TZ: 'Pacific/Kiritimati' };
    // positive control: in that zone, at that instant, the local day is the 4th
    const local = run(process.execPath, ['--import', clock, '-p', 'new Date().toString().slice(0, 15)'], root, home, env);
    expect(local.stdout.trim(), local.stderr).toBe('Tue Feb 04 2031');
    const stamped = run(process.execPath, ['--import', clock, join(root, 'scripts', 'stamp-build.mjs'), '--root', copy], root, home, env);
    expect(stamped.status, stamped.stderr).toBe(0);
    expect(readFileSync(join(copy, 'dist/build-info.js'), 'utf8')).toBe("export const BUILT = '2031-02-03';\n");
    const version = runCli(binPath(copy), ['--version']);
    expect(version.stdout, version.stderr).toBe('9.9.9-sentinel (built 2031-02-03)\n');
  });
});

// D4: the strings of the sheets and of the theme script, made from the files of the kit by `npm run build:kit` into packages/kit/dist/sheets.js.
describe('build-kit-sheets (D4)', () => {
  const KIT_FILES: Record<string, string> = {
    'packages/kit/fonts/fonts.css': 'a{src:url(./x.woff2)}\n',
    'packages/kit/tokens/tokens.css': ':root{--a:1}\n',
    'packages/kit/styles/reset.css': 'body{margin:0}\n',
    'packages/kit/styles/base.css': '.wa-btn{content:"`${not}\\n"}\u2028\n',
    'packages/kit/theme.js': 'var s="</scr"+"ipt>";\n',
  };
  const NAMES = { 'packages/kit/fonts/fonts.css': 'FONTS_CSS', 'packages/kit/tokens/tokens.css': 'TOKENS_CSS', 'packages/kit/styles/reset.css': 'RESET_CSS', 'packages/kit/styles/base.css': 'BASE_CSS', 'packages/kit/theme.js': 'THEME_JS' };

  it('writes one string per file of the kit, the text of the file as it is, and the declarations of the five', async () => {
    const dir = tree(KIT_FILES);
    const result = node('build-kit-sheets.mjs', dir);
    expect(result.status, result.stderr).toBe(0);
    const made = (await import(`${pathToFileURL(join(dir, 'packages/kit/dist/sheets.js')).href}`)) as Record<string, string>;
    expect(Object.keys(made).sort()).toEqual(Object.values(NAMES).sort());
    for (const [file, name] of Object.entries(NAMES)) expect(made[name], name).toBe(KIT_FILES[file]);
    const declared = readFileSync(join(dir, 'packages/kit/dist/sheets.d.ts'), 'utf8');
    for (const name of Object.values(NAMES)) expect(declared).toContain(`export declare const ${name}: string;`);
  });
  for (const file of Object.keys(KIT_FILES)) {
    it(`exits 1 and names the file when ${file} is missing`, () => {
      const files = { ...KIT_FILES };
      delete files[file];
      const result = node('build-kit-sheets.mjs', tree(files));
      expect(result.status, result.stderr).toBe(1);
      expect(result.stderr).toContain(`${file} is missing`);
    });
  }
});
