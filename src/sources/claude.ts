// Source of the sessions of Claude Code: one call of `claude agents --json --all`; this file reads nothing else (the tokens and the times of the
// file edits of a session come from its logs, in `cost/transcripts.ts`, card N6a).
import { spawn } from 'node:child_process';
import type { Session, SessionState, WaitReason } from '../model.js';

// `stopped`: the program did not finish its answer (a signal, an error code that is not an old version, an answer above the ceiling, a start that failed).
// `bad-output`: the program finished with code 0 and the answer is not a list of sessions.
export type SourceReason = 'not-found' | 'timeout' | 'version-too-old' | 'bad-output' | 'stopped';
export type SourceResult = { ok: true; sessions: Session[] } | { ok: false; reason: SourceReason };

// `status` describes the live process, `state` the life cycle of a background session.
const FROM_STATUS = new Map<string, SessionState>([
  ['busy', 'working'],
  ['waiting', 'waiting'],
  ['idle', 'idle'],
]);
const FROM_STATE = new Map<string, SessionState>([
  ['working', 'working'],
  ['blocked', 'waiting'],
  ['done', 'done'],
  ['failed', 'failed'],
  ['stopped', 'done'],
]);
// The strongest recognised value wins: a finished session stays finished, waiting hides working and idle.
const RANK: Record<SessionState, number> = { unknown: 0, idle: 1, working: 2, waiting: 3, done: 4, failed: 4 };
const REASONS = new Map<string, WaitReason>([
  ['permission prompt', 'permission'],
  ['input needed', 'input'],
  ['sandbox request', 'sandbox'],
  ['worker request', 'worker'],
  ['dialog open', 'dialog'],
]);
const MAX_DATE_MS = 8.64e15;

function lookup(map: Map<string, SessionState>, value: unknown): SessionState | undefined {
  return typeof value === 'string' ? map.get(value) : undefined;
}

function firstKey(item: Record<string, unknown>): string | undefined {
  for (const field of ['sessionId', 'id']) {
    const value = item[field];
    if (typeof value === 'string' && value !== '') return value;
  }
  return undefined;
}

function projectOf(cwd: unknown): string | undefined {
  if (typeof cwd !== 'string' || cwd === '') return undefined;
  const parts = cwd.split('/').filter((p) => p !== '');
  return parts.length === 0 ? '/' : parts[parts.length - 1];
}

// The ids this program makes up (`unkeyed#3` for an item with no id, `x#2` for a repeat) end in `#<number>` and depend on the
// order of the answer; an id of the source itself is taken to have no such tail (the map rejects `#` in ids, decision D11).
export const isSyntheticId = (id: string): boolean => /#\d+$/.test(id);

// An id that is unique in this run: the repeat of a key gets `#2`, `#3`, ... and the suffix is checked against the taken ids.
function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}#${n}`;
  used.add(id);
  return id;
}

export function toSessions(items: unknown[]): Session[] {
  const used = new Set<string>();
  return items.map((item, index) => {
    const fields = isRecord(item) ? item : {};
    const id = uniqueId(firstKey(fields) ?? `unkeyed#${index}`, used);
    let state: SessionState = 'unknown';
    for (const candidate of [lookup(FROM_STATUS, fields.status), lookup(FROM_STATE, fields.state)]) {
      if (candidate !== undefined && RANK[candidate] > RANK[state]) state = candidate;
    }
    const session: Session = { provider: 'claude-code', id, state };
    const project = projectOf(fields.cwd);
    if (project !== undefined) session.project = project;
    const waitingFor = fields.waitingFor;
    if (state === 'waiting' && waitingFor !== undefined && waitingFor !== null) {
      session.reason = (typeof waitingFor === 'string' ? REASONS.get(waitingFor) : undefined) ?? 'other';
    }
    const started = fields.startedAt;
    if (typeof started === 'number' && Number.isFinite(started) && started >= 0 && started <= MAX_DATE_MS) {
      session.startedAt = started;
    }
    return session;
  });
}

// The child gets 5 s; the answer may be at most 8 MiB (the real answer of a busy machine is a few KB).
const TIMEOUT_MS = 5000;
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
// Only this one phrase of the stderr of the child is looked at (a Claude Code that does not know the command); the text is never kept.
const UNKNOWN_OPTION = /unknown option/i;
const UNKNOWN_OPTION_TAIL = 'unknown option'.length - 1;

function isRecord(item: unknown): item is Record<string, unknown> {
  return typeof item === 'object' && item !== null && !Array.isArray(item);
}

// A list of sessions is an array; a non-empty array without one object in it is not an answer of this command.
function fromAnswer(parsed: unknown): SourceResult {
  if (!Array.isArray(parsed) || (parsed.length > 0 && !parsed.some(isRecord))) return { ok: false, reason: 'bad-output' };
  return { ok: true, sessions: toSessions(parsed) };
}

export function readClaudeSessions(): Promise<SourceResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    let closed = false;
    let exited = false;
    let exitCode: number | null = null;
    let oldVersion = false;
    let stderrTail = '';
    const child = spawn('claude', ['agents', '--json', '--all'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      // The rest of the environment is inherited; the switch keeps the child from sending non-essential traffic.
      env: { ...process.env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
    });

    // The first result stands: a second event (an error after a close, a late chunk) changes nothing.
    function finish(result: SourceResult): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.stdout.destroy();
      child.stderr.destroy();
      resolve(result);
    }

    // The verdict is the exit code and the stdout read so far (not the end of the pipes: a background process
    // of the child may hold them open). `last`: no more waiting, decide on what is read.
    function judge(last: boolean): void {
      if (settled || !exited) return;
      if (exitCode === null) return finish({ ok: false, reason: 'stopped' });
      if (exitCode !== 0) {
        if (!last && !closed) return; // the stderr may still be on its way
        return finish({ ok: false, reason: oldVersion ? 'version-too-old' : 'stopped' });
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        if (last || closed) finish({ ok: false, reason: 'bad-output' });
        return; // maybe the rest of the answer is still in the pipe
      }
      finish(fromAnswer(parsed));
    }

    const timer = setTimeout(() => {
      if (exited) return judge(true);
      child.kill('SIGKILL');
      finish({ ok: false, reason: 'timeout' });
    }, TIMEOUT_MS);

    child.on('error', (error: NodeJS.ErrnoException) => {
      finish({ ok: false, reason: error.code === 'ENOENT' || error.code === 'EACCES' ? 'not-found' : 'stopped' });
    });
    child.stdout.on('data', (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_OUTPUT_BYTES) {
        child.kill('SIGKILL');
        return finish({ ok: false, reason: 'stopped' });
      }
      chunks.push(chunk);
      judge(false);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      if (oldVersion) return;
      const text = stderrTail + chunk.toString('latin1');
      oldVersion = UNKNOWN_OPTION.test(text);
      stderrTail = text.slice(-UNKNOWN_OPTION_TAIL);
    });
    child.on('exit', (code) => {
      exited = true;
      exitCode = code;
      judge(false);
    });
    child.on('close', () => {
      closed = true;
      judge(true);
    });
  });
}
