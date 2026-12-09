import { createHash } from 'node:crypto';
import type { Session, SessionState, WaitReason } from './model.js';
import { isSyntheticId, type SourceReason, type SourceResult } from './sources/claude.js';
import { labelOf, tokensOf, type Journal, type Tokens } from './stuck.js';

// The memory of the polls of the page (card N3, slice b). `step` is a pure function: (memory, the answer of the source, the clock)
// gives the new memory, the snapshot for the pages, who is to be notified and whether the snapshot is worth a push.

export const POLL_MS = 10_000;
const MINUTE = 60_000;

// One session as the page gets it. `id` is a hash of the key: the id the source gave never leaves the memory.
export interface Row {
  id: string;
  project?: string;
  state: SessionState;
  reason?: WaitReason;
  startedAt?: number;
  since?: number; // only for a waiting row: when the server saw it wait (at the first poll: when the session started)
  // Card N6a (D6): numbers and a flag from the transcripts, never the time of an edit, a name of a tool or a text.
  age?: number; // whole minutes since the start; not for done and failed, whose card shows no minutes
  tokens?: Tokens; // since the start; no field when the session has no transcript
  stuck?: true; // the label "spending, no edits"
  quiet?: number; // with `stuck`: whole minutes without an edit
  spent?: Tokens; // with `stuck`: the tokens in those minutes
}

export interface Snapshot {
  sessions: Row[]; // every session of the last good answer, in the order of their ids
  waiting: Row[]; // those that wait, the one that waits longest first
  source?: SourceReason; // the source failed at the last poll: the rows above are the last good answer
  notifyError?: string; // the last attempt to notify failed
  notifyOff?: true; // the switch "Sound and notification" of the panel is off: nobody is notified until it is on again
  loading?: true; // no poll has ended yet: the empty rows are not an answer, the page says it is reading
}

export interface Memory {
  seen: boolean; // an answer was read at least once; the first one is the baseline, it notifies nobody
  waitingSince: ReadonlyMap<string, number>; // key of a session -> when it began to wait
  rows: readonly Row[];
  source?: SourceReason;
  notifyError?: string;
  notifyOff?: true; // only in the memory of this process: never written to a file
  published?: string; // hash of the snapshot the pages got last
}

export interface Step {
  memory: Memory;
  snapshot: Snapshot;
  notify: Row[];
  publish: boolean;
}

export function startMemory(): Memory {
  return { seen: false, waitingSince: new Map(), rows: [] };
}

const digest = (text: string): string => createHash('sha256').update(text).digest('hex');

