#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { humanLine } from './format.js';
import { toRecord } from './model.js';
import { FIRST_PORT, LAST_PORT, serve } from './server.js';
import { readClaudeSessions } from './sources/claude.js';

const USAGE = `Usage: crewload [options]
       crewload sessions [--json]

Without a command, crewload serves its page on 127.0.0.1 and prints the address.

Commands:
  sessions   list the AI coding sessions on this machine (--json: one record per session)

Options:
  --version  print the version and exit
  --help     print this help and exit
`;

// The version is read from package.json at run time (the package root is one level above dist/).
function version(): string {
  const file = new URL('../package.json', import.meta.url);
  return (JSON.parse(readFileSync(file, 'utf8')) as { version: string }).version;
}

function unknownOption(arg: string): number {
  process.stderr.write(`crewload: unknown option '${arg}'\nRun 'crewload --help'\n`);
  return 2;
}

async function sessions(args: string[]): Promise<number> {
  const stray = args.find((a) => a !== '--json');
  if (stray !== undefined) return unknownOption(stray);
  const result = await readClaudeSessions();
  if (!result.ok) {
    process.stderr.write(`crewload: source-error-claude: ${result.reason}\n`);
    return 1;
  }
  if (args.includes('--json')) {
    process.stdout.write(`${JSON.stringify(result.sessions.map(toRecord))}\n`);
  } else if (result.sessions.length === 0) {
    process.stdout.write('No sessions found.\n');
  } else {
    const now = Date.now();
    process.stdout.write(`${result.sessions.map((s) => humanLine(s, now)).join('\n')}\n`);
  }
  return 0;
}

async function page(): Promise<number> {
  const port = await serve();
  if (port === undefined) {
    process.stderr.write(`crewload: ports ${FIRST_PORT}-${LAST_PORT} are all taken\n`);
    return 1;
  }
  process.stdout.write(`http://127.0.0.1:${port}/\n`);
  return 0;
}

async function main(args: string[]): Promise<number> {
  const [first, ...rest] = args;
  if (first === undefined) return page();
  if (first === '--help' || first === '-h') {
    process.stdout.write(USAGE);
    return 0;
  }
  if (first === '--version') {
    process.stdout.write(`${version()}\n`);
    return 0;
  }
  if (first === 'sessions') return sessions(rest);
  return unknownOption(first);
}

process.exitCode = await main(process.argv.slice(2));
