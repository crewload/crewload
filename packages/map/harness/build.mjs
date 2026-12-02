#!/usr/bin/env node
// Builds the pages of the stand of the map module into packages/map/harness/out (ignored by git) and
// writes manifest.json, the list the specs read. One template, so the pages differ only in what they are
// given. Every page is self-contained: the fonts are inlined as data: URIs, so a page opens from file://
// and draws with the repository's own files, never with a request to the outside world.
// The pages that draw the map come from pages.json: a fixture of packages/map/fixtures and a theme each. The
// sheets of a page, in this order: the fonts, the tokens of the screen kit (standTokens), the resets of the kit
// (reset.css), the card of the host (host.css), then the CSS the module hands out (renderMap().css). The theme reaches the page only as
// the option of renderMap, never as an attribute of the page: a light page must not pass when the option is ignored.
// The width of the picture comes from the address of the page, `?w=<px>` (WIDTH_SCRIPT): the specs of the baselines of the mock open a page with
// the width of the box the mock was shot in, so the box of the stand is compared with that box (S1) and not with the width of the window.
//   node packages/map/harness/build.mjs [--out <dir>]      (needs the built module: npm run build:map)
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
// The fonts have one home, the screen kit.
const FONTS_DIR = resolve(HERE, '..', '..', 'kit', 'fonts');
const MAP_DIR = resolve(HERE, '..');
// The tokens and the resets live in the screen kit too.
const TOKENS_FILE = resolve(HERE, '..', '..', 'kit', 'tokens', 'tokens.css');
const RESET_FILE = resolve(HERE, '..', '..', 'kit', 'styles', 'reset.css');

// The stand, and only the stand, lets the page that holds a dark picture take the dark values (N4-28, Q-1.2): the page and the card of the
// host follow the theme the module wrote on the root of the picture, with no theme on html. The kit keeps the plain attribute, so the
// heading of its dark rule is rewritten here — exactly once, or the build stops.
const DARK_HEAD = /^\[data-theme="dark"\](?=\s*\{)/gm;
export function standTokens(css) {
  const found = css.match(DARK_HEAD)?.length ?? 0;
  if (found !== 1) throw new Error(`tokens.css: the dark rule must be headed by [data-theme="dark"] exactly once, found ${found}`);
  return css.replace(DARK_HEAD, '[data-theme="dark"], :root:has(.cl-artmap[data-theme="dark"])');
}

// The one script of a map page. It runs at the end of the body, before the first paint, and does one thing: when the address carries `w` as
// a positive number of at most four digits (an optional fraction), the root of the picture gets that width in px; anything else leaves the page as
// it was drawn (the whole width of the card of the host). It reads nothing from the outside and writes nothing but the one style.
export const WIDTH_SCRIPT = String.raw`(function () {
  var match = /[?&]w=([1-9]\d{0,3}(?:\.\d+)?)(?:&|$)/.exec(location.search);
  var picture = document.querySelector('.cl-artmap');
  if (match && picture) picture.style.width = match[1] + 'px';
})();`;

// The module is read from its build (dist), the way a host reads it. A missing or older build is an error that
// names the command, never a page drawn by yesterday's code.
async function loadMap() {
  const dist = join(MAP_DIR, 'dist');
  if (!existsSync(join(dist, 'index.js'))) throw new Error('packages/map/dist is missing: run `npm run build:map` first');
  const newest = (dir, ext) => Math.max(0, ...readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => statSync(join(dir, f)).mtimeMs));
  if (newest(join(MAP_DIR, 'src'), '.ts') > newest(dist, '.js')) throw new Error('packages/map/dist is older than packages/map/src: run `npm run build:map` first');
  return import(pathToFileURL(join(dist, 'index.js')).href);
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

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

// A page that draws the map of one fixture in one theme. The options are the fixture's own plus the theme, nothing else.
// The map lies in the card of the mock's host (host.css, Q-1 of 01.12); the page and the card follow the theme the module wrote on the
// root of the picture (standTokens), so no theme is set on html, body or the card.
function mapPage({ name, fixture, theme }, map) {
  const { model, options } = readJson(join(MAP_DIR, 'fixtures', `${fixture}.json`));
  const { html, css, js } = map.renderMap(model, { ...options, theme });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Stand: ${name}</title>
<style>
${inlinedFontsCss()}
${standTokens(readFileSync(TOKENS_FILE, 'utf8'))}
${readFileSync(RESET_FILE, 'utf8')}
${readFileSync(join(HERE, 'host.css'), 'utf8')}
${css}
</style>
</head>
<body>
<section class="portal-card">
${html}
</section>
<script>${WIDTH_SCRIPT}</script>
<script>${js.window}</script>
<script>${js.picture}</script>
</body>
</html>
`;
}

export async function buildStand({ outDir }) {
  const table = readJson(join(HERE, 'pages.json')).pages;
  const map = await loadMap();
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const pages = [
    { name: 'fonts', file: 'fonts.html', html: fontsPage() },
    ...table.map((row) => ({ name: row.name, file: `${row.name}.html`, html: mapPage(row, map) })),
  ];
  for (const page of pages) writeFileSync(join(outDir, page.file), page.html);
  const manifest = { pages: pages.map(({ name, file }) => ({ name, file })) };
  writeFileSync(join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--out');
  const outDir = resolve(at >= 0 ? process.argv[at + 1] : join(HERE, 'out'));
  const manifest = await buildStand({ outDir });
  console.log(`stand: ${manifest.pages.length} page(s) in ${outDir}`);
}
