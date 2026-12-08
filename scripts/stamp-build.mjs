#!/usr/bin/env node
// Writes the day of the build into dist/build-info.js, over the stub tsc made from src/build-info.ts; `crewload --version` prints it.
// The day is the UTC day: one build is one date on every machine, whatever zone it stands in.
//   node scripts/stamp-build.mjs [--root <dir>]      (npm run build runs it last)
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  const day = new Date().toISOString().slice(0, 10);
  writeFileSync(join(root, 'dist', 'build-info.js'), `export const BUILT = '${day}';\n`);
}

main();