// A key that holds between two polls. The ids the program made up (`unkeyed#3`, `x#2`) depend on the order of the answer,
// so they are replaced by the folder and the start; two sessions equal in both get a counter.
function keysOf(sessions: readonly Session[]): string[] {
  const seen = new Map<string, number>();
  return sessions.map((s) => {
    const base = isSyntheticId(s.id) ? `~${s.project ?? '-'}|${s.startedAt ?? '-'}` : s.id;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

function snapshotOf(memory: Memory): Snapshot {
  const sessions = [...memory.rows].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const waiting = sessions.filter((r) => r.state === 'waiting').sort((a, b) => a.since! - b.since! || (a.id < b.id ? -1 : 1));
  const snapshot: Snapshot = { sessions, waiting };
  if (memory.source !== undefined) snapshot.source = memory.source;
  if (memory.notifyError !== undefined) snapshot.notifyError = memory.notifyError;
  if (memory.notifyOff) snapshot.notifyOff = true;
  if (!memory.seen && memory.source === undefined) snapshot.loading = true;
  return snapshot;
}

function gate(memory: Memory): { memory: Memory; snapshot: Snapshot; publish: boolean } {
  const snapshot = snapshotOf(memory);
  const hash = digest(JSON.stringify(snapshot));
  if (hash === memory.published) return { memory, snapshot, publish: false };
  return { memory: { ...memory, published: hash }, snapshot, publish: true };
}

// `journals`: the transcripts of the sessions of this answer by their id in the source (card N6a), read before the step.
export function step(memory: Memory, result: SourceResult, now: number, notifyOn: boolean, journals: ReadonlyMap<string, Journal | undefined> = new Map()): Step {
  if (!result.ok) {
    // A failed poll changes nothing of what is remembered about who waits (B4).
    return { ...gate({ ...memory, source: result.reason }), notify: [] };
  }
  const keys = keysOf(result.sessions);
  const waitingSince = new Map<string, number>();
  const notify: Row[] = [];
  const rows = result.sessions.map((s, i): Row => {
    const key = keys[i]!;
    const row: Row = { id: digest(key).slice(0, 16), state: s.state };
    if (s.project !== undefined) row.project = s.project;
    if (s.reason !== undefined) row.reason = s.reason;
    if (s.startedAt !== undefined) row.startedAt = s.startedAt;
    if (s.state === 'waiting') {
      const before = memory.waitingSince.get(key);
      row.since = before ?? (memory.seen ? now : Math.min(s.startedAt ?? now, now));
      waitingSince.set(key, row.since);
      if (before === undefined && memory.seen && notifyOn) notify.push(row);
    }
    if (s.startedAt !== undefined && s.state !== 'done' && s.state !== 'failed') row.age = Math.max(0, Math.floor((now - s.startedAt) / MINUTE));
    const journal = journals.get(s.id);
    if (journal !== undefined) row.tokens = tokensOf(journal);
    const label = labelOf(s, journal, now);
    if (label !== undefined) {
      row.stuck = true;
      row.quiet = label.quiet;
      row.spent = label.spent;
    }
    return row;
  });
  const next: Memory = { seen: true, waitingSince, rows, published: memory.published };
  if (memory.notifyError !== undefined) next.notifyError = memory.notifyError;
  if (memory.notifyOff) next.notifyOff = true;
  return { ...gate(next), notify };
}

// The outcome of the notifications of one poll: an error text, or undefined when they were sent (B7: a sent one clears the error).
// A failure also turns the switch off (N3c): the page shows off, as the mock `notify-error`; turned on again, the next one is tried.
export function afterNotify(memory: Memory, error: string | undefined): Omit<Step, 'notify'> {
  const next: Memory = { ...memory };
  if (error === undefined) delete next.notifyError;
  else {
    next.notifyError = error;
    next.notifyOff = true;
  }
  return gate(next);
}

export interface WatchOptions {
  read: () => Promise<SourceResult>;
  publish: (snapshot: Snapshot) => void;
  // Without it nobody is notified. Resolves to undefined when the notification was sent, to the reason when it was not.
  notify?: (row: Row) => Promise<string | undefined>;
  // The transcripts of the sessions of an answer, read once per poll (card N6a); without it no row has tokens or the label.
  journals?: (ids: string[]) => Promise<ReadonlyMap<string, Journal | undefined>>;
  on?: boolean; // the switch at the start (default on): `--no-notify` and CREWLOAD_NOTIFY=0 start it off
  now?: () => number;
  intervalMs?: number;
}

export interface Watch {
  snapshot(): Snapshot;
  setNotify(on: boolean): void; // the switch of the panel: published at once when it changes
  stop(): void;
}

// The first poll is at once, the next ones every `intervalMs`.
export function startWatching(options: WatchOptions): Watch {
  const { read, publish, notify } = options;
  const clock = options.now ?? Date.now;
  let memory: Memory = options.on === false ? { ...startMemory(), notifyOff: true } : startMemory();
  let stopped = false;

  // A poll that is still reading is not overtaken (C-1): a later poll would be applied before it, and the older answer, applied last, would put back
  // what the newer one had changed (a session that waits would be "working" again, and the next poll would notify it a second time). The ticks
  // that come meanwhile are skipped; the notification of an answer is outside this: a slow notifier does not hold the polls.
  let reading = false;

  async function look(): Promise<Step | undefined> {
    let answer: SourceResult;
    try {
      answer = await read();
    } catch {
      answer = { ok: false, reason: 'stopped' };
    }
    const journals = answer.ok && options.journals ? await options.journals(answer.sessions.map((s) => s.id)) : undefined;
    if (stopped) return undefined;
    const moved = step(memory, answer, clock(), notify !== undefined && memory.notifyOff !== true, journals);
    memory = moved.memory;
    if (moved.publish) publish(moved.snapshot);
    return moved;
  }

  async function poll(): Promise<void> {
    if (reading) return;
    reading = true;
    let moved: Step | undefined;
    try {
      moved = await look();
    } finally {
      reading = false;
    }
    if (moved === undefined || notify === undefined || moved.notify.length === 0) return;
    const outcomes = await Promise.all(moved.notify.map((row) => notify(row).catch(() => 'the notification could not be sent')));
    if (stopped) return;
    const done = afterNotify(memory, outcomes.find((text) => text !== undefined));
    memory = done.memory;
    if (done.publish) publish(done.snapshot);
  }

  void poll();
  const timer = setInterval(() => void poll(), options.intervalMs ?? POLL_MS);
  timer.unref();
  return {
    snapshot: () => snapshotOf(memory),
    setNotify: (on) => {
      const next: Memory = { ...memory };
      if (on) delete next.notifyOff;
      else next.notifyOff = true;
      const done = gate(next);
      memory = done.memory;
      if (done.publish) publish(done.snapshot);
    },
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}
