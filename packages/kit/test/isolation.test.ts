// K3: the kit is plain browser code that stands alone — no Node types, no import out of the package, no address outside.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TSC = join(KIT, '..', '..', 'node_modules', 'typescript', 'bin', 'tsc');
const tsc = (project: string, cwd: string) => {
  const run = spawnSync(process.execPath, [TSC, '-p', project, '--noEmit', '--pretty', 'false'], { cwd, encoding: 'utf8' });
  return { status: run.status, output: `${run.stdout}${run.stderr}`.trim() };
};
const walk = (path: string): string[] =>
  !existsSync(path) ? [] : statSync(path).isDirectory()
    ? readdirSync(path).filter((n) => n !== 'out').flatMap((n) => walk(join(path, n)))
    : [path];
// What ships or builds a page of the kit. Entries that do not exist yet are skipped.
const sources = () => ['src', 'styles', 'theme.js', 'harness'].flatMap((p) => walk(join(KIT, p))).filter((f) => /\.(ts|mjs|js|css|html)$/.test(f));

export const outsideImports = (file: string, text: string): string[] =>
  [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(?\s*|\brequire\(\s*|@import\s+(?:url\()?)['"]([^'"]+)['"]/g)]
    .map((m) => m[1] ?? '')
    .filter((spec) => !spec.startsWith('.') || relative(KIT, resolve(dirname(file), spec)).startsWith('..'));
export const addresses = (text: string): string[] => text.match(/https?:\/\/(?!www\.w3\.org\/)[^\s'"<>)]*/g) ?? [];

describe('the kit stands alone (K3)', () => {
  it('compiles with the DOM library and no Node types', () => {
    expect(tsc(join(KIT, 'tsconfig.json'), KIT)).toEqual({ status: 0, output: '' });
  });
  it('fails to compile when the source reads node:fs (control)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload-kit-'));
    try {
      cpSync(join(KIT, 'src'), join(dir, 'src'), { recursive: true });
      mkdirSync(join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'src', 'planted.ts'), "import { readFileSync } from 'node:fs';\nexport const f = readFileSync;\n");
      writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({ extends: join(KIT, 'tsconfig.json'), include: ['src'] }));
      const result = tsc(join(dir, 'tsconfig.json'), dir);
      expect(result.status).not.toBe(0);
      expect(result.output).toContain('TS2591');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('imports nothing outside the package and names no address outside', () => {
    const found = sources();
    expect(found.length).toBeGreaterThanOrEqual(1);
    for (const file of found) {
      const text = readFileSync(file, 'utf8');
      expect({ file, imports: outsideImports(file, text), addresses: addresses(text) }).toEqual({ file, imports: [], addresses: [] });
    }
  });
  it('control: an import of the map and an outside address are found, the namespace of SVG passes', () => {
    const file = join(KIT, 'src', 'planted.ts');
    expect(outsideImports(file, "import { a } from '../../map/src/index.js';\nimport 'node:fs';\n")).toEqual(['../../map/src/index.js', 'node:fs']);
    expect(outsideImports(file, "import { b } from './index.js';\n")).toEqual([]);
    expect(addresses("const u = 'https://fonts.example/x'; const s = 'http://www.w3.org/2000/svg';")).toEqual(['https://fonts.example/x']);
  });
});
