import { readFileSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { FIRST_PORT } from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { root, tempDir, URL_LINE } from '../test/helpers.js';
import { runOnce, startStand, type Stand } from './server.js';

// The second `npx crewload` of the same user (card N3b, design §5.2, criterion 3): the real CLI twice on one HOME. The second one asks the
// ports of the range who they are (whoami), finds the first one, prints its address and exits 0 without a server of its own; another HOME
// starts its own. The listening sockets are read from /proc/net/tcp (the method of e2e/server-bind.spec.ts; `lsof` only on a Mac by hand).
// Linux only: the container of scripts/e2e-linux.sh.

const WITNESS = join(root, 'test', 'fixtures', 'listen-witness.mjs');
const LISTEN = '0A';
const LOOPBACK = '0100007F'; // 127.0.0.1 as /proc/net/tcp writes it (little-endian)
const hexPort = (port: number) => port.toString(16).toUpperCase().padStart(4, '0');

// Copy of e2e/server-bind.spec.ts:16–34 (the IPv4 half): the listening sockets of a process are the sockets among its descriptors that
// /proc/net/tcp marks LISTEN. Kept as a copy so the spec of the bind is not touched by this card (design §4); merging them is a finding.
function listening(pid: number): string[] {
  const inodes = new Set<string>();
  for (const fd of readdirSync(`/proc/${pid}/fd`)) {
    try {
      const found = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${fd}`));
      if (found) inodes.add(found[1]!);
    } catch {
      // the descriptor closed between the listing and the reading
    }
  }
  return rows().filter((f) => inodes.has(f[9] ?? '')).map((f) => f[1]!);
}

// The LISTEN rows of /proc/net/tcp of the whole container.
function rows(): string[][] {
  return readFileSync('/proc/net/tcp', 'utf8')
    .split('\n')
    .slice(1)
    .map((row) => row.trim().split(/\s+/))
    .filter((f) => f[3] === LISTEN);
}

const lines = (file: string): string[] => {
  try {
    return readFileSync(file, 'utf8').split('\n').filter((l) => l !== '');
  } catch {
    return [];
  }
};

const status = (url: string): Promise<number> =>
  new Promise((resolve, reject) => {
    get(url, (answer) => {
      answer.resume();
      answer.on('end', () => resolve(answer.statusCode ?? 0));
    }).on('error', reject);
  });

let dirs: string[] = [];
let stands: Stand[] = [];
let held: Server | undefined;
test.afterEach(async () => {
  for (const stand of stands) await stand.stop();
  stands = [];
  await new Promise<void>((resolve) => (held ? held.close(() => resolve()) : resolve()));
  held = undefined;
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  dirs = [];
});

// A HOME the spec owns: two runs share it, the stand neither makes nor removes it.
function home(): string {
  const dir = tempDir();
  dirs.push(dir);
  return dir;
}

async function stand(options: Parameters<typeof startStand>[0]): Promise<Stand> {
  const started = await startStand(options);
  stands.push(started);
  return started;
}

test('SI-1 @path:second-instance: a second crewload of the same HOME prints the address of the first and exits 0, and only one server listens', async () => {
  test.setTimeout(60_000);
  // The first port is taken before the product starts, so the first crewload is not on it and the second one must ask beyond it. The holder
  // answers nothing (whoami meets silence: a foreign port) but reads what it is sent, so its close does not wait for the socket (decision Q-2).
  // A neighbour's stand may hold the port already: it is taken either way.
  held = createServer((socket) => socket.resume());
  const ours = await new Promise<boolean>((resolve, reject) => {
    held!.once('error', (error: Error) => ((error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? resolve(false) : reject(error)));
    held!.listen(FIRST_PORT, '127.0.0.1', () => resolve(true));
  });
  if (!ours) held = undefined;
  const shared = home();
  const first = await stand({ home: shared });
  expect(first.port, 'the first crewload is not on the held first port').not.toBe(FIRST_PORT);
  const only = [`${LOOPBACK}:${hexPort(first.port)}`];
  expect(listening(first.pid), 'the first crewload listens on its port only').toEqual(only);

  const log = join(home(), 'listen.log');
  // Hard limit of 3 s: before N3b the second crewload starts a server of its own and never ends; the run kills it.
  const second = runOnce({ home: shared, preload: [WITNESS], env: { CREWLOAD_TEST_LISTEN_LOG: log }, timeoutMs: 3000 });
  expect(second.status, `the second crewload ended by itself with 0 within 3 s\nstdout:\n${second.stdout}\nstderr:\n${second.stderr}`).toBe(0);
  expect(second.stdout, 'it prints the address of the first one').toBe(`${String(STRINGS.alreadyRunningAt)} http://127.0.0.1:${first.port}/\n`);
  expect(URL_LINE.test(second.stdout), 'its line is not an address line of a server').toBe(false);
  expect(second.stderr, 'it says nothing on stderr').toBe('');
  expect(lines(log), 'it never called listen').toEqual([]);
  expect(listening(first.pid), 'the first crewload still listens on its port only').toEqual(only);
  expect(rows().filter((f) => f[1] === only[0]), 'one LISTEN socket on that port in the whole container').toHaveLength(1);
  expect(await status(first.url), 'the first crewload still answers').toBe(200);
});

test('SI-2: a crewload of another HOME starts its own server on another port, with one listen on 127.0.0.1', async () => {
  test.setTimeout(60_000);
  const first = await stand({ home: home() });
  const log = join(home(), 'listen.log');
  const other = await stand({ home: home(), preload: [WITNESS], env: { CREWLOAD_TEST_LISTEN_LOG: log } });
  expect(other.port, 'another HOME is another crewload: its own port').not.toBe(first.port);
  expect(URL_LINE.exec(other.stdout())?.[1], 'it prints its own address').toBe(String(other.port));
  expect(lines(log), 'the witness saw exactly one listen, on the loopback').toEqual([`listen 127.0.0.1 ${other.port}`]);
  expect(await status(first.url), 'the first crewload still answers').toBe(200);
});
