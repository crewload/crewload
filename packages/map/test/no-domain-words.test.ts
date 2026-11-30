// S6b: the module draws any tree, so its source holds no word of one domain (what the nodes mean comes in as data).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP_DIR } from './tsc-helper.js';

// The list of card N4, item 6: as a substring, without case. `sessionStorage`, `projection` and the like count too.
export const WORDS = ['project', 'session', 'subagent', 'department', 'machine', 'проект', 'сесси', 'отдел'];
const CYRILLIC = /[Ѐ-ӿ]/;

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

export function findings(dir: string): string[] {
  const out: string[] = [];
  for (const file of files(dir)) {
    readFileSync(file, 'utf8').split('\n').forEach((text, index) => {
      const lower = text.toLowerCase();
      for (const word of WORDS) if (lower.includes(word)) out.push(`${file}:${index + 1}: word "${word}"`);
      if (CYRILLIC.test(text)) out.push(`${file}:${index + 1}: Cyrillic letters`);
    });
  }
  return out;
}

describe('no word of one domain in the source of the module (S6b)', () => {
  it('src/ holds none of the words and no Cyrillic letters', () => {
    const src = join(MAP_DIR, 'src');
    expect(files(src).length).toBeGreaterThanOrEqual(3);
    expect(findings(src)).toEqual([]);
  });

  // Control: the scan is not blind. Each word, in a name, in a comment and in a string, is found; a clean line is not.
  const planted: [string, string][] = [
    ...WORDS.map((word): [string, string] => [`the word "${word}"`, `// the ${word.toUpperCase()} of someone\n`]),
    ['sessionStorage', 'const s = window.sessionStorage;\n'],
    ['a Cyrillic comment', '// ядро\n'],
  ];
  for (const [title, text] of planted) {
    it(`finds ${title}`, () => {
      const dir = mkdtempSync(join(tmpdir(), 'crewload-words-'));
      try {
        mkdirSync(join(dir, 'nested'));
        writeFileSync(join(dir, 'nested', 'planted.ts'), `export const clean = 1;\n${text}`);
        // A Cyrillic word is found twice on its line (the word, and the letters), so the count is "at least one".
        const found = findings(dir);
        expect(found.length).toBeGreaterThanOrEqual(1);
        for (const finding of found) expect(finding).toContain('planted.ts:2:');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }

  it('does not flag a clean tree', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload-words-'));
    try {
      writeFileSync(join(dir, 'a.ts'), '// the core, a branch, a leaf, a tier\nexport const x = 1;\n');
      expect(findings(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
