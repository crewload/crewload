#!/usr/bin/env node
// Product invariants guard (rules 1-5 of the product). Fails when the public surface of the repository
// names something the product must never offer: a ranking of people, voting on estimates,
// a person-level field, a code-access scope.
// Scope: src/, README.md, CHANGELOG.md, test/fixtures/, package.json, SECURITY.md, .github/ISSUE_TEMPLATE/ and the module of the
// map (packages/map/src, fixtures, harness): of `packages/` only text of a known kind is read, built pages of the
// stand (packages/map/harness/out) and binary files (fonts) are not source.
// CLAUDE.md is not scanned: it names the forbidden words to forbid them.
// Usage: node scripts/check-invariants.mjs [--root <dir>]. Exit 0 clean, 1 finding, 2 nothing to scan.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Case-insensitive. `example` is a violation of the rule; the tests plant it in every place of the scope. A rule with
// `scope` (path prefixes) is read only there; the tests of such a rule name its places by hand.
export const RULES = [
  {
    id: 'ranking-of-people',
    re: /leader[ _-]?boards?|top( \d+)? (performers?|developers?|contributors?)|best (developer|performer)|rank(ing|ed)? (of )?(people|developers|engineers)|(developer|productivity|velocity)[ _-]?score|velocity per (person|developer)/i,
    example: 'leaderboard',
  },
  {
    id: 'estimate-voting',
    re: /planning.?poker|reveal(ed)? cards?|\bvotes?\b/i,
    example: 'planning poker',
  },
  {
    id: 'person-level-field',
    re: /(assignee|owner|person|user)[_-]?(name|email|score|rank|velocity|load|productivity)|displayName|emailAddress|avatarUrls/i,
    example: 'assignee_email',
  },
  {
    id: 'code-access-scope',
    re: /read:repo|write:jira|manage:jira|contents:read/i,
    example: 'read:repo',
  },
  // Product rule 6 (FB-97): the product never reads the credentials of an agent. The file by its name (`.credentials.json`,
  // `auth.json`) anywhere in the code, since the path is often built in two parts (`join(codexHome, 'auth.json')`); the word
  // "credentials" only on a line that names `.claude` or `.codex`, in either order. A rule of text: it does not see a path put
  // together at run time, nor the macOS keychain, nor an environment variable. `scope` limits it to the code of the package
  // (the README of the product may promise that these files are never read).
  {
    id: 'agent-credential-files',
    re: /\.credentials\.json|\bauth\.json\b|\.(claude|codex)\b.*\bcredentials?\b|\bcredentials?\b.*\.(claude|codex)\b/i,
    example: '.credentials.json',
    scope: ['src/', 'packages/kit/src/', 'packages/map/src/'],
  },
];

// Directories are walked, files are read as they are. Missing entries are skipped (the repository grows).
export const SCOPE = {
  dirs: [
    'packages/kit',
    'packages/kit/test/fixtures',
    'src',
    'test/fixtures',
    '.github/ISSUE_TEMPLATE',
    'packages/map/src',
    'packages/map/fixtures',
    'packages/map/harness',
  ],
  files: ['README.md', 'package.json', 'SECURITY.md', 'CHANGELOG.md'],
  // Not source: pages the stands build, the built screen kit and its tests.
  skip: ['packages/map/harness/out', 'packages/kit/harness/out', 'packages/kit/dist', 'packages/kit/test'],
  // Under `packages/` only these kinds are read (a font or an unknown file is not text of the product).
  packagesText: ['.ts', '.mjs', '.js', '.json', '.html', '.css', '.md'],
};

function walk(root, dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    const rel = relative(root, full).split(sep).join('/');
    if (statSync(full).isDirectory()) {
      if (!SCOPE.skip.includes(rel)) walk(root, full, out);
    } else if (!rel.startsWith('packages/') || SCOPE.packagesText.includes(extname(name))) {
      out.push(full);
    }
  }
}

export function scan(root) {
  const files = [];
  for (const dir of SCOPE.dirs) if (existsSync(join(root, dir))) walk(root, join(root, dir), files);
  for (const file of SCOPE.files) if (existsSync(join(root, file))) files.push(join(root, file));
  const findings = [];
  for (const file of files) {
    const rel = relative(root, file).split(sep).join('/');
    const rules = RULES.filter((rule) => rule.scope === undefined || rule.scope.some((prefix) => rel.startsWith(prefix)));
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, index) => {
        for (const rule of rules) {
          const match = rule.re.exec(line);
          if (match) findings.push({ file: rel, line: index + 1, rule: rule.id, text: match[0] });
        }
      });
  }
  return { scanned: files.length, findings };
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  if (!existsSync(join(root, 'src')) || !existsSync(join(root, 'README.md'))) {
    console.error(`check-invariants: nothing to scan: src/ or README.md is missing in ${root}`);
    process.exit(2);
  }
  const { scanned, findings } = scan(root);
  for (const f of findings) console.error(`${f.file}:${f.line}: ${f.rule}: "${f.text}"`);
  console.log(`scanned ${scanned} files`);
  if (findings.length > 0) {
    console.error(`check-invariants: ${findings.length} finding(s)`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
