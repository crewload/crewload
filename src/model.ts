// The common model of an AI-assisted work session, whatever program it comes from.
// The model is not printed as it is: `toRecord` is the white list of what leaves the process.

export type SessionState = 'working' | 'waiting' | 'idle' | 'done' | 'failed' | 'unknown';
export type WaitReason = 'permission' | 'input' | 'sandbox' | 'worker' | 'dialog' | 'other';

export interface Session {
  provider: 'claude-code';
  // Unique inside one run only: synthesized keys (`unkeyed#3`, `x#2`) mean nothing between two runs.
  id: string;
  project?: string; // name of the last folder of the working directory, never the full path
  state: SessionState;
  reason?: WaitReason; // only for `waiting`
  startedAt?: number; // milliseconds since the epoch, finite and representable as a date
}

export interface SessionRecord {
  provider: string;
  id: string;
  project?: string;
  state: SessionState;
  reason?: WaitReason;
  startedAt?: string; // ISO 8601, UTC
}

// The projection for `--json`: a fixed list of keys, absent values are not printed.
export function toRecord(session: Session): SessionRecord {
  const out = { provider: session.provider, id: session.id } as SessionRecord;
  if (session.project !== undefined) out.project = session.project;
  out.state = session.state;
  if (session.reason !== undefined) out.reason = session.reason;
  if (session.startedAt !== undefined) out.startedAt = new Date(session.startedAt).toISOString();
  return out;
}
