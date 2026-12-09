import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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

// Settings of the stand-in for the `claude` program (test/fixtures/claude-stub.mjs).
export interface StubOptions {
  mode?: 'print' | 'big' | 'flood' | 'selfkill' | 'hang' | 'leak-fetch' | 'leak-connect' | 'leak-spawn';
  fixture?: string; // absolute path of a JSON file the stub prints
  stdout?: string;
  stderr?: string;
  exit?: number;
  guarded?: boolean; // false: the wrapper does not preload the network guard (control of the witness)
  executable?: boolean; // false: the wrapper has no execute bit (EACCES)
  hold?: { ms: number; pidFile: string }; // a background process that keeps the stdout pipe open after the stub exits
}

export interface RunOptions {
  stub?: StubOptions;
  path?: string; // PATH of the run when there is no stub; default: a fresh empty directory
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  home?: string; // given: the run uses it as HOME and neither creates nor removes it (the test owns it)
  preload?: string[]; // more `--import` files after the network guard (the witness of listen)
  cwd?: string; // where the program runs (default: the directory of the test run); a test that watches the project directory owns it
}

export interface StubCall {
  argv: string[];
  stdin: string;
  pid: number;
  env: { disableNonessential: string | null; netLog: boolean };
  /** The whole environment of the stand-in, keys and values (N3b-1). */
  environ: Record<string, string>;
}

export interface CliRun {
  status: number | null;
  signal: NodeJS.Signals | null;
  elapsedMs: number;
  stdout: string;
  stderr: string;
  armed: number;
  armedPids: number[];
  blocks: { kind: string; target: string }[];
  allows: { kind: string; target: string }[];
  stubCalls: StubCall[];
  homeEntries: string[];
  guardLog: string;
}

// Absolute path of a fixture answer of `claude agents --json --all` (invented samples, see test/fixtures).
export function agentsFixture(name: string): string {
  return join(root, 'test', 'fixtures', 'claude-agents', `${name}.json`);
}

// Single quotes for sh.
function shq(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

// Writes a `claude` wrapper into `binDir`; the stub logic stays in the tracked test/fixtures/claude-stub.mjs.
// The wrapper is written at run time: it needs the absolute node and the absolute guard URL of this machine.
export function writeStub(dir: string, binDir: string, stub: StubOptions): string {
  mkdirSync(binDir, { recursive: true });
  const argvLog = join(dir, 'calls.jsonl');
  const configFile = join(dir, 'stub.json');
  writeFileSync(configFile, JSON.stringify({ ...stub, argvLog }));
  const stubFile = join(root, 'test', 'fixtures', 'claude-stub.mjs');
  const guard = stub.guarded === false ? '' : ` --import ${shq(guardUrl)}`;
  const hold = stub.hold
    ? `${shq(process.execPath)} -e ${shq(`setTimeout(function(){},${stub.hold.ms})`)} & echo $! > ${shq(stub.hold.pidFile)}\n`
    : '';
  const wrapper = join(binDir, 'claude');
  writeFileSync(
    wrapper,
    `#!/bin/sh\n${hold}export STUB_CONFIG=${shq(configFile)}\nexec ${shq(process.execPath)}${guard} ${shq(stubFile)} "$@"\n`,
    { mode: stub.executable === false ? 0o644 : 0o755 },
  );
  return argvLog;
}

// Message for an `expect` on a run: what the CLI said and what the guard saw (without it a failure
// reads only `expected 1 to be 0`).
export function describeRun(run: CliRun): string {
  return `stderr:\n${run.stderr}\nguard log:\n${run.guardLog}`;
}

export function readStubCalls(file: string): StubCall[] {
  try {
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.length > 0)
      .map((l) => JSON.parse(l) as StubCall);
  } catch {
    return [];
  }
}

// The network guard first, then the files a test preloads.
function imports(preload: string[] = []): string[] {
  return [guardUrl, ...preload.map((file) => pathToFileURL(file).href)].flatMap((url) => ['--import', url]);
}

