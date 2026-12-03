#!/usr/bin/env node
// Builds the page of the specimen of the screen kit into packages/kit/harness/out (ignored by git): the built kit (dist) draws the
// markup of harness/specimen/content.mjs inside page(), with the theme script and the sheets inlined and the fonts as data: URIs,
// so the page opens from file:// and asks nothing from outside. It lives here, not in the kit: the kit is plain browser code.
//   node scripts/build-kit-specimen.mjs      (needs the built kit: npm run build:kit runs both)
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KIT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'packages', 'kit');
const text = (file) => readFileSync(join(KIT, file), 'utf8');

// The kit is read from its build, the way a host reads it. A missing or older build is an error that names the command.
async function loadKit() {
  const dist = join(KIT, 'dist');
  if (!existsSync(join(dist, 'index.js'))) throw new Error('packages/kit/dist is missing: run `npm run build:kit`');
  const newest = (dir, ext) => Math.max(0, ...readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => statSync(join(dir, f)).mtimeMs));
  if (newest(join(KIT, 'src'), '.ts') > newest(dist, '.js')) throw new Error('packages/kit/dist is older than packages/kit/src: run `npm run build:kit`');
  return import(pathToFileURL(join(dist, 'index.js')).href);
}

function inlinedFontsCss() {
  const css = text('fonts/fonts.css');
  const inlined = css.replace(
    /url\(\.\/([\w.-]+\.woff2)\)/g,
    (_, name) => `url(data:font/woff2;base64,${readFileSync(join(KIT, 'fonts', name)).toString('base64')})`,
  );
  if (inlined === css || /url\(\./.test(inlined)) throw new Error('fonts.css: every font file must be inlined');
  return inlined;
}

const kit = await loadKit();
const { default: specimen } = await import(pathToFileURL(join(KIT, 'harness', 'specimen', 'content.mjs')).href);
const styles = [inlinedFontsCss(), text('tokens/tokens.css'), text('styles/reset.css'), text('styles/base.css')].join('\n');
const out = join(KIT, 'harness', 'out');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'specimen.html'), kit.page({ title: 'Specimen of the screen kit', body: specimen(kit), styles, themeScript: text('theme.js') }));
