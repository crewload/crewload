import { readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../vitest.config.js';
import { RULES } from '../scripts/check-invariants.mjs';
import { readPackage, readText, root, run, tempDir, writeTree } from './helpers.js';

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
    ['issue template', '.github/ISSUE_TEMPLATE/planted.yml'],
  ];
  for (const rule of RULES) {
    for (const [place, path] of places) {
      it(`finds "${rule.id}" in ${place}`, () => {
        const dir = tree({ ...clean, [path]: `line one\nsay ${rule.example} here\n` });
        const result = node('check-invariants.mjs', dir);
        expect(result.status).toBe(1);
        expect(result.stderr).toContain(`${path}:2:`);
      });
    }
  }

  // S42 (finding C0-05): the forms the first edition of the regular expressions missed, per rule, written here from
  // the list of the product rules (not taken from `rule.example`). Every positive form sits on its own line of
  // src/planted.ts; the prose forms that must stay allowed are planted in a second tree.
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

  it('exits 2 when src/ is missing', () => {
    expect(node('check-invariants.mjs', tree({ 'README.md': '# x\n' })).status).toBe(2);
  });
  it('exits 2 when README.md is missing', () => {
    expect(node('check-invariants.mjs', tree({ 'src/cli.ts': 'x\n' })).status).toBe(2);
  });
});

describe('check:pack (S12)', () => {
  // A copy of the real package files: the guard looks at what `npm pack` would ship from this tree.
  function packTree(change: (pkg: Record<string, unknown>) => void = () => {}, extra: Record<string, string> = {}): string {
    const pkg = readPackage() as Record<string, unknown>;
    change(pkg);
    return tree({
      'package.json': `${JSON.stringify(pkg, null, 2)}\n`,
      'README.md': readText('README.md'),
      LICENSE: readText('LICENSE'),
      'SECURITY.md': readText('SECURITY.md'),
      'dist/cli.js': '#!/usr/bin/env node\n',
      ...extra,
    });
  }

  it('passes on the real tree (the build ran in pretest)', () => {
    const result = node('check-pack.mjs');
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/pack: \d+ files/);
  });
  it('passes on a clean copy (positive control)', () => {
    expect(node('check-pack.mjs', packTree()).status).toBe(0);
  });

  const scripts = (name: string) => (pkg: Record<string, unknown>) => {
    pkg.scripts = { ...(pkg.scripts as object), [name]: 'node x.js' };
  };
  for (const name of ['preinstall', 'install', 'postinstall']) {
    it(`fails on a ${name} script`, () => {
      const result = node('check-pack.mjs', packTree(scripts(name)));
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(name);
    });
  }
  it('fails on .env listed in files', () => {
    const dir = packTree((pkg) => {
      pkg.files = [...(pkg.files as string[]), '.env'];
    }, { '.env': 'SECRET=1\n' });
    const result = node('check-pack.mjs', dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('.env');
  });
  it('fails on test/ listed in files', () => {
    const dir = packTree((pkg) => {
      pkg.files = [...(pkg.files as string[]), 'test'];
    }, { 'test/x.js': 'x\n' });
    const result = node('check-pack.mjs', dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('test/x.js');
  });
  it('fails on dist/test/x.js', () => {
    expect(node('check-pack.mjs', packTree(undefined, { 'dist/test/x.js': 'x\n' })).status).toBe(1);
  });
  it('fails on a native addon', () => {
    expect(node('check-pack.mjs', packTree(undefined, { 'dist/x.node': 'x\n' })).status).toBe(1);
  });
  it('fails on runtime dependencies', () => {
    const dir = packTree((pkg) => {
      pkg.dependencies = { left: '1.0.0' };
    });
    expect(node('check-pack.mjs', dir).status).toBe(1);
  });
  it('fails on private: false', () => {
    const dir = packTree((pkg) => {
      pkg.private = false;
    });
    expect(node('check-pack.mjs', dir).status).toBe(1);
  });
  it('fails when dist/ is missing', () => {
    const dir = packTree();
    rmSync(join(dir, 'dist'), { recursive: true });
    const result = node('check-pack.mjs', dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('dist/cli.js');
  });
  it('fails on an engines.node other than >=22', () => {
    const dir = packTree((pkg) => {
      pkg.engines = { node: '>=18' };
    });
    expect(node('check-pack.mjs', dir).status).toBe(1);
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

  // S43: the five states of the source of Claude Code are known to the guard; a typo is refused.
  for (const state of ['claude-ok', 'claude-not-found', 'claude-version-too-old', 'claude-bad-output', 'claude-timeout']) {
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
});

describe('no skipped or focused tests (S20)', () => {
  // Written in pieces: this file must not contain the markers it looks for.
  const markers = new RegExp(`\\.(on${'ly'}|ski${'p'}|to${'do'})\\b|ski${'pIf'}|run${'If'}`);

  function find(dir: string): string[] {
    const hits: string[] = [];
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) hits.push(...find(full));
      else if (markers.test(readFileSync(full, 'utf8'))) hits.push(full);
    }
    return hits;
  }

  it('the real test/ directory has none', () => {
    expect(find(join(root, 'test'))).toEqual([]);
  });
  it('the finder sees a planted one (positive control)', () => {
    const dir = tree({ 'test/a.test.ts': `it.${'only'}('x', () => {});\n` });
    expect(find(join(dir, 'test'))).toHaveLength(1);
  });
  it('the config forbids focused tests', () => {
    expect(config.test?.allowOnly).toBe(false);
  });
});
