// The label "spending, no edits" (card N6a): a working session that made no file edit for QUIET_MS and still used tokens in the
// last QUIET_MS. The facts come from one reading of its transcripts (cost/transcripts.ts); here only the rule, with the clock as an argument.
import type { SessionState } from './model.js';
import { readJournal, sum, total, type Journal, type Tokens } from './cost/transcripts.js';

export { EDIT_TOOLS, readJournal, type Journal, type Tokens } from './cost/transcripts.js';

export const QUIET_MS = 600_000;
const MINUTE = 60_000;

// The tokens of the answers whose time t holds from < t <= to.
function tokensBetween(journal: Journal, from: number, to: number): Tokens {
  return sum(journal.answers.filter((a) => a.time !== undefined && a.time > from && a.time <= to));
}

// The transcripts of the sessions of one poll, each session read once (U10): its journal, or undefined when it has none.
export async function journalsOf(projectsRoot: string, ids: readonly string[]): Promise<Map<string, Journal | undefined>> {
  const journals = new Map<string, Journal | undefined>();
  for (const id of ids) if (!journals.has(id)) journals.set(id, await readJournal(projectsRoot, id));
  return journals;
}

// The tokens of the session since its start.
export function tokensOf(journal: Journal): Tokens {
  return sum(journal.answers);
}

// The label of one session, or undefined. The anchor is the later of the start and the last edit; a time in the future counts as now.
// `quiet` is the whole minutes since the anchor; `spent` the tokens after the anchor (the answer of the edit itself is not after it).
export function labelOf(session: { state: SessionState; startedAt?: number }, journal: Journal | undefined, now: number): { quiet: number; spent: Tokens } | undefined {
  if (session.state !== 'working' || journal === undefined) return undefined;
  const times = [session.startedAt, journal.lastEdit].filter((t): t is number => t !== undefined);
  if (times.length === 0) return undefined;
  const anchor = Math.min(Math.max(...times), now);
  if (now - anchor < QUIET_MS) return undefined;
  if (total(tokensBetween(journal, now - QUIET_MS, now)) === 0) return undefined;
  return { quiet: Math.floor((now - anchor) / MINUTE), spent: tokensBetween(journal, anchor, now) };
}
