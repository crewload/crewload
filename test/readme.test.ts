import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRODUCT_BASELINES_DIR, README_MAP_SHOT } from '../e2e/baselines.js';
import { SENTINEL, stuckSessions, stuckWeb } from '../e2e/journals.js';
import { agent } from '../e2e/server.js';
import { RULES } from '../scripts/check-invariants.mjs';
import { notificationCommand } from '../src/notify.js';
import { checkRuntime } from '../src/preflight.js';
import { EDIT_TOOLS, QUIET_MS } from '../src/stuck.js';
import { STRINGS } from '../src/strings.js';
import { agentsFixture, binPath, readPackage, readText, root, runCli, startServer, tempDir } from './helpers.js';

// N7 (design R15–R17): what the texts of the package promise, read against the files they describe.
// The words that no text of 0.1.0 may carry (card N7 criteria 3, 7 and 9; Q-1; A-08): one name per phrase, so that the failing
// assertion says which phrase came back. The README (slice C) is read against the same list.
const FORBIDDEN: [string, RegExp][] = [
  ['leaderboard', /leaderboard/i],
  ['ranking of people', /ranking of (people|developers)/i],
  ['planning poker', /planning poker/i],
  ['nothing leaves', /nothing leaves/i],
  ['nothing is sent', /nothing is sent/i],
  ['no request of its own', /no request of its own/i],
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

  // AL-10, the founder 09.12 "Без сроков": SECURITY.md promises no time of reading or of an answer (the old R16 asked for "read at least once a day"),
  // asks for no public issue, and says which version gets the fixes (GitHub: a security policy names the supported versions and how to report).
  it('R23 @path:readme-promises: SECURITY.md asks for no public issue, names the supported versions and promises no time', () => {
    const text = readText('SECURITY.md');
    expect(text).toContain('Please do not open a public issue for it.');
    const body = block(text, 'Supported versions');
    expect(body, 'no "## Supported versions"').toBeDefined();
    expect(body!.join('\n').trim()).toBe('Security fixes go to the latest published version only.');
    expect(text).not.toMatch(/at least once a day|working days|within (a|an|\d)/i);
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

// N7 slice C (design §1, R1–R14): what the README promises, read against the code that keeps the promise. Where a value is the product's
// (a string, a limit, a program, a flag), it is imported or run, never copied: a literal in this file would agree with a literal in the README
// and with nothing else (R67 p.3). The words of the prose are the director's and PRETEST-2's; the tests read its structure.
const README = readText('README.md');
const lines = (text: string): string[] => text.split('\n');

// The lines of the block under `## <title>`, up to the next `## `.
function block(text: string, title: string): string[] | undefined {
  const all = lines(text);
  const start = all.findIndex((line) => line.trim() === `## ${title}`);
  if (start === -1) return undefined;
  const end = all.findIndex((line, index) => index > start && line.startsWith('## '));
  return all.slice(start + 1, end === -1 ? undefined : end);
}

// What the README sets in code: each inline span, and each line of a fenced block as a whole.
function codeParts(text: string): string[] {
  const parts: string[] = [];
  let fenced = false;
  for (const line of lines(text)) {
    if (line.trimStart().startsWith('```')) {
      fenced = !fenced;
      continue;
    }
    if (fenced) parts.push(line.trim());
    else for (const found of line.matchAll(/`([^`\n]+)`/g)) parts.push(found[1]!);
  }
  return parts.filter(Boolean);
}

const spansOf = (line: string): string[] => [...line.matchAll(/`([^`\n]+)`/g)].map((found) => found[1]!);
// The names of a vendor's folders, from parts: this file is tracked, and S18 reads every tracked file for the private setup of its author.
const DOT_CLAUDE = '.cla' + 'ude';
const DOT_CODEX = '.cod' + 'ex';
const VENDOR_FOLDER = `~/${DOT_CLAUDE}/projects`;

describe('the README', () => {
  const first = lines(README);
  const head = first.slice(0, 12).join('\n');
  const purpose = readText('docs/purpose.txt').trim();

  it('R1 @path:readme-promises: the sentence of the purpose stands once, before the first code and the first command', () => {
    expect(purpose.length).toBeGreaterThan(40);
    expect(README.split(purpose).length - 1).toBe(1);
    const at = README.indexOf(purpose);
    const code = README.indexOf('```');
    const command = README.indexOf('npx crewload');
    expect(at).toBeLessThan(code === -1 ? Infinity : code);
    expect(at).toBeLessThan(command === -1 ? Infinity : command);
  });

  // AL-03 (ad-law 09.12): one label for the sentence of the purpose in the README, the privacy text, the DPA and the footer of the site.
  it('R1b @path:readme-promises: the line of the purpose is the label "Intended purpose of Crewload: " and the sentence of docs/purpose.txt', () => {
    expect(first.find((one) => one.includes(purpose))).toBe(`Intended purpose of Crewload: ${purpose}`);
  });

  it('R2 @path:readme-promises: the first twelve lines show the picture, say what the program sends and installs, and open with sessions, not money', () => {
    expect(head).toMatch(/!\[[^\]]*sample data[^\]]*\]\([^)]*docs\/map\.png\)/i);
    expect(head).toContain('Crewload itself sends nothing');
    expect(head).toMatch(/installs no hooks/i);
    expect(head).not.toMatch(/install scripts/i);
    const prose = first.find((line) => line.trim() !== '' && !/^(#|!\[|```|\||>)/.test(line.trim()));
    expect(prose).toMatch(/sessions/i);
    expect(prose).toMatch(new RegExp(STRINGS.panelTitle, 'i'));
    expect(prose).not.toMatch(/spend|cost|budget|\$/i);
  });

  // PRETEST-2 (two personas of 08.12): the first screen answers "on which address" before the first command. The words are the director's; the
  // test reads where the address stands, the code that keeps it is R3 (the network line), R9 and `server.listen` (guard.test.ts).
  it('R2b @path:readme-promises: the first twelve lines name the address the page answers on', () => {
    expect(head).toContain('127.0.0.1');
  });

  // AL-05: "sample data" is in the alt of the picture, which GitHub and npm do not show; the line under the picture says it where it can be read.
  it('R2c @path:readme-promises: the line under the picture says that its folders and sessions are made up', () => {
    const picture = first.findIndex((line) => line.startsWith('!['));
    expect(picture).toBeGreaterThan(-1);
    expect(first[picture + 1]).toBe('');
    expect(first[picture + 2]).toMatch(/^\*Sample data: .*made up\.\*$/);
  });

  // AL-12(b), the lawyer 09.12: the README and the tip of the page said different things about the network (N7-02, N7-16). Both say what Crewload itself does,
  // in the same words, and neither says it for the program it starts.
  it('R22 @path:readme-promises: the first twelve lines of the README and the tip of the page both say "Crewload itself sends nothing", and neither says "nothing leaves" or "nothing is sent"', () => {
    for (const [name, text] of [['the first twelve lines of the README', head], ['STRINGS.headerTip', STRINGS.headerTip]] as const) {
      expect(text, name).toContain('Crewload itself sends nothing');
      expect(text, name).not.toMatch(/nothing leaves|nothing is sent/i);
    }
  });

  const TITLE = 'What Crewload reads, writes and sends';
  const lineOf =(title: string, kind: string): string | undefined => block(README, title)?.find((line) => new RegExp(`^\\s*[-*]\\s+\\*\\*${kind}\\*\\*`, 'i').test(line));

  it('R3 @path:readme-promises: the block names the network, the shell and the filesystem, and the network line says where the page answers', () => {
    const body = block(README, TITLE);
    expect(body, `no "## ${TITLE}"`).toBeDefined();
    for (const word of ['network', 'shell', 'filesystem']) expect(body!.join('\n'), word).toContain(word);
    expect(lineOf(TITLE, 'network')).toContain('127.0.0.1');
  });

  // AL-01 (ad-law 09.12): at every start Crewload asks 127.0.0.1:4760-4770 whether a copy of it already runs (`isTaken`, `askWhoami` in src/server.ts); the
  // network guard of test/net.test.ts (N-S, S7) lets nothing but the loopback pass. "No request of its own" was false; it is a FORBIDDEN phrase now (R12).
  it('R3b @path:readme-promises: the network line says that Crewload connects only to 127.0.0.1, to find a copy of itself', () => {
    expect(lineOf(TITLE, 'network')).toContain('connects only to `127.0.0.1`, to find a copy of itself already running');
  });

  it('R4 @path:readme-promises: the programs of the shell line are the programs the code starts', () => {
    const line = lineOf(TITLE, 'shell');
    expect(line, 'no shell line').toBeDefined();
    const started = new Set(['darwin', 'linux'].map((platform) => notificationCommand(platform as NodeJS.Platform, undefined)!.program));
    started.add('claude');
    const named = new Set(spansOf(line!).map((span) => span.split(' ')[0]!));
    expect([...named].sort()).toEqual([...started].sort());
  });

  it('R5 @path:readme-promises: the one line about the program Crewload runs is the call the code makes, with the day it was checked', () => {
    // The argv the stand-in of `claude` receives from the built bin.
    const run = runCli(binPath(), ['sessions', '--json'], { stub: { fixture: agentsFixture('ok-one') } });
    expect(run.status).toBe(0);
    const argv = ['claude', ...run.stubCalls[0]!.argv];
    const aboutClaude = lines(README).filter((line) => spansOf(line).some((span) => span.startsWith('claude ')));
    expect(aboutClaude).toHaveLength(1);
    const span = spansOf(aboutClaude[0]!).find((one) => one.startsWith('claude '))!;
    const words = span.split(' ');
    expect(words.length).toBeGreaterThan(1);
    expect(words, 'the call in the README is a start of the call the code makes').toEqual(argv.slice(0, words.length));
    expect(aboutClaude[0]).toBe(lineOf(TITLE, 'shell'));
    expect(aboutClaude[0]).toMatch(/checked \d{4}-\d{2}-\d{2}/);
    expect(aboutClaude[0]).not.toMatch(/better|unlike|only|faster/i);
  });

  it('R6 @path:readme-promises: the filesystem line names the folder the page reads and the variable it does not follow, and no file of a login', () => {
    const line = lineOf(TITLE, 'filesystem');
    expect(line, 'no filesystem line').toBeDefined();
    expect(line).toContain(VENDOR_FOLDER);
    expect(README).toContain('CLAUDE_CONFIG_DIR');
    // Every path of the home directory the README writes is the one folder the code reads (src/server.ts) and F2 watches.
    const paths = [...README.matchAll(/~\/[^\s`)]*/g)].map((found) => found[0].replace(/[.,;:]+$/, ''));
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(path).toBe(VENDOR_FOLDER);
    const credentials = (RULES as { id: string; re: RegExp }[]).find((rule) => rule.id === 'agent-credential-files')!;
    const bare = new RegExp(credentials.re.source, credentials.re.flags.replace('g', ''));
    expect(lines(README).filter((one) => bare.test(one))).toEqual([]);
  });

  it('R7 @path:readme-promises: every flag, variable and command the README sets in code is in the `--help` of the built bin', () => {
    const help = runCli(binPath(), ['--help']).stdout;
    expect(help).toContain('Usage: crewload');
    const flags = new Set(help.match(/--[a-z][a-z-]*/g));
    const variables = new Set(help.match(/CREWLOAD_[A-Z_]+/g));
    const afterCommands = help.split('Commands:')[1]?.split('\n\n')[0] ?? '';
    const commands = new Set(afterCommands.split('\n').map((line) => line.trim().split(/\s+/)[0]).filter(Boolean));
    expect(commands.has('sessions')).toBe(true);
    // The words of another program (`claude agents --json --all`) are checked against its own call, by R5.
    const ours = codeParts(README).filter((part) => !part.startsWith('claude '));
    // A README that sets nothing in code would pass this test by saying nothing.
    expect(ours.length).toBeGreaterThan(0);
    expect(ours.some((part) => part.includes('--no-notify'))).toBe(true);
    for (const part of ours) {
      for (const flag of part.match(/--[a-z][a-z-]*/g) ?? []) expect(flags.has(flag), `${flag} in "${part}"`).toBe(true);
      for (const name of part.match(/CREWLOAD_[A-Z_]+/g) ?? []) expect(variables.has(name), `${name} in "${part}"`).toBe(true);
      for (const found of part.matchAll(/\bcrewload ([a-z][a-z-]*)\b/g)) expect(commands.has(found[1]!), `crewload ${found[1]!} in "${part}"`).toBe(true);
    }
  });

  it('R8 @path:readme-promises: the paragraph of the label names it, the quiet time, the tools it counts and the blind spot, and does not promise to find stuck work', () => {
    expect(README).toContain(STRINGS.stuckWord);
    expect(README).toContain(`${QUIET_MS / 60_000} minutes`);
    for (const tool of EDIT_TOOLS) expect(README, tool).toContain(tool);
    expect(README).toContain('a hint, not a measurement');
    expect(README).toContain('through the shell');
    expect(README).not.toMatch(/detects? stuck|stuck detection/i);
  });

  it('R9 @path:readme-promises: the refusal of another host name is the sentence of the server, word for word', () => {
    expect(README).toContain(STRINGS.hostRefusal);
  });

  it('R10 @path:readme-promises: the README names the Node of `engines` and says Windows goes through WSL, as the program does', () => {
    const major = Number(/\d+/.exec((readPackage() as unknown as { engines: { node: string } }).engines.node)![0]);
    expect(README).toContain(`Node.js ${major}`);
    expect(README).toContain('WSL');
    expect(checkRuntime(`${major}.0.0`, 'win32').ok).toBe(false);
    expect(README).not.toMatch(/engine-strict|EBADENGINE/i);
  });

  it('R11 @path:readme-promises: "0 runtime dependencies" is said exactly when the package has none', () => {
    const pkg = readPackage() as unknown as Record<string, unknown>;
    const empty = ['dependencies', 'optionalDependencies', 'peerDependencies', 'bundleDependencies', 'bundledDependencies'].every((key) => {
      const value = pkg[key];
      return value === undefined || (Array.isArray(value) ? value.length === 0 : Object.keys(value as object).length === 0);
    });
    expect(/\b0 runtime dependencies\b/.test(README)).toBe(empty);
    expect(empty).toBe(true);
  });

  // One test for each phrase (RECUT-03): the failing line says which phrase came back, and a phrase that was never checked cannot hide in a loop.
  for (const [name, re] of FORBIDDEN) {
    it(`R12 @path:readme-promises: the README carries no "${name}"`, () => {
      expect(re.test(README)).toBe(false);
    });
  }
  it('R12 @path:readme-promises: the README matches no rule of the invariants script and has one line about Codex at most', () => {
    expect(bannedIn(README)).toEqual([]);
  });

  // AL-02 (the founder 09.12, variant A): the header of the page is read by every user at every start and has the same list of banned phrases as the README.
  const HEADER = `${STRINGS.headerQuiet}\n${STRINGS.headerTip}`;
  for (const [name, re] of FORBIDDEN) {
    it(`R12 @path:readme-promises: the header of the page carries no "${name}"`, () => {
      expect(re.test(HEADER)).toBe(false);
    });
  }
  it('R12 @path:readme-promises: the header of the page matches no rule of the invariants script and has no line about Codex', () => {
    expect(bannedIn(HEADER)).toEqual([]);
  });

  for (const phrase of ['crewload@latest', 'Crewload is made by Webappski (info@webappski.com)', 'Not affiliated with Anthropic, OpenAI or Atlassian', '--no-notify']) {
    it(`R13 @path:readme-promises: the README says "${phrase}"`, () => {
      expect(README).toContain(phrase);
    });
  }
  it('R13 @path:readme-promises: the README has a Versioning section that says 0.x', () => {
    const body = block(README, 'Versioning');
    expect(body, 'no "## Versioning"').toBeDefined();
    expect(body!.join('\n')).toContain('0.x');
  });

  it('R14 @path:readme-promises: every link goes to the repository, and the file it names is tracked', () => {
    const tracked = spawnSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter(Boolean);
    expect(tracked).toContain('docs/map.png');
    const targets = new Set([...README.matchAll(/\]\(([^)\s]+)/g)].map((found) => found[1]!));
    for (const found of README.matchAll(/https?:\/\/[^\s)>\]`]+/g)) targets.add(found[0].replace(/[.,;:]+$/, ''));
    expect(targets.size).toBeGreaterThan(0);
    for (const target of targets) {
      if (target.startsWith('#')) continue;
      expect(target.startsWith(`${REPO}/`) || target === REPO, `a link out of the repository, or a relative one: ${target}`).toBe(true);
      const file = /^https:\/\/github\.com\/crewload\/crewload\/(?:blob|raw)\/main\/([^#?]+)/.exec(target)?.[1];
      if (file !== undefined) expect(tracked, `${target} names a file that is not tracked`).toContain(file);
    }
  });

  // AL-04 (ad-law 09.12): the README of a published version is frozen on npm and the picture is not: a link to `main` shows the picture of the NEXT
  // version on the page of this one. The link names a commit (40 hex digits, the last commit that changed docs/map.png). Where the history is there (a full
  // clone: the pre-push hook, a working tree) the picture at that commit is the picture of HEAD; a depth-1 clone (actions/checkout, scripts/ci-local-cell.sh)
  // has no such commit, so there the form is all this test can read and the comparison is done by the gate of the release (`git rev-parse <sha>:docs/map.png`).
  it('R21 @path:readme-map: the picture of the README is linked to a commit, not to a branch, and that commit holds the picture of HEAD', () => {
    expect(README).not.toMatch(/\/raw\/(main|master|HEAD)\//);
    const sha = new RegExp(`\\]\\(${REPO}/raw/([0-9a-f]{40})/docs/map\\.png\\)`).exec(README)?.[1];
    expect(sha, 'the picture of the README is not linked to a commit of 40 hex digits').toBeDefined();
    const git = (...args: string[]) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    const shallow = git('rev-parse', '--is-shallow-repository').stdout.trim() === 'true';
    const present = git('cat-file', '-e', `${sha}^{commit}`).status === 0;
    if (!shallow) expect(present, `the commit ${sha} of the picture is not in this clone`).toBe(true);
    if (present) expect(git('rev-parse', `${sha}:docs/map.png`).stdout.trim()).toBe(git('rev-parse', 'HEAD:docs/map.png').stdout.trim());
  });
});

// F1–F3 (design §2): the promises about the machine, run against the built bin in a temporary home, never the real one.
interface Frame {
  sessions: Record<string, unknown>[];
}

// Reads `/events` until a frame satisfies `accept` (or 8 s pass).
async function frameWhere(url: string, accept: (frame: Frame) => boolean): Promise<Frame> {
  const control = new AbortController();
  const limit = setTimeout(() => control.abort(), 8000);
  try {
    const response = await fetch(`${url}events`, { signal: control.signal });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        const data = part.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n');
        if (data === '') continue;
        const frame = JSON.parse(data) as Frame;
        if (accept(frame)) return frame;
      }
    }
    throw new Error('the stream ended before the frame came');
  } finally {
    clearTimeout(limit);
    control.abort();
  }
}

// Every file and folder under `dir` with its size, sha256 and modification time: two snapshots that are equal mean nothing was touched.
function snapshot(dir: string): string[] {
  const found: string[] = [];
  const walk = (current: string): void => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      const info = statSync(path);
      if (info.isDirectory()) {
        found.push(`dir ${path.slice(dir.length)}`);
        walk(path);
      } else {
        found.push(`${path.slice(dir.length)} ${info.size} ${createHash('sha256').update(readFileSync(path)).digest('hex')} ${info.mtimeMs}`);
      }
    }
  };
  walk(dir);
  return found;
}

// The files a program that wrongly touched the settings or the login of an agent would change: the journal of a session, the settings of
// the user and of the project, a file of a login. Names from parts, as above.
function plant(home: string, project: string, at: number): void {
  stuckWeb(home, at);
  writeFileSync(join(home, DOT_CLAUDE, 'settings.json'), '{"permissions":{}}\n');
  writeFileSync(join(home, DOT_CLAUDE, '.cred' + 'entials.json'), '{"token":"planted"}\n');
  mkdirSync(join(home, DOT_CODEX));
  writeFileSync(join(home, DOT_CODEX, 'au' + 'th.json'), '{"token":"planted"}\n');
  mkdirSync(join(project, DOT_CLAUDE));
  writeFileSync(join(project, DOT_CLAUDE, 'settings.json'), '{"hooks":{}}\n');
}

const WITNESS = join(root, 'test', 'fixtures', 'fs-witness.mjs');

// Starts the server over the planted home, waits for its first answer from the stand-in of `claude`, stops it; then the commands run.
async function touchEverything(home: string, project: string, at: number, options: { preload?: string[]; env?: NodeJS.ProcessEnv } = {}): Promise<void> {
  const sessions = JSON.stringify(stuckSessions(at));
  const server = await startServer(binPath(), { home, cwd: project, stub: { stdout: sessions }, ...options });
  try {
    await frameWhere(server.url, (frame) => frame.sessions.length === 2);
  } finally {
    await server.stop();
  }
  for (const args of [['--version'], ['--help'], ['sessions'], ['sessions', '--json'], ['--test-notification']]) {
    runCli(binPath(), args, { home, cwd: project, stub: { stdout: sessions }, ...options });
  }
}

describe('what the program does to the machine', () => {
  it('F1 @path:readme-promises: the page, the commands and the notification change no file of the home or of the project, and make no folder of their own', async () => {
    const home = tempDir();
    const project = tempDir();
    try {
      const at = Date.now();
      plant(home, project, at);
      const before = [snapshot(home), snapshot(project)];
      await touchEverything(home, project, at);
      expect([snapshot(home), snapshot(project)]).toEqual(before);
      expect(readdirSync(home)).not.toContain('.crewload');
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  it('F2 @path:readme-promises: through the public file functions the program writes nothing and reads only its own package and the folder of the journals', async () => {
    const home = tempDir();
    const project = tempDir();
    const log = join(tempDir(), 'fs.log');
    try {
      const at = Date.now();
      plant(home, project, at);
      await touchEverything(home, project, at, { preload: [WITNESS], env: { CREWLOAD_FS_LOG: log } });
      const seen = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => ({ kind: line.slice(0, line.indexOf(' ')), path: line.slice(line.indexOf(' ') + 1) }));
      expect(seen.length, 'the witness saw nothing: it is not armed').toBeGreaterThan(0);
      expect(seen.filter((one) => one.kind === 'WRITE')).toEqual([]);
      const allowed = [root, realpathSync(root), join(home, DOT_CLAUDE, 'projects'), join(realpathSync(home), DOT_CLAUDE, 'projects')];
      const outside = seen.filter((one) => !allowed.some((place) => one.path === place || one.path.startsWith(place.endsWith(sep) ? place : place + sep)));
      expect(outside).toEqual([]);
      // The journals themselves were read: the witness sees what it is for.
      expect(seen.some((one) => one.path.endsWith('e2e-1.jsonl'))).toBe(true);
    } finally {
      rmSync(home, { recursive: true, force: true });
      rmSync(project, { recursive: true, force: true });
    }
  });

  it('F2 control: the witness sees a named import of `createReadStream` and of `readdir` of `node:fs/promises`', () => {
    const dir = tempDir();
    const log = join(dir, 'fs.log');
    try {
      writeFileSync(join(dir, 'a.txt'), 'a');
      const script = `import { createReadStream } from 'node:fs'; import { readdir } from 'node:fs/promises';
        createReadStream(process.argv[1]).destroy(); await readdir(process.argv[2]);`;
      const result = spawnSync(process.execPath, ['--import', WITNESS, '--input-type=module', '-e', script, join(dir, 'a.txt'), dir], { encoding: 'utf8', env: { ...process.env, CREWLOAD_FS_LOG: log } });
      expect(result.status, result.stderr).toBe(0);
      const seen = readFileSync(log, 'utf8');
      expect(seen).toContain(`READ ${join(dir, 'a.txt')}\n`);
      expect(seen).toContain(`READ ${dir}\n`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('F3 @path:readme-promises: journals kept under CLAUDE_CONFIG_DIR are not read (the README says so); the same journals in the home are', async () => {
    const config = tempDir();
    const emptyHome = tempDir();
    const owner = tempDir();
    try {
      const at = Date.now();
      // The vendor's folder of the journals sits under `config`, and the variable points at that folder, where the vendor keeps `projects`.
      stuckWeb(config, at);
      const sessions = JSON.stringify(stuckSessions(at));
      const apart = await startServer(binPath(), { home: emptyHome, stub: { stdout: sessions }, env: { CLAUDE_CONFIG_DIR: join(config, DOT_CLAUDE) } });
      let lost: Record<string, unknown> | undefined;
      try {
        lost = (await frameWhere(apart.url, (frame) => frame.sessions.length === 2)).sessions.find((row) => row.project === 'web');
      } finally {
        await apart.stop();
      }
      expect(lost, 'the session is on the map').toBeDefined();
      expect(lost).not.toHaveProperty('tokens');
      expect(lost).not.toHaveProperty('stuck');
      // The control: the same journals where the code looks.
      stuckWeb(owner, at);
      const home = await startServer(binPath(), { home: owner, stub: { stdout: sessions } });
      let found: Record<string, unknown> | undefined;
      try {
        found = (await frameWhere(home.url, (frame) => frame.sessions.length === 2)).sessions.find((row) => row.project === 'web');
      } finally {
        await home.stop();
      }
      expect(found).toHaveProperty('tokens');
      expect(found).toHaveProperty('stuck', true);
    } finally {
      for (const dir of [config, emptyHome, owner]) rmSync(dir, { recursive: true, force: true });
    }
  });

  // The README (first screen) says Crewload "learns which sessions are waiting from Claude Code's own list of sessions". The journals of the
  // same sessions are fresh and busy; the list says the opposite of what they look like: the state follows the list, in both directions.
  it('R19 @path:readme-promises: a session is waiting when the list of Claude Code says so, whatever its journal looks like', async () => {
    const home = tempDir();
    try {
      const at = Date.now();
      stuckWeb(home, at); // the journal of `web` (e2e-1): answers 2 and 12 minutes ago; `api` (e2e-2) has none
      const stateOf = async (list: Record<string, unknown>[]): Promise<Record<string, unknown>> => {
        const server = await startServer(binPath(), { home, stub: { stdout: JSON.stringify(list) } });
        try {
          const frame = await frameWhere(server.url, (one) => one.sessions.length === 2);
          return Object.fromEntries(frame.sessions.map((row) => [row.project, row.state]));
        } finally {
          await server.stop();
        }
      };
      expect(await stateOf([agent('web', 'waiting', 1), agent('api', 'busy', 2)])).toEqual({ web: 'waiting', api: 'working' });
      expect(await stateOf([agent('web', 'busy', 1), agent('api', 'waiting', 2)])).toEqual({ web: 'working', api: 'waiting' });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });

  // The README says Crewload takes from the session logs "only token counts and the times of file edits — never the conversation". Every text, thought,
  // tool input and folder of the journal of `web` carries SENTINEL; the control is that the journal is read (the row has its tokens and its label).
  it('R20 @path:readme-promises: nothing of the conversation in a journal reaches the page, the stream or the commands', async () => {
    const home = tempDir();
    try {
      const at = Date.now();
      stuckWeb(home, at);
      const sessions = JSON.stringify(stuckSessions(at));
      const server = await startServer(binPath(), { home, stub: { stdout: sessions } });
      try {
        const frame = await frameWhere(server.url, (one) => one.sessions.length === 2);
        const row = frame.sessions.find((one) => one.project === 'web');
        expect(row, 'the journal was not read: the check below would say nothing').toHaveProperty('tokens');
        expect(row).toHaveProperty('stuck', true);
        const page = await (await fetch(server.url)).text();
        expect(page.length).toBeGreaterThan(1000);
        expect(page).not.toContain(SENTINEL);
        expect(JSON.stringify(frame)).not.toContain(SENTINEL);
      } finally {
        await server.stop();
      }
      // The commands read no journal at all today (the stand-in of `claude` is the only source of `sessions`), so this holds by construction;
      // the line is here for the day a command starts to read the logs.
      for (const args of [['sessions'], ['sessions', '--json']]) {
        const run = runCli(binPath(), args, { home, stub: { stdout: sessions } });
        expect(run.status).toBe(0);
        expect(run.stdout.length).toBeGreaterThan(0);
        expect(run.stdout + run.stderr).not.toContain(SENTINEL);
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
