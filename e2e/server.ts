import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { binPath, root, tempDir, URL_LINE } from '../test/helpers.js';

// The stand of the e2e specs of the notification (card N3, slice b). Unlike `startServer` of test/helpers.ts it does NOT
// load the network guard: the guard refuses every program but `claude agents --json --all`, and these specs need the
// product to start the notifier. PATH holds one directory: the stand-in of `claude` (the answer is a file the spec
// rewrites) and, unless `notifier` is 'none', the stand-in of the notification program. HOME is a temporary directory.
// Linux only (the container of scripts/e2e-linux.sh): the product chooses `notify-send` there.

export type Notifier = 'ok' | 'fail' | 'hang' | 'none';

// How the stand-in of `claude` answers: `ok` prints the answer file; every other mode is one reason of a source that failed
// (`not-found`: the program is gone from PATH).
// `gate` holds the answer until the spec calls `release()` (the page before the first poll ends).
export type Source = 'ok' | 'not-found' | 'timeout' | 'version-too-old' | 'bad-output' | 'stopped' | 'gate';

export interface StandOptions {
  notifier?: Notifier;
  args?: string[];
  env?: NodeJS.ProcessEnv;
  sessions?: unknown[]; // the answer of the stand-in of `claude agents --json --all`; default: no session
  source?: Source; // how the stand-in answers from the first poll; default: `ok`
  entry?: string; // the file node runs; default: the CLI of the package (card N3b: the stand-in write route test/fixtures/serve-write.mjs)
  home?: string; // HOME of the process; given, it is neither made nor removed here: the spec owns it (card N3b, two runs on one HOME)
  preload?: string[]; // files loaded with `--import` before the entry (the witness of listen); the e2e stand has no network guard
  cwd?: string; // the working directory of the process; default: the one of the spec (card N3c: the spec owns it and lists it after)
}

// The arguments of node for one run of the stand: the preloaded files, the entry, the arguments of the spec.
function argv(options: StandOptions): string[] {
  return [...(options.preload ?? []).flatMap((file) => ['--import', pathToFileURL(file).href]), options.entry ?? binPath(), ...(options.args ?? [])];
}

interface Prepared {
  dir: string;
  env: NodeJS.ProcessEnv;
  answerFile: string;
  claudeLog: string;
  notifyLog: string;
  /** Rewrites the stand-in of the notification program: the next call of the product meets the new mode. */
  setNotifier(mode: Notifier): void;
  /** Rewrites the stand-in of `claude`: the next poll of the product meets the new mode. */
  setSource(mode: Source): void;
  /** Lets a stand-in in the mode `gate` print its answer. */
  release(): void;
}

function lines(file: string): string[] {
  try {
    return readFileSync(file, 'utf8').split('\n').filter((l) => l !== '');
  } catch {
    return [];
  }
}

