#!/usr/bin/env node
// Package content guard. Looks at what `npm pack` would put into the tarball and at package.json.
// The white list is written here, not taken from the `files` field: a bad entry in `files`
// (.env, test) must not pass by construction.
// Run `npm run build` first: the tarball must hold dist/. `--ignore-scripts` keeps `prepare` out of the output.
// Usage: node scripts/check-pack.mjs [--root <dir>]. Exit 0 clean, 1 violation, 2 cannot read the pack.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ALLOWED_FILES = ['package.json', 'README.md', 'LICENSE', 'SECURITY.md'];
export const REQUIRED_FILES = ['dist/cli.js', ...ALLOWED_FILES];
export const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall'];

// dist/**/*.js, except dist/test/ and dist/src/ (a wrong rootDir would put the sources there).
export function isAllowed(path) {
  if (ALLOWED_FILES.includes(path)) return true;
  if (!path.startsWith('dist/') || !path.endsWith('.js')) return false;
  return !path.startsWith('dist/test/') && !path.startsWith('dist/src/');
}

export function violations(packed, pkg) {
  const problems = [];
  for (const path of packed) if (!isAllowed(path)) problems.push(`not allowed in the package: ${path}`);
  for (const path of packed) if (path.endsWith('.node')) problems.push(`native addon in the package: ${path}`);
  for (const path of REQUIRED_FILES) if (!packed.includes(path)) problems.push(`missing from the package: ${path}`);
  for (const name of INSTALL_SCRIPTS) if (pkg.scripts && name in pkg.scripts) problems.push(`install script in package.json: ${name}`);
  if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) problems.push('package.json has runtime dependencies');
  if (pkg.engines?.node !== '>=22') problems.push('package.json: engines.node must be >=22');
  if (pkg.private !== true) problems.push('package.json: private is not true (it stays true until the publish card)');
  return problems;
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const pack = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8' });
  let packed;
  try {
    packed = JSON.parse(pack.stdout)[0].files.map((f) => f.path);
  } catch {
    console.error(`check-pack: cannot read the output of npm pack (exit ${pack.status}):\n${pack.stderr}`);
    process.exit(2);
  }
  const problems = violations(packed, pkg);
  for (const p of problems) console.error(`check-pack: ${p}`);
  console.log(`pack: ${packed.length} files`);
  if (problems.length > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
