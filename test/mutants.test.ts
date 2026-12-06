// G7 (N18): a mutant that does not apply proves nothing. Every patch under test/mutants changes a file that exists (a patch
// that creates a file aside), and the patches named below apply to the tree as it is, or are already applied to it (a mutant
// run in a copy of the repository applies one of them before it runs the tests).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root } from './helpers.js';

const DIR = join(root, 'test', 'mutants');
const patches = readdirSync(DIR).filter((f) => f.endsWith('.patch')).sort();
const KEPT = /^(n4-3ai-MT1|n4-I[234]|invariants-regex-first-edition|n18-.+|n3-.+)\.patch$/;

// The files a patch changes: `--- a/<path>` followed by `+++ b/<path>`. A patch that creates a file names `--- /dev/null`.
const changed = (text: string): string[] => [...text.matchAll(/^--- (?!\/dev\/null).*\n\+\+\+ b\/(\S+)/gm)].map((m) => String(m[1]));
const check = (patch: string, extra: string[]): number | null => spawnSync('git', ['apply', '--check', ...extra, patch], { cwd: root }).status;

describe('the mutants of the repository (G7)', () => {
  it('reads the changed file of a patch, and no file of a patch that creates one (positive control)', () => {
    expect(changed('--- a/x.css\n+++ b/x.css\n')).toEqual(['x.css']);
    expect(changed('--- /dev/null\n+++ b/new.woff2\n')).toEqual([]);
  });

  it('change only files that exist', () => {
    const missing = patches.flatMap((p) => changed(readFileSync(join(DIR, p), 'utf8')).filter((f) => !existsSync(join(root, f))).map((f) => `${p} -> ${f}`));
    expect(missing).toEqual([]);
  });

  it('apply to the tree, or are applied to it', () => {
    const kept = patches.filter((p) => KEPT.test(p));
    expect(kept).toEqual(expect.arrayContaining(['n4-3ai-MT1.patch', 'n4-I2.patch', 'n4-I3.patch', 'n4-I4.patch', 'invariants-regex-first-edition.patch']));
    const stale = kept.filter((p) => check(join(DIR, p), []) !== 0 && check(join(DIR, p), ['--reverse']) !== 0);
    expect(stale).toEqual([]);
  });
});
