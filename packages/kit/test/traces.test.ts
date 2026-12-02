// K8: the kit is public surface. No file of it (tracked, or about to be) names a file or a repository of a private project, a
// commit of one, or an address of Google Fonts. The words are built from pieces: this file must not contain them whole.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// [name, pattern, a planted sample the pattern must see]
const TRACES: [string, string, string][] = [
  ['a style source file', '\\.sc' + 'ss', 'button.sc' + 'ss:23'],
  ['a component file', '\\.compo' + 'nent\\.(html|ts)', 'users.compo' + 'nent.html:139'],
  ['a private repository', 'webap' + 'pka', 'webap' + 'pka code'],
  ['a commit of the company site', 'webap' + 'pski@', 'webap' + 'pski@' + '838ff9bb'],
  ['a commit of a product site', 'type' + 'less(ity|form)[\\w-]*@', 'type' + 'lessity-landing@' + '46dab69'],
  ['a widget repository', 'tf-' + 'widget', 'tf-' + 'widget@' + '72b6c0a'],
  ['a report repository', 'aeo-' + 'report', 'aeo-' + 'report@' + '6c6b2c5'],
  ['the closed web repository', 'crewload-' + 'cloud', 'crewload-' + 'cloud'],
  ['an internal folder', 'pending-' + 'review', 'pending-' + 'review/x'],
  ['a commit hash', '@[0-9a-f]{7,40}\\b', 'repo@' + '8d1541f'],
  ['an address of Google Fonts', 'fonts\\.(google' + 'apis|gsta' + 'tic)', 'https://fonts.gsta' + 'tic.com/s/x'],
];
const files = (): string[] =>
  spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', 'packages/kit'], { cwd: ROOT, encoding: 'utf8' })
    .stdout.split('\n')
    .filter((f) => f && !f.endsWith('.woff2'));

describe('no trace of a private project in the kit (K8)', () => {
  it('sees each planted trace (positive control)', () => {
    for (const [name, pattern, sample] of TRACES) expect(new RegExp(pattern, 'i').test(sample), name).toBe(true);
  });
  it('reads the files of the kit, the styles and the tokens among them', () => {
    expect(files()).toEqual(expect.arrayContaining(['packages/kit/tokens/tokens.css', 'packages/kit/tokens/PROVENANCE.json', 'packages/kit/styles/reset.css', 'packages/kit/fonts/PROVENANCE.json']));
  });
  it('finds none in any of them', () => {
    const hits = files().flatMap((file) => {
      const text = readFileSync(join(ROOT, file), 'utf8');
      return TRACES.filter(([, pattern]) => new RegExp(pattern, 'i').test(text)).map(([name]) => `${file}: ${name}`);
    });
    expect(hits).toEqual([]);
  });
});
