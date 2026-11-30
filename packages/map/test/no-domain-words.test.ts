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
// a part of a line of code would make the test of the module say yes for a wrong reason (Н4-09). The same for the words of a window and of a
// line (2-i-b2, Н4-22): a whole phrase, so a number, a sum, a dash, a value of a state and a word of less than four letters are not words of the
// caller's domain and stay out of the scan (they would meet the code and the comments for no reason).
interface FixtureWords {
  readonly model: {
    readonly tiers: readonly { readonly label: string }[];
    readonly nodes: readonly { readonly label: string; readonly line?: string; readonly window?: unknown; readonly list?: { readonly text: string } }[];
  };
}
const STATES = ['blocked', 'review', 'working', 'idle', 'waiting', 'burning', 'failed', 'done'];
// Every string of a window, at any depth, but not the `kind` of a chart (a key of the module, not a word of the caller).
const stringsOf = (value: unknown): string[] =>
  typeof value === 'string'
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(stringsOf)
      : value !== null && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, v]) => (key === 'kind' ? [] : stringsOf(v)))
        : [];
const isPhrase = (text: string): boolean => /\p{L}{4,}/u.test(text) && !STATES.includes(text.trim().toLowerCase());
export function labelsOf(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const fx = JSON.parse(readFileSync(join(dir, name), 'utf8')) as FixtureWords;
    const words = fx.model.nodes.flatMap((n) => [n.label, ...(n.line === undefined ? [] : [n.line]), ...(n.list === undefined ? [] : [n.list.text].filter(isPhrase)), ...stringsOf(n.window).filter(isPhrase)]);
    for (const l of [...fx.model.tiers.map((t) => t.label), ...words]) out.push(l);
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
  // The words of the windows and of the lines are the caller's words too (2-i-b2): a whole phrase of a window, not a number, a sum, a value of a state.
  it('the words of the windows and of the lines are in the scan: a phrase of a window, a caption of a chart, a line of a leaf', () => {
    const labels = labelsOf(fixtures);
    expect(labels).toContain('Esc closes');
    expect(labels).toContain('Spend per day · 14 days · estimate at API prices');
    expect(labels).toContain('14 days ago');
    expect(labels.some((l) => l.startsWith('~/work/'))).toBe(true);
    expect(labels.some((l) => !/^[\p{L}-]+$/u.test(l) && /\p{L}{4,}/u.test(l) && l.includes(' '))).toBe(true);
  });
  // The second line of an item of the list of links is the caller's text too (2-ii): a whole phrase of a fixture, not the state of the item.
  it('the second line of an item of the list of links is in the scan', () => {
    const labels = labelsOf(fixtures);
    expect(labels).toContain('3 sessions · 2 active · 1 waiting');
    expect(labels).not.toContain('waiting');
  });
  it('leaves out of the scan what is no phrase: a number, a sum, a dash, a value of a state', () => {
    const labels = labelsOf(fixtures);
    for (const none of ['3', '0', '$0.00', '—', 'waiting', 'idle', 'working', 'done']) expect(labels).not.toContain(none);
    for (const l of labels) expect(/^[\d$.,\s—–-]+$/.test(l)).toBe(false);
  });
  // The rule itself, on a fixture planted for it: a phrase, a key `kind` of a chart that is no word, a value of a state, a number, a short word.
  it('reads the phrases of a planted window and the line of a leaf, and nothing else of it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'crewload-windows-'));
    try {
      const window = { title: 'Alpha beta', sub: 'x', cells: [{ label: 'Gamma', value: '12' }, { label: 'idle', value: '$3.50' }],
        chart: { kind: 'bars', values: [1, 2], caption: 'Delta epsilon', nowLabel: 'now', nowValue: '—', axis: ['Zeta eta', 'ab'], aria: 'Theta iota 3' }, closing: 'Waiting' };
      const model = { tiers: [{ label: 'Tier one' }], nodes: [{ label: 'Root' }, { label: 'Branch', window }, { label: 'Leaf', line: 'Kappa lambda' }] };
      writeFileSync(join(dir, 'planted.json'), JSON.stringify({ model }));
      expect(labelsOf(dir).sort()).toEqual(['Alpha beta', 'Branch', 'Delta epsilon', 'Gamma', 'Kappa lambda', 'Leaf', 'Root', 'Theta iota 3', 'Tier one', 'Zeta eta'].sort());
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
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