function prepare({ notifier = 'ok', env = {}, sessions = [], source = 'ok', home: given }: StandOptions): Prepared {
  const dir = tempDir();
  const bin = join(dir, 'bin');
  const home = given ?? join(dir, 'home');
  mkdirSync(bin);
  if (given === undefined) mkdirSync(home);
  const answerFile = join(dir, 'answer.json');
  const claudeLog = join(dir, 'claude-calls.jsonl');
  const notifyLog = join(dir, 'notify-calls.jsonl');
  writeFileSync(answerFile, JSON.stringify(sessions));
  const wrap = (name: string, file: string, exports: string): void => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${exports}exec '${process.execPath}' '${join(root, 'test', 'fixtures', file)}' "$@"\n`);
    chmodSync(join(bin, name), 0o755);
  };
  // The modes of test/fixtures/claude-stub.mjs that make each reason (src/sources/claude.ts): `hang` outlives the 5 s of the product, an
  // error code with `unknown option` on stderr is an old version, a valid JSON that is not a list is an answer nobody understands, a
  // signal is a source that stopped. Only `ok` names the answer file: the stub prefers it to `stdout`.
  const stubs: Record<Exclude<Source, 'not-found'>, Record<string, unknown>> = {
    ok: { fixture: answerFile },
    timeout: { mode: 'hang' },
    'version-too-old': { stdout: '', stderr: 'error: unknown option --json\n', exit: 1 },
    'bad-output': { stdout: '{"sessions":[]}' },
    stopped: { mode: 'selfkill' },
    gate: { mode: 'gate', gate: join(dir, 'gate'), fixture: answerFile },
  };
  const setSource = (mode: Source): void => {
    if (mode === 'not-found') {
      rmSync(join(bin, 'claude'), { force: true });
    } else {
      writeFileSync(join(dir, 'stub.json'), JSON.stringify({ ...stubs[mode], argvLog: claudeLog }));
      wrap('claude', 'claude-stub.mjs', `export STUB_CONFIG='${join(dir, 'stub.json')}'\n`);
    }
  };
  setSource(source);
  const setNotifier = (mode: Notifier): void => {
    if (mode === 'none') rmSync(join(bin, 'notify-send'), { force: true });
    else wrap('notify-send', 'notify-shim.mjs', `export NOTIFY_LOG='${notifyLog}'\nexport NOTIFY_MODE='${mode}'\n`);
  };
  setNotifier(notifier);
  return {
    dir,
    answerFile,
    claudeLog,
    notifyLog,
    setNotifier,
    setSource,
    release: () => writeFileSync(join(dir, 'gate'), ''),
    env: { ...process.env, PATH: bin, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), CREWLOAD_NOTIFY: undefined, ...env },
  };
}

// One run of the command that ends by itself (`--test-notification`): what it said, how it ended, what the notifier saw.
export function runOnce(options: StandOptions & { timeoutMs?: number }): { status: number | null; stdout: string; stderr: string; notifications: string[][]; elapsedMs: number } {
  const stand = prepare(options);
  try {
    const started = Date.now();
    const run = spawnSync(process.execPath, argv(options), { encoding: 'utf8', env: stand.env, timeout: options.timeoutMs ?? 20_000, killSignal: 'SIGKILL' });
    return { status: run.status, stdout: run.stdout, stderr: run.stderr, notifications: lines(stand.notifyLog).map((l) => JSON.parse(l) as string[]), elapsedMs: Date.now() - started };
  } finally {
    rmSync(stand.dir, { recursive: true, force: true });
  }
}

export interface Stand {
  url: string;
  port: number;
  pid: number;
  setSessions(sessions: unknown[]): void;
  /** Switches the stand-in of the notification program (`none`: the program is gone from PATH). */
  setNotifier(mode: Notifier): void;
  /** Switches the stand-in of `claude` to the mode (`not-found`: the program is gone from PATH). */
  setSource(mode: Source): void;
  /** Lets a stand-in in the mode `gate` print its answer. */
  release(): void;
  /** How many times the product asked the source. */
  calls(): number;
  /** The argument lists the notifier was started with, in order. */
  notifyLog(): string[][];
  /** The whole environment the notifier was started with, one record per call, in order. */
  notifyEnv(): Record<string, string>[];
  stdout(): string;
  stderr(): string;
  stop(): Promise<void>;
}

export async function startStand(options: StandOptions = {}): Promise<Stand> {
  const stand = prepare(options);
  const child: ChildProcess = spawn(process.execPath, argv(options), { stdio: ['ignore', 'pipe', 'pipe'], env: stand.env, ...(options.cwd === undefined ? {} : { cwd: options.cwd }) });
  let stdout = '';
  let stderr = '';
  child.stdout!.on('data', (c) => (stdout += String(c)));
  child.stderr!.on('data', (c) => (stderr += String(c)));
  const ended = new Promise<void>((resolve) => child.on('close', () => resolve()));
  const stop = async (): Promise<void> => {
    if (child.exitCode === null && child.signalCode === null) {
      const kill = setTimeout(() => child.kill('SIGKILL'), 5000);
      child.kill('SIGTERM');
      await ended;
      clearTimeout(kill);
    }
    rmSync(stand.dir, { recursive: true, force: true });
  };
  const port = await new Promise<number>((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error(`no address in 10 s\nstdout:\n${stdout}\nstderr:\n${stderr}`)), 10_000);
    child.stdout!.on('data', () => {
      const found = URL_LINE.exec(stdout);
      if (found) {
        clearTimeout(limit);
        resolve(Number(found[1]));
      }
    });
    // A process that ended before its address line (a second instance, a crash) fails the stand at once, not after 10 s.
    child.on('close', (status, signal) => {
      clearTimeout(limit);
      reject(new Error(`the process ended before it printed an address (status ${String(status)}, signal ${String(signal)})\nstdout:\n${stdout}\nstderr:\n${stderr}`));
    });
  }).catch(async (error: unknown) => {
    await stop();
    throw error;
  });
  // The first poll is the baseline of the page: nobody is notified for it, and the pages are drawn from the snapshot it makes. A spec
  // that changes the answer of the source, or opens a page, before it happened would race with it: wait until the source was asked
  // once, and a moment more for its answer to be read.
  const asked = Date.now() + 10_000;
  while (lines(stand.claudeLog).length < 1 && Date.now() < asked) await new Promise((resolve) => setTimeout(resolve, 50));
  await new Promise((resolve) => setTimeout(resolve, 300));
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    pid: child.pid!,
    setSessions: (sessions) => writeFileSync(stand.answerFile, JSON.stringify(sessions)),
    setNotifier: stand.setNotifier,
    setSource: stand.setSource,
    release: stand.release,
    calls: () => lines(stand.claudeLog).length,
    notifyLog: () => lines(stand.notifyLog).map((l) => JSON.parse(l) as string[]),
    notifyEnv: () => lines(`${stand.notifyLog}.env`).map((l) => JSON.parse(l) as Record<string, string>),
    stdout: () => stdout,
    stderr: () => stderr,
    stop,
  };
}

// One record of the answer of the stand-in of `claude agents --json --all`. `n` makes the session id and the pid; the name of the folder is the argument.
export function agent(project: string, status: 'busy' | 'idle' | 'waiting', n: number): Record<string, unknown> {
  return {
    cwd: `/work/${project}`,
    kind: 'interactive',
    name: 'synthetic name',
    pid: 5_000_000 + n,
    sessionId: `e2e-${n}`,
    startedAt: 1_700_000_000_000,
    status,
    ...(status === 'waiting' ? { waitingFor: 'synthetic question' } : {}),
  };
}
