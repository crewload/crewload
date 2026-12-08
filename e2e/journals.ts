import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { agent } from './server.js';

// The transcripts of Claude Code for the e2e specs of card N6a (design §2): the files the product reads under `~/.claude/projects`,
// written by the spec where `~` is the HOME of its stand. A line is what Claude Code writes for one block of an answer: the same `message.id` and
// `requestId` on every line of one answer, its counters in `message.usage`, its time with the zone. Every text, input, thought and folder
// carries SENTINEL: the product must never show it (the counters, the times and the names of the edit tools are all it reads).

export const SENTINEL = 'S3NT1NEL-transcript-text';

export type Block = { tool: string; input?: unknown } | { text: string } | { thinking: string };

export interface Usage {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheCreation?: number;
}

export interface Answer {
  at: number; // the time of the line, milliseconds since the epoch
  id: string; // `message.id`; the lines of one answer share it
  req?: string; // `requestId`; default: one per id
  usage?: Usage | null; // null: the line has no `message.usage`
  blocks?: Block[];
}

const content = (block: Block, id: string): Record<string, unknown> =>
  'tool' in block
    ? { type: 'tool_use', id: `toolu-${id}`, name: block.tool, input: block.input ?? { file_path: `/work/${SENTINEL}` } }
    : 'text' in block
      ? { type: 'text', text: block.text }
      : { type: 'thinking', thinking: block.thinking };

// One line of an answer of the model.
export function answer({ at, id, req = `req-${id}`, usage = {}, blocks = [{ text: SENTINEL }] }: Answer): string {
  const counters = usage === null ? {} : {
    usage: {
      input_tokens: usage.input ?? 0,
      output_tokens: usage.output ?? 0,
      cache_read_input_tokens: usage.cacheRead ?? 0,
      cache_creation_input_tokens: usage.cacheCreation ?? 0,
    },
  };
  return JSON.stringify({
    type: 'assistant',
    timestamp: new Date(at).toISOString(),
    requestId: req,
    cwd: `/work/${SENTINEL}`,
    message: { id, type: 'message', role: 'assistant', content: blocks.map((b) => content(b, id)), ...counters },
  });
}

// Appends the lines to the transcript of the session (`<project>/<id>.jsonl`), or to the file of one of its subagents
// (`<project>/<id>/subagents/<subagent>.jsonl`); the folders are made. Returns the file.
export function journal(home: string, project: string, sessionId: string, lines: readonly string[], { subagent }: { subagent?: string } = {}): string {
  const folder = join(home, '.claude', 'projects', project);
  const dir = subagent === undefined ? folder : join(folder, sessionId, 'subagents');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${subagent ?? sessionId}.jsonl`);
  appendFileSync(file, lines.map((line) => `${line}\n`).join(''));
  return file;
}

const MIN = 60_000;

// The stand of L1 (design §3.1): `web` works since T − 20:30, edited a file at T − 14:30 and kept answering at T − 12:00 and T − 2:00 with
// tools that are not edits; one answer at T − 16:00 came before the edit. `api` works too and has no transcript. Of the four answers the label
// counts the two after the edit: 1.9M in (input with the cache) and 21k out; since the start 2.3M in, 24k out, 2.2M read from the cache.
export function stuckWeb(home: string, t: number, project = '-work-web'): void {
  const noise: Block[] = [
    { tool: 'Bash' }, { tool: 'Read' }, { tool: 'Grep' }, { tool: 'TodoWrite' }, { tool: 'MultiEdit' }, { tool: 'edit' }, { tool: 'mcp__ide__Edit' },
    { text: `{"name":"Edit"} ${SENTINEL}` }, { tool: 'Bash', input: { name: 'Edit', command: SENTINEL } }, { thinking: SENTINEL },
  ];
  journal(home, project, 'e2e-1', [
    answer({ at: t - 16 * MIN, id: 'msg-a', usage: { input: 1_000, output: 2_000, cacheRead: 300_000, cacheCreation: 10_000 } }),
    answer({ at: t - 14.5 * MIN, id: 'msg-b', usage: { input: 500, output: 1_000, cacheRead: 100_000 }, blocks: [{ tool: 'Edit' }] }),
    ...noise.slice(0, 5).map((block) => answer({ at: t - 12 * MIN, id: 'msg-c', usage: { input: 2_000, output: 9_000, cacheRead: 600_000, cacheCreation: 20_000 }, blocks: [block] })),
    ...noise.slice(5).map((block) => answer({ at: t - 2 * MIN, id: 'msg-d', usage: { input: 3_000, output: 12_000, cacheRead: 1_200_000, cacheCreation: 75_000 }, blocks: [block] })),
  ]);
}

// The sessions of the stand of L1: `web` (id e2e-1) with its start, `api` (id e2e-2) with none in its transcript.
export function stuckSessions(t: number): Record<string, unknown>[] {
  return [{ ...agent('web', 'busy', 1), startedAt: t - 20.5 * MIN }, { ...agent('api', 'busy', 2), startedAt: t - 3 * MIN }];
}
