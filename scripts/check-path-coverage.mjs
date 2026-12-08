#!/usr/bin/env node
// Path catalogue guard. docs/e2e-paths.catalogue.json lists the paths of the product (path x input x state).
// A row is green only when a Vitest test carries its tag `@path:<id>` in the TITLE of the test itself
// (status covered), or the founder accepted the missing test in writing (status accepted).
// A port of the typelessity guard, not a copy: no `consent`. A tag counts in the title of a Vitest test
// (listed by `vitest list`, without --json <path>: that flag writes into the path) and in the title of a
// Playwright test (listed by `playwright test --list`, only when the root has a playwright.config.ts).
// Usage: node scripts/check-path-coverage.mjs [--root <dir>]. Exit 0 clean, 1 problems, 2 cannot list tests.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const INPUTS = ['cli', 'data', 'pointer', 'keyboard', 'touch'];
export const STATES = [
  'none',
  'claude-ok',
  'claude-not-found',
  'claude-version-too-old',
  'claude-bad-output',
  'claude-timeout',
  'claude-stopped',
  'server',
  'map-default',
  'map-branch-window',
  'map-many',
  'map-empty',
  'map-loading',
  'map-compact',
  'map-reduced-motion',
  'map-motion-on',
  'map-depth-5',
  'map-depth-8',
  'map-queue',
  'waiting-some',
  'waiting-none',
  'notify-error',
  'stuck',
  'session-failed',
  'no-journal',
];
export const STATUSES = ['covered', 'open', 'accepted'];
export const FIELDS = ['id', 'path', 'input', 'state', 'tag', 'status', 'paid', 'touches'];
export const TAG_RE = /@path:([\w-]+)/g;
export const CATALOGUE = 'docs/e2e-paths.catalogue.json';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage']);

function walk(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
}

