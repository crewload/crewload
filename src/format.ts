import type { Session } from './model.js';

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

// How long ago a session started; whole units, rounded down. `now` is an argument: the clock is read by the caller.
export function formatAge(startedAt: number, now: number): string {
  const diff = now - startedAt;
  if (diff < MINUTE) return 'just now'; // includes a start in the future
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h ago`;
  return `${Math.floor(diff / DAY)}d ago`;
}

// One line per session: provider, project, state, age, separated by two spaces; `-` where a value is missing.
export function humanLine(session: Session, now: number): string {
  const age = session.startedAt === undefined ? '-' : formatAge(session.startedAt, now);
  return [session.provider, session.project ?? '-', session.state, age].join('  ');
}
