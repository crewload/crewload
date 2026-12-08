// The tokens of one Claude Code session, read from its own transcripts: `<project>/<sessionId>.jsonl` and the files of its
// subagents `<project>/<sessionId>/subagents/*.jsonl`. Of a line only four counters, the time, the two ids of the answer and
// the names of its file edits (card N6a) are read; no text, no input of a tool, no model, no price. Claude Code writes one answer as several lines (one per block) and copies it into
// the transcript of a subagent, so an answer is counted once per session, keyed by (message.id, requestId).
import { createReadStream, type Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreation: number;
}

export interface Answer {
  tokens: Tokens;
  time: number | undefined; // the earliest readable time of its lines, milliseconds since the epoch
}

// What one reading of the transcripts of a session gives (card N6a): its answers and the time of its last file edit.
export interface Journal {
  answers: Answer[];
  lastEdit?: number;
}

// The tools of Claude Code that edit a file: the ones the rule `Edit(...)` covers (code.claude.com/docs/en/tools-reference, decision Q-1 p.7).
export const EDIT_TOOLS: ReadonlySet<string> = new Set(['Edit', 'Write', 'NotebookEdit']);

const FIELDS = [
  ['input', 'input_tokens'],
  ['output', 'output_tokens'],
  ['cacheRead', 'cache_read_input_tokens'],
  ['cacheCreation', 'cache_creation_input_tokens'],
] as const;
// A session id is a plain name: nothing of it can lead out of the folder of a project.
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;
// A time with its zone; a time without one would be read in the zone of the machine.
const ZONED_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const zero = (): Tokens => ({ input: 0, output: 0, cacheRead: 0, cacheCreation: 0 });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function list(dir: string): Promise<Dirent[]> {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return []; // no such folder, or not a folder
  }
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

// The transcripts of a session in every project folder of the root: its own file and the files of its subagents.
export async function sessionFiles(projectsRoot: string, sessionId: string): Promise<string[]> {
  if (!SESSION_ID.test(sessionId)) return [];
  const files: string[] = [];
  for (const project of await list(projectsRoot)) {
    if (!project.isDirectory()) continue;
    const own = join(projectsRoot, project.name, `${sessionId}.jsonl`);
    if (await isFile(own)) files.push(own);
    const subagents = join(projectsRoot, project.name, sessionId, 'subagents');
    for (const entry of await list(subagents)) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) files.push(join(subagents, entry.name));
    }
  }
  return files;
}

// The four counters of a line; undefined when one of them is present but not a whole number of at least 0.
function countersOf(usage: Record<string, unknown>): Tokens | undefined {
  const tokens = zero();
  for (const [name, key] of FIELDS) {
    const value = usage[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return undefined;
    tokens[name] = value;
  }
  return tokens;
}

function timeOf(value: unknown): number | undefined {
  if (typeof value !== 'string' || !ZONED_TIME.test(value)) return undefined;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

export const total = (t: Tokens): number => t.input + t.output + t.cacheRead + t.cacheCreation;

// The bigger sum of the four wins; on a tie the bigger counters in their order, so the order of reading does not matter.
function bigger(a: Tokens, b: Tokens): boolean {
  if (total(a) !== total(b)) return total(a) > total(b);
  for (const [name] of FIELDS) if (a[name] !== b[name]) return a[name] > b[name];
  return false;
}

// An edit is a top-level `tool_use` block of an assistant line whose name is exactly one of EDIT_TOOLS; its input is not read.
function hasEdit(line: Record<string, unknown>, message: Record<string, unknown>): boolean {
  return line.type === 'assistant' && Array.isArray(message.content) && message.content.some((b) => isObject(b) && b.type === 'tool_use' && typeof b.name === 'string' && EDIT_TOOLS.has(b.name));
}

// One pass over the files of a session; undefined when it has none (no journal is not zero tokens, N5A-08).
export async function readJournal(projectsRoot: string, sessionId: string): Promise<Journal | undefined> {
  const files = await sessionFiles(projectsRoot, sessionId);
  if (files.length === 0) return undefined;
  const keyed = new Map<string, Answer>();
  const unkeyed: Answer[] = [];
  // The time of an edit is the time of its answer (the rule of N5a); a line of an edit without counters falls back to its own time.
  const edits = new Map<string, number | undefined>();
  const unkeyedEdits: number[] = [];
  for (const file of files) {
    const stream = createReadStream(file, { encoding: 'utf8' });
    try {
      for await (const raw of createInterface({ input: stream, crlfDelay: Infinity })) {
        let line: unknown;
        try {
          line = JSON.parse(raw);
        } catch {
          continue; // a broken line, or the last line while Claude Code is still writing it
        }
        if (!isObject(line) || !isObject(line.message)) continue;
        const time = timeOf(line.timestamp);
        const id = line.message.id;
        const request = line.requestId;
        const key = typeof id === 'string' && typeof request === 'string' ? JSON.stringify([id, request]) : undefined;
        if (hasEdit(line, line.message)) {
          if (key === undefined) {
            if (time !== undefined) unkeyedEdits.push(time);
          } else {
            const before = edits.get(key);
            edits.set(key, time === undefined ? before : before === undefined ? time : Math.min(before, time));
          }
        }
        if (!isObject(line.message.usage)) continue;
        const tokens = countersOf(line.message.usage);
        if (tokens === undefined) continue;
        const answer: Answer = { tokens, time };
        if (key === undefined) {
          unkeyed.push(answer);
          continue;
        }
        const seen = keyed.get(key);
        if (seen === undefined) {
          keyed.set(key, answer);
          continue;
        }
        if (answer.time !== undefined && (seen.time === undefined || answer.time < seen.time)) seen.time = answer.time;
        if (bigger(answer.tokens, seen.tokens)) seen.tokens = answer.tokens;
      }
    } catch {
      // a file that cannot be read is skipped
    } finally {
      stream.destroy();
    }
  }
  let lastEdit: number | undefined;
  const later = (time: number | undefined) => {
    if (time !== undefined && (lastEdit === undefined || time > lastEdit)) lastEdit = time;
  };
  unkeyedEdits.forEach(later);
  for (const [key, own] of edits) later(keyed.get(key)?.time ?? own);
  const journal: Journal = { answers: [...keyed.values(), ...unkeyed] };
  if (lastEdit !== undefined) journal.lastEdit = lastEdit;
  return journal;
}

async function answersOf(projectsRoot: string, sessionId: string): Promise<Answer[]> {
  return (await readJournal(projectsRoot, sessionId))?.answers ?? [];
}

export function sum(answers: readonly Answer[]): Tokens {
  const tokens = zero();
  for (const answer of answers) for (const [name] of FIELDS) tokens[name] += answer.tokens[name];
  return tokens;
}

// The tokens of the session since its start.
export async function sessionTokens(projectsRoot: string, sessionId: string): Promise<Tokens> {
  return sum(await answersOf(projectsRoot, sessionId));
}

// The tokens of the answers whose earliest time t holds now - windowMs < t <= now. An answer without a readable time
// counts only since the start.
export async function sessionTokensInWindow(projectsRoot: string, sessionId: string, now: number, windowMs: number): Promise<Tokens> {
  if (!Number.isFinite(now) || !(windowMs > 0)) return zero();
  const answers = await answersOf(projectsRoot, sessionId);
  return sum(answers.filter((a) => a.time !== undefined && a.time > now - windowMs && a.time <= now));
}
