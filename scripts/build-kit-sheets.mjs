#!/usr/bin/env node
// Makes the strings the page is built from: the four sheets of the screen kit (fonts, tokens, resets, components) and the theme script,
// each the text of its file as it is, into packages/kit/dist/sheets.js (and its declarations). The kit's build holds them, so the copy
// the package ships (dist/kit/sheets.js, scripts/copy-modules.mjs) and the copy the web repository gets from the copier are the same bytes.
//   node scripts/build-kit-sheets.mjs [--root <dir>]      (npm run build:kit runs it after `tsc -p packages/kit/tsconfig.build.json`)
// Exit 0 written, 1 a file of the kit is missing (the message names it).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// The export of each string, and the file of the kit it holds.
export const SHEETS = {
  FONTS_CSS: 'packages/kit/fonts/fonts.css',
  TOKENS_CSS: 'packages/kit/tokens/tokens.css',
  RESET_CSS: 'packages/kit/styles/reset.css',
  BASE_CSS: 'packages/kit/styles/base.css',
  THEME_JS: 'packages/kit/theme.js',
};

function main() {
  const args = process.argv.slice(2);
  const at = args.indexOf('--root');
  const root = resolve(at >= 0 ? args[at + 1] : fileURLToPath(new URL('..', import.meta.url)));
  for (const file of Object.values(SHEETS)) {
    if (!existsSync(join(root, file))) {
      console.error(`build-kit-sheets: ${file} is missing`);
      process.exit(1);
    }
  }
  const note = '// Made by scripts/build-kit-sheets.mjs from the files of the screen kit. Do not edit.\n';
  const names = Object.keys(SHEETS);
  // JSON.stringify is a string literal of JavaScript for any text: the file is carried as it is, quotes and backticks included.
  const code = names.map((name) => `export const ${name} = ${JSON.stringify(readFileSync(join(root, SHEETS[name]), 'utf8'))};\n`).join('');
  const dist = join(root, 'packages/kit/dist');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'sheets.js'), note + code);
  writeFileSync(join(dist, 'sheets.d.ts'), note + names.map((name) => `export declare const ${name}: string;\n`).join(''));
}

main();
