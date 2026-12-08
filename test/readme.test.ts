import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_BASELINES_DIR, README_MAP_SHOT } from '../e2e/baselines.js';
import { RULES } from '../scripts/check-invariants.mjs';
import { readPackage, readText, root } from './helpers.js';

// N7 (design R15–R17): what the texts of the package promise, read against the files they describe.
// The words that no text of 0.1.0 may carry (card N7 criteria 3, 7 and 9; Q-1; A-08): one name per phrase, so that the failing
// assertion says which phrase came back. The README (slice C) is read against the same list.
const FORBIDDEN: [string, RegExp][] = [
  ['leaderboard', /leaderboard/i],
  ['ranking of people', /ranking of (people|developers)/i],
  ['planning poker', /planning poker/i],
  ['nothing leaves', /nothing leaves/i],
  ['nothing is sent', /nothing is sent/i],
  ['the only', /the only/i],
  ['no other', /no other/i],
  ['nobody else', /nobody else/i],
  ['gemini', /gemini/i],
  ['a command of 0.2.0', /crewload (scan|init|gaps|queue)\b/i],
  ['budget', /budget/i],
  ['unhook', /unhook/i],
  ['--purge', /--purge/],
  ['zstd', /zstd/i],
  ['estimate at API', /estimate at API/i],
  ['a sum of money', /\$[0-9]/],
  ['the address of the site', /crewload\.dev/i],
  ['ccusage', /ccusage/i],
  ['pixel agents', /pixel agents/i],
  ['better', /better/i],
  ['unlike', /unlike/i],
];

// The phrases of FORBIDDEN and the rules of the invariants script that a text matches (rules with their own `scope` read code only).
function bannedIn(text: string): string[] {
  const found = FORBIDDEN.filter(([, re]) => re.test(text)).map(([name]) => name);
  for (const rule of RULES as { id: string; re: RegExp; scope?: string[] }[]) {
    if (rule.scope === undefined && rule.re.test(text)) found.push(`rule ${rule.id}`);
  }
  if (text.split('\n').filter((line) => /codex/i.test(line)).length > 1) found.push('more than one line about codex');
  return found;
}

const REPO = 'https://github.com/crewload/crewload';

describe('the texts of the package', () => {
  it('R15 @path:readme-promises: the first release of CHANGELOG.md is the version of package.json, and the text carries no banned word', () => {
    const { version } = readPackage();
    const text = readText('CHANGELOG.md');
    const first = text.split('\n').find((line) => line.startsWith('## '));
    expect(first).toBe(`## ${version}`);
    expect(bannedIn(text)).toEqual([]);
  });

  it('R16 @path:readme-promises: SECURITY.md says how often the address is read, once', () => {
    const text = readText('SECURITY.md');
    expect(text.split('This address is read at least once a day.').length - 1).toBe(1);
  });

  it('R17 @path:readme-promises: the description and the links of package.json say what the page is, and lead to the repository', () => {
    const pkg = readPackage() as unknown as { description: string; keywords: string[]; homepage: string; repository: { type: string; url: string }; bugs: { url: string } };
    expect(pkg.description).toContain('Claude Code');
    expect(pkg.description).toContain('waiting for you');
    expect(pkg.description).toContain('No account, no telemetry');
    // "radar" lives in keywords only (K-02); the description names no map, no money
    expect(pkg.description).not.toMatch(/radar|\bmap\b|cost|spend|budget|\$/i);
    expect(pkg.keywords).toEqual(expect.arrayContaining(['claude code agents', 'agent radar']));
    expect(pkg.homepage.startsWith(REPO)).toBe(true);
    expect(pkg.repository).toEqual({ type: 'git', url: `git+${REPO}.git` });
    expect(pkg.bugs.url.startsWith(REPO)).toBe(true);
    expect(JSON.stringify(pkg)).not.toContain('crewload.dev');
    // the root of the lock is the package: a hand-edited version or bin that drifted is found here, not by `npm ci` on a stranger's machine
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as { version: string; packages: Record<string, { version: string; bin: Record<string, string> }> };
    const own = readPackage();
    expect(lock.version).toBe(own.version);
    expect(lock.packages['']?.version).toBe(own.version);
    expect(lock.packages['']?.bin).toEqual(own.bin);
  });

  it('R18 @path:readme-map: docs/map.png is the baseline of the shot of the README (G1r), a PNG of 1440 by 300-900 and 20-600 KB', () => {
    const picture = readFileSync(join(root, 'docs/map.png'));
    expect([...picture.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    // the IHDR chunk follows the signature: width and height are two big-endian words at 16 and 20
    expect(picture.readUInt32BE(16)).toBe(1440);
    expect(picture.readUInt32BE(20)).toBeGreaterThanOrEqual(300);
    expect(picture.readUInt32BE(20)).toBeLessThanOrEqual(900);
    expect(picture.length).toBeGreaterThanOrEqual(20 * 1024);
    expect(picture.length).toBeLessThanOrEqual(600 * 1024);
    // the copy is the baseline byte for byte: a map that changed turns G1r red, and the copy is red here until it is made again
    const baseline = readFileSync(join(root, PRODUCT_BASELINES_DIR, `${README_MAP_SHOT}-linux.png`));
    expect(createHash('sha256').update(picture).digest('hex')).toBe(createHash('sha256').update(baseline).digest('hex'));
  });
});
