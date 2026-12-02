// K5 (criterion 4): the fonts of the kit. The files on disk, the files PROVENANCE.json names and the files fonts.css loads are one set;
// every file is the one the provenance names, small enough, and the copyright lines and the licence of both families lie beside them.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const FONTS = join(dirname(fileURLToPath(import.meta.url)), '..', 'fonts');
// A missing file is a failed assertion that names it, not a crash of the test.
const bytesOf = (name: string): Buffer => {
  expect(existsSync(join(FONTS, name)), `packages/kit/fonts/${name}`).toBe(true);
  return readFileSync(join(FONTS, name));
};
const provenance = (): Record<string, { sha256: string; bytes: number }> =>
  (JSON.parse(bytesOf('PROVENANCE.json').toString('utf8')) as { files: Record<string, { sha256: string; bytes: number }> }).files;

describe('the fonts of the kit (K5)', () => {
  it('names the same font files three ways: on disk, in PROVENANCE.json, in fonts.css', () => {
    const css = bytesOf('fonts.css').toString('utf8');
    const loaded = [...new Set([...css.matchAll(/url\(\.\/([^)]+)\)/g)].map((m) => String(m[1])))].sort();
    const onDisk = readdirSync(FONTS).filter((f) => f.endsWith('.woff2')).sort();
    expect(onDisk).toEqual(['jetbrains-mono-latin.woff2', 'montserrat-latin.woff2']);
    expect(Object.keys(provenance()).sort()).toEqual(onDisk);
    expect(loaded).toEqual(onDisk);
  });
  it('holds every file as the provenance names it (sha256, bytes), at most 300 KB', () => {
    for (const [file, { sha256, bytes }] of Object.entries(provenance())) {
      const data = bytesOf(file);
      expect(createHash('sha256').update(data).digest('hex'), file).toBe(sha256);
      expect(data.length, file).toBe(bytes);
      expect(data.length, file).toBeLessThanOrEqual(300_000);
    }
  });
  it('has the copyright line of each family and the text of the licence for each (OFL FAQ Q1.20)', () => {
    const licence = bytesOf('OFL.txt').toString('utf8');
    expect(licence).toMatch(/^Copyright \d{4} The Montserrat\.Git Project Authors/m);
    expect(licence).toMatch(/^Copyright \d{4} The JetBrains Mono Project Authors/m);
    expect(licence.match(/^SIL OPEN FONT LICENSE Version 1\.1/gm)).toHaveLength(2);
    expect(licence.match(/^PERMISSION & CONDITIONS/gm)).toHaveLength(2);
  });
});
