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

// The words the fixtures carry (the labels of the tiers and of every node, whole, without case) are not in the source either: a label that is
// a part of a line of code would make the test of the module say yes for a wrong reason (Н4-09).
interface FixtureWords {
  readonly model: { readonly tiers: readonly { readonly label: string }[]; readonly nodes: readonly { readonly label: string }[] };
}
export function labelsOf(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const fx = JSON.parse(readFileSync(join(dir, name), 'utf8')) as FixtureWords;
    for (const l of [...fx.model.tiers.map((t) => t.label), ...fx.model.nodes.map((n) => n.label)]) out.push(l);
  }
  return [...new Set(out)];
}
export function labelFindings(srcDir: string, labels: readonly string[]): string[] {
  const out: string[] = [];
  for (const file of files(srcDir)) {
    readFileSync(file, 'utf8').split('\n').forEach((text, index) => {
      const lower = text.toLowerCase();
      for (const label of labels) if (label.trim() !== '' && lower.includes(label.toLowerCase())) out.push(`${file}:${index + 1}: label "${label}"`);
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

describe('no label of a fixture in the source of the module (S6b, Н4-09)', () => {
  const fixtures = join(MAP_DIR, 'fixtures');
  it('the fixtures carry labels at all (the control: the scan below is not about nothing)', () => {
    const labels = labelsOf(fixtures);
    expect(labels.length).toBeGreaterThanOrEqual(15);
    expect(labels).toContain('This machine');
  });
  it('none of the labels of the tiers or of the nodes of any fixture is in a line of src/', () => {
    expect(labelFindings(join(MAP_DIR, 'src'), labelsOf(fixtures))).toEqual([]);
  });
  it('finds a label planted in a comment, in a string and inside a longer line', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload-labels-'));
    try {
      writeFileSync(join(dir, 'a.ts'), "export const a = 1;\n// the billing-api of someone\nconst s = 'x Docs-Site y';\n");
      expect(labelFindings(dir, ['billing-api', 'docs-site', 'infra'])).toEqual([`${join(dir, 'a.ts')}:2: label "billing-api"`, `${join(dir, 'a.ts')}:3: label "docs-site"`]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
