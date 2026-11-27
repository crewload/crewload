import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LOG_ENV, parseLog } from './net-log.mjs';

// Repository root: the parent of test/.
export const root = fileURLToPath(new URL('..', import.meta.url));

// Absolute file URL of the guard. A relative './test/net-guard.mjs' works only from the root
// of the repository, and some tests run a copy of dist/ from a temporary directory.
export const guardUrl = pathToFileURL(join(root, 'test', 'net-guard.mjs')).href;

export interface Package {
  version: string;
  bin: { crewload: string };
  [key: string]: unknown;
}

export function readPackage(dir: string = root): Package {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Package;
}

// The bin target as the package declares it (not a literal).
export function binPath(dir: string = root): string {
  return join(dir, readPackage(dir).bin.crewload);
}

// A temporary directory whose name contains a space, so that paths with spaces are exercised.
export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'crewload test '));
}

export interface CliRun {
  status: number | null;
  stdout: string;
  stderr: string;
  armed: number;
  blocks: { kind: string; target: string }[];
  guardLog: string;
}

// Every run of the built CLI in the tests goes through here, under the network guard.
export function runCli(cli: string, args: string[]): CliRun {
  const dir = tempDir();
  const logFile = join(dir, 'guard.log');
  try {
    const run = spawnSync(process.execPath, ['--import', guardUrl, cli, ...args], {
      encoding: 'utf8',
      env: { ...process.env, [LOG_ENV]: logFile },
    });
    let guardLog = '';
    try {
      guardLog = readFileSync(logFile, 'utf8');
    } catch {
      guardLog = '';
    }
    const { armed, blocks } = parseLog(guardLog);
    return { status: run.status, stdout: run.stdout, stderr: run.stderr, armed, blocks, guardLog };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

// Environment for every git, npm or node child in a temporary tree (design F3-F5): nothing of the
// parent git process (GIT_INDEX_FILE, GIT_PREFIX, GIT_AUTHOR_*) reaches the child, the home is empty,
// no global or system git config is read. Otherwise a test run from the real pre-commit writes into
// the index of this repository.
export function isolatedEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith('GIT_') && !key.startsWith('npm_')) env[key] = value;
  }
  return {
    ...env,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    GIT_CONFIG_GLOBAL: join(home, '.gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
  };
}

// Runs a command with the isolated environment; `cwd` is where it runs.
export function run(command: string, args: string[], cwd: string, home: string, extraEnv: NodeJS.ProcessEnv = {}): Run {
  const result = spawnSync(command, args, { cwd, encoding: 'utf8', env: { ...isolatedEnv(home), ...extraEnv } });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

// Writes files (relative path -> content) under `dir`, creating the directories.
export function writeTree(dir: string, files: Record<string, string>): void {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
}

export function readText(path: string, dir: string = root): string {
  return readFileSync(join(dir, path), 'utf8');
}
