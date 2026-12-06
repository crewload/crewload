#!/usr/bin/env node
// Copies the build of each module (packages/<name>/dist, made by `npm run build:<name>`) into dist/<name>/, so that the package
// ships the very bytes the web repository gets from the copier (vendor.mjs). Only the .js files go: a declaration file in the
// package is refused by check:pack. The target folders are emptied first, so a file the module no longer builds does not stay.
// The two faces of the page and the licence that goes with them (OFL) are copied the same way into dist/assets/fonts/ (D4): the page
// asks nothing from outside, so the server serves them from the package.
//   node scripts/copy-modules.mjs [--root <dir>]      (npm run build runs it after `tsc -p tsconfig.build.json`)
// Exit 0 copied, 1 a module build or a font file is missing (the message names the command or the file).
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODULES = { kit: 'packages/kit/dist', map: 'packages/map/dist' };
export const FONTS = { from: 'packages/kit/fonts', to: 'dist/assets/fonts', files: ['jetbrains-mono-latin.woff2', 'montserrat-latin.woff2', 'OFL.txt'] };

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  for (const [name, build] of Object.entries(MODULES)) {
    if (!existsSync(join(root, build, 'index.js'))) {
      console.error(`copy-modules: ${build}/index.js is missing: run \`npm run build:${name}\``);
      process.exit(1);
    }
  }
  for (const name of FONTS.files) {
    if (!existsSync(join(root, FONTS.from, name))) {
      console.error(`copy-modules: ${FONTS.from}/${name} is missing`);
      process.exit(1);
    }
  }
  for (const [name, build] of Object.entries(MODULES)) {
    const target = join(root, 'dist', name);
    rmSync(target, { recursive: true, force: true });
    for (const file of readdirSync(join(root, build), { recursive: true }).filter((f) => f.endsWith('.js')).sort()) {
      mkdirSync(dirname(join(target, file)), { recursive: true });
      cpSync(join(root, build, file), join(target, file));
    }
  }
  rmSync(join(root, FONTS.to), { recursive: true, force: true });
  mkdirSync(join(root, FONTS.to), { recursive: true });
  for (const name of FONTS.files) cpSync(join(root, FONTS.from, name), join(root, FONTS.to, name));
}

main();
