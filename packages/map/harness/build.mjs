#!/usr/bin/env node
// Builds the pages of the stand of the map module into packages/map/harness/out (ignored by git) and
// writes manifest.json, the list the specs read. One template, so the pages differ only in what they are
// given. Every page is self-contained: the fonts are inlined as data: URIs, so a page opens from file://
// and draws with the repository's own files, never with a request to the outside world.
//   node packages/map/harness/build.mjs [--out <dir>]
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FONTS_DIR = join(HERE, 'fonts');

// fonts.css holds the latin rules Google serves for the mock, pointing at the files next to it. A page cannot
// carry a relative url (it is opened from out/ and from file://), so each file is inlined as a data: URI.
function inlinedFontsCss() {
  const css = readFileSync(join(FONTS_DIR, 'fonts.css'), 'utf8');
  const inlined = css.replace(
    /url\(\.\/([\w.-]+\.woff2)\)/g,
    (_, name) => `url(data:font/woff2;base64,${readFileSync(join(FONTS_DIR, name)).toString('base64')})`,
  );
  if (inlined === css || /url\(\./.test(inlined)) throw new Error('fonts.css: every font file must be inlined');
  return inlined;
}

// The fonts page: a sample per family, drawn in the weight the map uses, with a generic family behind it.
function fontsPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stand: fonts</title>
<style>
${inlinedFontsCss()}
body { margin: 24px; background: #0b1020; color: #e8ecf5; }
[data-font-sample="Montserrat"] { font: 600 15px 'Montserrat', serif; }
[data-font-sample="JetBrains Mono"] { font: 500 15px 'JetBrains Mono', serif; }
</style>
</head>
<body>
<p data-font-sample="Montserrat">Montserrat 600 — the label font of the map</p>
<p data-font-sample="JetBrains Mono">JetBrains Mono 500 — the figures font of the map</p>
</body>
</html>
`;
}

export function buildStand({ outDir }) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const pages = [{ name: 'fonts', file: 'fonts.html', html: fontsPage() }];
  for (const page of pages) writeFileSync(join(outDir, page.file), page.html);
  const manifest = { pages: pages.map(({ name, file }) => ({ name, file })) };
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--out');
  const outDir = resolve(at >= 0 ? process.argv[at + 1] : join(HERE, 'out'));
  const manifest = buildStand({ outDir });
  console.log(`stand: ${manifest.pages.length} page(s) in ${outDir}`);
}