// A `touches` entry is a path of a file or a glob with `*`; it must match at least one file.
function touchMatches(entry, files) {
  if (!entry.includes('*')) return files.includes(entry);
  const re = new RegExp(`^${entry.split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  return files.some((f) => re.test(f));
}

// Leaf titles of the tests that Vitest lists: `file > describe > test title` -> the last segment.
export function listLeaves(root, vitestBin) {
  const run = spawnSync(process.execPath, [vitestBin, 'list'], { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) return { error: `vitest list exit ${run.status}\n${run.stderr}` };
  const leaves = run.stdout
    .split('\n')
    .filter((l) => l.includes(' > '))
    .map((l) => ({ file: l.split(' > ')[0], title: l.split(' > ').slice(-1)[0] }));
  return { leaves };
}

// Leaf titles of the tests that Playwright lists. Only a test that runs counts: `skip` and `fixme` are listed
// with the expected status `skipped` (a `fail` is a marker for the scan of the S20 test, the list shows it as a
// test that runs). No config means no Playwright suite and nothing to list; a config with no test in it is an
// empty list; anything else Playwright reports (a spec that cannot be loaded, a broken config) is a refusal.
export function listPlaywrightLeaves(root, playwrightCli) {
  if (!existsSync(join(root, 'playwright.config.ts'))) return { leaves: [] };
  if (!existsSync(playwrightCli)) return { error: 'playwright.config.ts is there, but @playwright/test is not installed (run npm ci)' };
  const run = spawnSync(process.execPath, [playwrightCli, 'test', '--list', '--reporter=json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  let report;
  try {
    report = JSON.parse(run.stdout);
  } catch {
    return { error: `playwright test --list exit ${run.status}, no JSON report\n${run.stderr}` };
  }
  const problems = (report.errors ?? []).filter((e) => !/^Error: No tests found\b/.test(e.message ?? ''));
  if (problems.length > 0) return { error: `playwright test --list exit ${run.status}\n${problems.map((e) => e.message).join('\n')}` };
  const leaves = [];
  const visit = (suite) => {
    for (const spec of suite.specs ?? []) {
      if (spec.tests.some((t) => t.expectedStatus === 'passed')) leaves.push({ file: suite.file ?? spec.file, title: spec.title });
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  for (const suite of report.suites ?? []) visit(suite);
  return { leaves };
}

export function check(root, leaves) {
  const problems = [];
  const files = [];
  walk(root, files);
  const rel = files.map((f) => relative(root, f));
  let rows;
  try {
    rows = JSON.parse(readFileSync(join(root, CATALOGUE), 'utf8'));
  } catch (e) {
    return { rows: [], problems: [`${CATALOGUE}: cannot read (${e.message})`] };
  }
  const ids = new Set();
  const tagged = new Map();
  for (const leaf of leaves) {
    for (const m of leaf.title.matchAll(TAG_RE)) tagged.set(m[1], leaf.file);
  }
  for (const row of rows) {
    const where = `row ${row.id ?? '?'}`;
    for (const f of FIELDS) if (!(f in row)) problems.push(`${where}: field ${f} is missing`);
    if (ids.has(row.id)) problems.push(`${where}: duplicate id`);
    ids.add(row.id);
    if (!INPUTS.includes(row.input)) problems.push(`${where}: input must be ${INPUTS.join('|')}`);
    if (!STATES.includes(row.state)) problems.push(`${where}: state must be ${STATES.join('|')}`);
    if (!STATUSES.includes(row.status)) problems.push(`${where}: status must be ${STATUSES.join('|')}`);
    if (row.tag !== `@path:${row.id}`) problems.push(`${where}: tag must be @path:${row.id}`);
    if (typeof row.paid !== 'boolean') problems.push(`${where}: paid must be true or false`);
    if (!Array.isArray(row.touches) || row.touches.length === 0) problems.push(`${where}: touches must be a non-empty array`);
    else for (const t of row.touches) if (!touchMatches(t, rel)) problems.push(`${where}: touches ${t} matches no file`);
    if (row.status === 'covered' && !tagged.has(row.id)) {
      problems.push(`${where}: covered, but no test title carries ${row.tag}`);
    } else if (row.status === 'open') {
      problems.push(`${where}: open, no test and the founder has not accepted its absence`);
    } else if (row.status === 'accepted') {
      const a = row.accepted;
      if (!a || a.by !== 'founder' || !/^\d{4}-\d{2}-\d{2}$/.test(a.date ?? '') || !a.reason) {
        problems.push(`${where}: accepted without {by: "founder", date: YYYY-MM-DD, reason}`);
      }
    }
  }
  for (const id of tagged.keys()) if (!ids.has(id)) problems.push(`tag @path:${id} has no row in the catalogue`);
  return { rows, problems };
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const selfRoot = fileURLToPath(new URL('..', import.meta.url));
  const root = resolve(at >= 0 ? args[at + 1] : selfRoot);
  const vitestBin = join(selfRoot, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitestBin)) {
    console.error('check-path-coverage: vitest is not installed (run npm ci)');
    process.exit(2);
  }
  const listed = listLeaves(root, vitestBin);
  if (listed.error) {
    console.error(`check-path-coverage: cannot list the tests: ${listed.error}`);
    process.exit(2);
  }
  const playwright = listPlaywrightLeaves(root, join(selfRoot, 'node_modules', '@playwright', 'test', 'cli.js'));
  if (playwright.error) {
    console.error(`check-path-coverage: cannot list the Playwright tests: ${playwright.error}`);
    process.exit(2);
  }
  const { rows, problems } = check(root, [...listed.leaves, ...playwright.leaves]);
  for (const p of problems) console.error(`check-path-coverage: ${p}`);
  const count = (s) => rows.filter((r) => r.status === s).length;
  console.log(`path catalogue: ${rows.length} rows — ${count('covered')} covered, ${count('open')} open, ${count('accepted')} accepted; ${problems.length} problem(s)`);
  if (problems.length > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