// Every run of the built CLI in the tests goes through here, under the network guard.
// PATH is a fresh empty directory (or the directory of the stub, or `options.path`): the real `claude`
// of the machine is unreachable. HOME and XDG_* are an empty directory too, handed back as `homeEntries`.
export function runCli(cli: string, args: string[], options: RunOptions = {}): CliRun {
  const dir = tempDir();
  const logFile = join(dir, 'guard.log');
  const home = options.home ?? join(dir, 'home');
  if (options.home === undefined) mkdirSync(home);
  try {
    let pathDir: string;
    let stubLog = '';
    if (options.stub) {
      pathDir = join(dir, 'bin');
      stubLog = writeStub(dir, pathDir, options.stub);
    } else if (options.path !== undefined) {
      pathDir = options.path;
    } else {
      pathDir = join(dir, 'empty-bin');
      mkdirSync(pathDir);
    }
    const started = Date.now();
    const run = spawnSync(process.execPath, [...imports(options.preload), cli, ...args], {
      cwd: options.cwd,
      encoding: 'utf8',
      timeout: options.timeoutMs ?? 15000,
      killSignal: 'SIGKILL',
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        PATH: pathDir,
        HOME: home,
        USERPROFILE: home,
        XDG_CONFIG_HOME: join(home, '.config'),
        XDG_DATA_HOME: join(home, '.local', 'share'),
        XDG_CACHE_HOME: join(home, '.cache'),
        ...options.env,
        [LOG_ENV]: logFile,
      },
    });
    const elapsedMs = Date.now() - started;
    let guardLog = '';
    try {
      guardLog = readFileSync(logFile, 'utf8');
    } catch {
      guardLog = '';
    }
    const { armed, armedPids, blocks, allows } = parseLog(guardLog);
    return {
      status: run.status,
      signal: run.signal,
      elapsedMs,
      stdout: run.stdout ?? '',
      stderr: run.stderr ?? '',
      armed,
      armedPids,
      blocks,
      allows,
      stubCalls: stubLog ? readStubCalls(stubLog) : [],
      homeEntries: readdirSync(home),
      guardLog,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// A running `crewload` (the server). `runCli` is `spawnSync` and cannot hold a process that does not end, so the
// server has its own starter: same guard, same empty PATH and HOME, CREWLOAD_NOTIFY=0 unless the test says otherwise.
export interface Server {
  /** The address the product printed. */
  url: string;
  port: number;
  child: ChildProcess;
  stdout(): string;
  stderr(): string;
  guardLog(): string;
  /** The calls of the stand-in `claude` so far; read them before `stop`, which removes the directory of the log. */
  stubCalls(): StubCall[];
  /** Sends the signal, waits for the exit (SIGKILL after 5 s), hands back the guard log and removes the temporary directory. */
  stop(signal?: NodeJS.Signals): Promise<{ status: number | null; signal: NodeJS.Signals | null; guardLog: string }>;
}

export interface ServerOptions {
  stub?: StubOptions;
  env?: NodeJS.ProcessEnv;
  args?: string[];
  home?: string; // as in RunOptions
  preload?: string[]; // as in RunOptions
  cwd?: string; // as in RunOptions
}

// The address line of the product: a whole line, so the line of a second instance ("… already running at <address>") is not one (D7).
export const URL_LINE = /^http:\/\/127\.0\.0\.1:(\d+)\/$/m;

export async function startServer(cli: string, options: ServerOptions = {}): Promise<Server> {
  const dir = tempDir();
  const logFile = join(dir, 'guard.log');
  const home = options.home ?? join(dir, 'home');
  const binDir = join(dir, 'bin');
  if (options.home === undefined) mkdirSync(home);
  mkdirSync(binDir);
  const stubLog = options.stub ? writeStub(dir, binDir, options.stub) : undefined;
  const child = spawn(process.execPath, [...imports(options.preload), cli, ...(options.args ?? [])], {
    cwd: options.cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      PATH: binDir,
      HOME: home,
      USERPROFILE: home,
      XDG_CONFIG_HOME: join(home, '.config'),
      XDG_DATA_HOME: join(home, '.local', 'share'),
      XDG_CACHE_HOME: join(home, '.cache'),
      CREWLOAD_NOTIFY: '0',
      ...options.env,
      [LOG_ENV]: logFile,
    },
  });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += String(chunk)));
  child.stderr.on('data', (chunk) => (stderr += String(chunk)));
  const ended = new Promise<{ status: number | null; signal: NodeJS.Signals | null }>((resolve) => {
    child.on('close', (status, signal) => resolve({ status, signal }));
  });
  const guardLog = (): string => {
    try {
      return readFileSync(logFile, 'utf8');
    } catch {
      return '';
    }
  };
  const stop = async (signal: NodeJS.Signals = 'SIGTERM') => {
    const kill = setTimeout(() => child.kill('SIGKILL'), 5000);
    child.kill(signal);
    const result = await ended;
    clearTimeout(kill);
    return result;
  };
  const port = await new Promise<number>((resolve, reject) => {
    const fail = (why: string) => reject(new Error(`${why}\nstdout:\n${stdout}\nstderr:\n${stderr}\nguard log:\n${guardLog()}`));
    const limit = setTimeout(() => {
      child.kill('SIGKILL');
      fail('no address in 10 s');
    }, 10_000);
    const look = () => {
      const found = URL_LINE.exec(stdout);
      if (!found) return;
      clearTimeout(limit);
      resolve(Number(found[1]));
    };
    child.stdout.on('data', look);
    child.on('close', (status, signal) => {
      clearTimeout(limit);
      fail(`the process ended before it printed an address (status ${String(status)}, signal ${String(signal)})`);
    });
  }).catch((error: unknown) => {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    child,
    stdout: () => stdout,
    stderr: () => stderr,
    guardLog,
    stubCalls: () => (stubLog === undefined ? [] : readStubCalls(stubLog)),
    stop: async (signal) => {
      try {
        const result = await stop(signal);
        return { ...result, guardLog: guardLog() };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  };
}

// Verdict on the tree of processes of one run (S35): the product plus `children` stand-ins, every one under the guard,
// the pid of each stand-in is the pid the stand-in wrote itself, nothing was blocked. Empty list = the tree is clean.
// `blocks`: how many BLOCK lines the run is meant to hold (the notification program under the guard: one); any other is a violation.
export function treeVerdict(run: CliRun, { children, blocks = 0 }: { children: number; blocks?: number }): string[] {
  const problems: string[] = [];
  if (run.armedPids.length !== 1 + children) {
    problems.push(`armed ${run.armedPids.length} processes, expected ${1 + children}: a process runs without the guard`);
  }
  for (let i = 0; i < children; i += 1) {
    const recorded = run.stubCalls[i]?.pid;
    if (recorded === undefined || run.armedPids[i + 1] !== recorded) {
      problems.push(`child ${i + 1}: the guard armed pid ${String(run.armedPids[i + 1])}, the stand-in recorded pid ${String(recorded)}`);
    }
  }
  if (run.blocks.length !== blocks) problems.push(`BLOCK ${run.blocks.map((b) => b.kind).join(', ')} (expected ${blocks})`);
  return problems;
}

// Environment of a probe of the guard (net-probe.mjs): PATH is an empty directory (the real `curl` and `claude`
// are unreachable even under a broken guard) or the directory of a stub for the classes that must pass.
export function probeEnv(logFile: string, stubDir?: string): { env: NodeJS.ProcessEnv; pathDir: string } {
  const pathDir = stubDir ?? mkdtempSync(join(tmpdir(), 'crewload probe path '));
  return { env: { ...process.env, PATH: pathDir, [LOG_ENV]: logFile }, pathDir };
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
