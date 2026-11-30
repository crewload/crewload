import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readText, root, run, tempDir, writeTree } from './helpers.js';

// F4: the two husky hooks, run as real shell processes (`sh -e`, as husky runs them) in temporary
// git repositories. The only substitute is a stub `npm`/`npx` on PATH that records its argv and does
// nothing else (precedent: typelessity/scripts/test-pre-push-routing.sh); the logic of the hook is the real file.
const CONTRACT = ['build', 'test', 'test:net', 'test:e2e', 'lint', 'typecheck', 'check:invariants', 'check:pack', 'check:paths'];

let base: string;
let home: string;
let stubs: string;
let log: string;

beforeAll(() => {
  base = tempDir();
  home = join(base, 'home');
  stubs = join(base, 'stubs');
  log = join(base, 'calls.log');
  mkdirSync(home);
  mkdirSync(stubs);
  const stub = '#!/bin/sh\necho "$(basename "$0") $*" >> "$STUB_LOG"\n[ "$(basename "$0") $*" = "$STUB_FAIL" ] && exit 1\nexit 0\n';
  for (const name of ['npm', 'npx']) {
    writeFileSync(join(stubs, name), stub);
    chmodSync(join(stubs, name), 0o755);
  }
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

function git(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  return run('git', args, cwd, home, env);
}

function calls(): string[] {
  return existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
}

function stubEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { PATH: `${stubs}:${process.env.PATH}`, STUB_LOG: log, ...extra };
}

// A fresh repository with the hook copied in (the hook file is the real one, byte for byte).
function repoWith(hook: 'pre-commit' | 'pre-push', config = ''): string {
  rmSync(log, { force: true });
  const dir = tempDir();
  git(['init', '-b', 'main', '-q'], dir);
  writeTree(dir, { [`.husky/${hook}`]: readText(`.husky/${hook}`) });
  writeFileSync(join(home, '.gitconfig'), config);
  return dir;
}

const GOOD = '[user]\n\tname = T\n\temail = info@webappski.com\n';
const BAD = '[user]\n\tname = T\n\temail = x@example.invalid\n';

describe('pre-commit (S14)', () => {
  const runHook = (dir: string, extra: NodeJS.ProcessEnv = {}) => run('sh', ['-e', join(dir, '.husky/pre-commit')], dir, home, stubEnv(extra));

  it('the first line is the marker (husky stays silent about a missing hook file)', () => {
    expect(readText('.husky/pre-commit').split('\n')[0]).toBe('# crewload pre-commit v1');
  });
  it('the allow-list in the text is exactly the project address', () => {
    const addresses = new Set(readText('.husky/pre-commit').match(/[\w.+-]+@[\w-]+\.[\w.-]+/g));
    expect([...addresses]).toEqual(['info@webappski.com']);
  });
  it('runs lint-staged, typecheck and test, in this order, for the project address', () => {
    const result = runHook(repoWith('pre-commit', GOOD));
    expect(result.status).toBe(0);
    expect(calls()).toEqual(['npx --no-install lint-staged', 'npm run typecheck', 'npm test']);
  });

  const blocked: [string, string, NodeJS.ProcessEnv][] = [
    ['a foreign address in the config', BAD, {}],
    ['a foreign GIT_AUTHOR_EMAIL over a good config', GOOD, { GIT_AUTHOR_EMAIL: 'x@example.invalid' }],
    ['a foreign GIT_COMMITTER_EMAIL over a good config', GOOD, { GIT_COMMITTER_EMAIL: 'x@example.invalid' }],
    ['an address git detects itself (no config at all)', '', {}],
    ['an unset address (useConfigOnly)', '[user]\n\tuseConfigOnly = true\n', {}],
  ];
  for (const [name, config, env] of blocked) {
    it(`blocks ${name}: exit 1, nothing of the chain runs`, () => {
      const result = runHook(repoWith('pre-commit', config), env);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('BLOCKED');
      expect(calls()).toEqual([]);
    });
  }
  it('the message names the foreign address only in the foreign-address branch', () => {
    expect(runHook(repoWith('pre-commit', BAD)).stderr).toContain('x@example.invalid');
    expect(runHook(repoWith('pre-commit', '[user]\n\tuseConfigOnly = true\n')).stderr).toContain('unset');
  });
  it('a failing step stops the chain with exit 1', () => {
    const result = runHook(repoWith('pre-commit', GOOD), { STUB_FAIL: 'npm run typecheck' });
    expect(result.status).toBe(1);
    expect(calls()).toEqual(['npx --no-install lint-staged', 'npm run typecheck']);
  });
});

describe('pre-push (S15)', () => {
  const text = readText('.husky/pre-push');
  // The commands of the file in file order, as the stub records them.
  const commands = text
    .split('\n')
    .map((line) => /^\s*npm (run )?([\w:-]+)/.exec(line))
    .filter((m): m is RegExpExecArray => m !== null)
    .map((m) => (m[1] ? `npm run ${m[2]}` : `npm ${m[2]}`));

  // A repository with a bare remote; `git push --dry-run` runs the hook with the real stdin and sends nothing.
  function push(refs: string[], branch = 'main', extra: NodeJS.ProcessEnv = {}) {
    const dir = repoWith('pre-push', GOOD);
    const remote = join(base, `remote-${Math.random().toString(36).slice(2)}.git`);
    git(['init', '--bare', '-q', remote], dir);
    git(['checkout', '-q', '-b', branch], dir);
    git(['commit', '-q', '--allow-empty', '-m', 'x'], dir);
    git(['tag', 'v1'], dir);
    // Git runs only executable hooks: the wrapper does what husky's own wrapper does (`sh -e <file> "$@"`).
    const wrapper = join(dir, 'wrapper', 'pre-push');
    writeTree(dir, { 'wrapper/pre-push': `#!/bin/sh\nexec sh -e "${join(dir, '.husky/pre-push')}" "$@"\n` });
    chmodSync(wrapper, 0o755);
    git(['config', 'core.hooksPath', join(dir, 'wrapper')], dir);
    return git(['push', '--dry-run', remote, ...refs], dir, stubEnv(extra));
  }

  it('the first line is the marker', () => {
    expect(text.split('\n')[0]).toBe('# crewload pre-push v1');
  });
  it('every step is an npm command a stub can see, check:paths first, the nine contract names all present', () => {
    expect(commands[0]).toBe('npm run check:paths');
    const names = commands.map((c) => c.replace(/^npm (run )?/, ''));
    for (const name of CONTRACT) expect(names).toContain(name);
    expect(commands.at(-1)).toBe('npm test');
    expect(commands.filter((c) => c === 'npm test')).toHaveLength(2);
  });
  it('the Playwright suite of the Linux image runs once, right after the network guard and before the repeat for main (S8b)', () => {
    expect(commands.filter((c) => c === 'npm run test:e2e')).toHaveLength(1);
    expect(commands.indexOf('npm run test:e2e')).toBe(commands.indexOf('npm run test:net') + 1);
    expect(commands.indexOf('npm run test:e2e')).toBeLessThan(commands.lastIndexOf('npm test'));
  });
  it('a tag-only push runs nothing and passes', () => {
    expect(push(['v1']).status).toBe(0);
    expect(calls()).toEqual([]);
  });
  it('a push to main runs every command of the file in file order, the tests twice', () => {
    expect(push(['main']).status).toBe(0);
    expect(calls()).toEqual(commands.map((c) => c.replace(/^npm/, 'npm')));
  });
  it('a push of another branch runs the matrix once (without the repeat for main)', () => {
    expect(push(['feature'], 'feature').status).toBe(0);
    expect(calls()).toEqual(commands.slice(0, -1));
  });
  it('a branch with a tag runs the full matrix', () => {
    expect(push(['main', 'v1']).status).toBe(0);
    expect(calls()).toEqual(commands);
  });
  for (const step of [...new Set(commands)]) {
    it(`a failing "${step}" fails the push and stops the later steps`, () => {
      const result = push(['main'], 'main', { STUB_FAIL: step });
      expect(result.status).not.toBe(0);
      const seen = calls();
      expect(seen.at(-1)).toBe(step);
      expect(seen.length).toBe(commands.indexOf(step) + 1);
    });
  }
  it('the hook file is the real one in the repository (the root is not a copy)', () => {
    expect(existsSync(join(root, '.husky/pre-push'))).toBe(true);
  });
});
