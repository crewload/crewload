// Source of the sessions of Claude Code: one call of `claude agents --json --all`, nothing else is read.
import { spawn } from 'node:child_process';
import type { Session, SessionState, WaitReason } from '../model.js';

export type SourceReason = 'not-found' | 'timeout' | 'version-too-old' | 'bad-output';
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
    const isObject = typeof item === 'object' && item !== null && !Array.isArray(item);
    const fields = isObject ? (item as Record<string, unknown>) : {};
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

export function readClaudeSessions(): Promise<SourceResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    const child = spawn('claude', ['agents', '--json', '--all'], {
      stdio: ['ignore', 'pipe', 'ignore'],
      // The rest of the environment is inherited; the switch keeps the child from sending non-essential traffic.
      env: { ...process.env, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' },
    });
    child.on('error', () => resolve({ ok: false, reason: 'bad-output' }));
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('close', (code) => {
      if (code !== 0) return resolve({ ok: false, reason: 'bad-output' });
      let parsed: unknown;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return resolve({ ok: false, reason: 'bad-output' });
      }
      if (!Array.isArray(parsed)) return resolve({ ok: false, reason: 'bad-output' });
      resolve({ ok: true, sessions: toSessions(parsed) });
    });
  });
}
