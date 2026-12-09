#!/usr/bin/env node
// Package content guard. Looks at what `npm pack` would put into the tarball and at package.json.
// The white list is written here, not taken from the `files` field: a bad entry in `files`
// (.env, test) must not pass by construction.
// Run `npm run build` first: the tarball must hold dist/. `--ignore-scripts` keeps `prepack` and `postpack` from
// running. npm 10 (the one Node 22 ships) runs `prepare` all the same and by default prints it into the stdout of
// `pack`; `--foreground-scripts=false` keeps that output out of the JSON read here.
// Usage: node scripts/check-pack.mjs [--root <dir>]. Exit 0 clean, 1 violation, 2 cannot read the pack.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The two faces of the page and their licence ride in the package, three exact paths and no pattern (D4): a fourth file in dist/assets/ is refused.
export const FONT_FILES = ['dist/assets/fonts/jetbrains-mono-latin.woff2', 'dist/assets/fonts/montserrat-latin.woff2', 'dist/assets/fonts/OFL.txt'];
export const ALLOWED_FILES = ['package.json', 'README.md', 'LICENSE', 'SECURITY.md', ...FONT_FILES];
// dist/kit/ and dist/map/ are the copy of the module builds (scripts/copy-modules.mjs); the page of the server imports them,
// and the strings of its sheets (dist/kit/sheets.js) with them.
export const REQUIRED_FILES = ['dist/bin.js', 'dist/preflight.js', 'dist/cli.js', 'dist/build-info.js', 'dist/kit/index.js', 'dist/kit/sheets.js', 'dist/map/index.js', ...ALLOWED_FILES];
export const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall'];
// The one file of dist/ that no source builds: scripts/build-kit-sheets.mjs writes packages/kit/dist/sheets.js itself (D4).
export const NO_SOURCE = ['dist/kit/sheets.js'];

// dist/**/*.js, except dist/test/ and dist/src/ (a wrong rootDir would put the sources there).
export function isAllowed(path) {
  if (ALLOWED_FILES.includes(path)) return true;
  if (!path.startsWith('dist/') || !path.endsWith('.js')) return false;
  return !path.startsWith('dist/test/') && !path.startsWith('dist/src/');
}

// Every packed dist/**/*.js is the build of a source that is still there: dist/<p>.js of src/<p>.ts, dist/<name>/<p>.js (kit, map)
// of packages/<name>/src/<p>.ts. A file whose source was renamed or deleted is a leftover of an earlier build (Р-1); the message names it.
export function orphans(packed, root) {
  const problems = [];
  for (const path of packed) {
    if (!/^dist\/.+\.js$/.test(path) || NO_SOURCE.includes(path)) continue;
    const module = /^dist\/(kit|map)\/(.+)\.js$/.exec(path);
    const source = module ? `packages/${module[1]}/src/${module[2]}.ts` : path.replace(/^dist\//, 'src/').replace(/\.js$/, '.ts');
    if (!existsSync(join(root, source))) problems.push(`no source for ${path} (expected ${source})`);
  }
  return problems;
}

export function violations(packed, pkg) {
  const problems = [];
  for (const path of packed) if (!isAllowed(path)) problems.push(`not allowed in the package: ${path}`);
  for (const path of packed) if (path.endsWith('.node')) problems.push(`native addon in the package: ${path}`);
  for (const path of REQUIRED_FILES) if (!packed.includes(path)) problems.push(`missing from the package: ${path}`);
  for (const name of INSTALL_SCRIPTS) if (pkg.scripts && name in pkg.scripts) problems.push(`install script in package.json: ${name}`);
  if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) problems.push('package.json has runtime dependencies');
  if (pkg.engines?.node !== '>=22') problems.push('package.json: engines.node must be >=22');
  if ('private' in pkg) problems.push('package.json: private is set (npm refuses to publish a private package; the publish card took the key away)');
  return problems;
}

// The files `npm pack` would put into the tarball of `root`, or why they cannot be read. The one reader of the
// package: the guard and the test of the packed server use it, so both survive what npm 10 prints (see above).
export function readPack(root, env = process.env) {
  const flags = ['--dry-run', '--json', '--ignore-scripts', '--foreground-scripts=false'];
  const pack = spawnSync('npm', ['pack', ...flags], { cwd: root, encoding: 'utf8', env });
  try {
    return { files: JSON.parse(pack.stdout)[0].files.map((f) => f.path) };
  } catch {
    return { error: `cannot read the output of npm pack (exit ${pack.status}):\n${pack.stderr}\nstdout: ${pack.stdout?.slice(0, 300)}` };
  }
}

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const { files: packed, error } = readPack(root);
  if (error !== undefined) {
    console.error(`check-pack: ${error}`);
    process.exit(2);
  }
  const problems = [...violations(packed, pkg), ...orphans(packed, root)];
  for (const p of problems) console.error(`check-pack: ${p}`);
  console.log(`pack: ${packed.length} files`);
  if (problems.length > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
