#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { BUILT } from './build-info.js';
import { humanLine } from './format.js';
import { toRecord } from './model.js';
import { sendNotification } from './notify.js';
import { FIRST_PORT, LAST_PORT, serve } from './server.js';
import { readClaudeSessions } from './sources/claude.js';
import { STRINGS } from './strings.js';

const USAGE = `Usage: crewload [options]
       crewload sessions [--json]

Without a command, crewload serves its page on 127.0.0.1, prints the address, and tells you by a system
notification when an agent waits for you.

Commands:
  sessions   list the Claude Code sessions on this machine (--json: one record per session)

Options:
  --no-notify          serve the page without system notifications (the same: CREWLOAD_NOTIFY=0)
  --test-notification  send one system notification now, print "sent" or "failed: <reason>" and exit
  --version            print the version and exit
  --help               print this help and exit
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

// One notification, now: the answer to "does it work on my machine". CREWLOAD_NOTIFY does not switch it off.
async function testNotification(): Promise<number> {
  const reason = await sendNotification({ platform: process.platform, project: undefined });
  process.stdout.write(reason === undefined ? 'sent\n' : `failed: ${reason}\n`);
  return reason === undefined ? 0 : 1;
}

// Only the string `0` starts the switch of the notifications off (the switch of the panel turns it on again, card N3c).
async function page(notify: boolean): Promise<number> {
  const result = await serve({ notify: notify && process.env.CREWLOAD_NOTIFY !== '0' });
  if (result === undefined) {
    process.stderr.write(`crewload: ports ${FIRST_PORT}-${LAST_PORT} are all taken\n`);
    return 1;
  }
  if ('running' in result) {
    process.stdout.write(`${STRINGS.alreadyRunningAt} http://127.0.0.1:${result.running}/\n`);
    return 0;
  }
  process.stdout.write(`http://127.0.0.1:${result.serving}/\n`);
  return 0;
}

async function main(args: string[]): Promise<number> {
  const [first, ...rest] = args;
  if (first === undefined) return page(true);
  if (first === '--no-notify' || first === '--test-notification') {
    if (rest[0] !== undefined) return unknownOption(rest[0]);
    return first === '--no-notify' ? page(false) : testNotification();
  }
  if (first === '--help' || first === '-h') {
    process.stdout.write(USAGE);
    return 0;
  }
  if (first === '--version') {
    process.stdout.write(`${version()} (built ${BUILT})\n`);
    return 0;
  }
  if (first === 'sessions') return sessions(rest);
  return unknownOption(first);
}

process.exitCode = await main(process.argv.slice(2));
