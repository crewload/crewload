#!/usr/bin/env node
// Removes everything `npm run build` makes: dist/ and the two module builds (packages/map/dist, packages/kit/dist).
// tsc never deletes what a renamed source leaves behind, and that file would ship in the package; so the build starts from nothing.
//   node scripts/clean.mjs [--root <dir>]      (npm run build runs it first)
// Exit 0 always: a tree with no build yet is already clean.
import { rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUILT_DIRS = ['dist', 'packages/map/dist', 'packages/kit/dist'];

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  for (const dir of BUILT_DIRS) rmSync(join(root, dir), { recursive: true, force: true });
}

main();
