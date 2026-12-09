import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { sendNotification } from './notify.js';
import { renderCard, renderPage, renderPanel, renderSource } from './panel.js';
import { renderSessionCards } from './session-card.js';
import { guardWrite, hostAllowed, newToken, NOTIFY_PATH, readJsonBody, type Refusal } from './server/guard.js';
import { readClaudeSessions } from './sources/claude.js';
import { journalsOf } from './stuck.js';
import { STRINGS } from './strings.js';
import { startWatching, type Snapshot, type Watch } from './watch.js';

export { MAX_BODY, NOTIFY_PATH, TOKEN_HEADER, TOKEN_META } from './server/guard.js';

// A write route (card N3b): the parsed JSON body in, the status and the JSON body of the answer out. Every one stands behind
// the guard of server/guard.ts; the table of the product holds one, the switch of the panel (card N3c).
export type WriteRoute = (body: unknown) => Promise<{ status: number; body?: unknown }>;

// The switch «Sound and notification» (card N3c): the body is exactly `{"on": boolean}`, any other value or key is 400 (Q-3, OWASP:
// additional properties are refused). It sets the flag, it does not toggle it, and answers the state it set.
function notifyRoute(watch: Watch): WriteRoute {
  return async (body) => {
    const on = (body as { on?: unknown } | null)?.on;
    if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).length !== 1 || typeof on !== 'boolean') return { status: 400 };
    watch.setNotify(on);
    return { status: 200, body: { on } };
  };
}

// The local page of this machine (card N3). The address table is fixed: a request is looked up in it by the text
// before `?`, so nothing of a request is parsed as a URL or becomes a path on the disk.

export const FIRST_PORT = 4760;
export const LAST_PORT = 4770;
const PROBE_MS = 300;

// Who listens on a port of the range (card N3b, D1-A): the same crewload is the one of the same home directory, so the test
// servers of another HOME and the crewload of another user are someone else. The answer names no path, pid or version.
export const WHOAMI_PATH = '/api/whoami';
export const WHOAMI_MS = 500;
const WHOAMI_MAX = 1024;

export function instanceId(home?: string): string {
  return createHash('sha256').update(resolve(home ?? homedir())).digest('hex').slice(0, 16);
}

export function whoamiBody(id: string): string {
  return JSON.stringify({ app: 'crewload', home: id });
}

// true only for 200, application/json, at most 1 KB, app "crewload" and the same home; anything else, a break or a silence is someone else.
export function askWhoami(port: number, id: string): Promise<boolean> {
  return new Promise((done) => {
    let settled = false;
    const finish = (ours: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(limit);
      request.destroy();
      done(ours);
    };
    const request = httpRequest({ host: '127.0.0.1', port, path: WHOAMI_PATH, agent: false }, (response) => {
      const type = String(response.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
      if (response.statusCode !== 200 || type !== 'application/json') return finish(false);
      const chunks: Buffer[] = [];
      let size = 0;
      response.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > WHOAMI_MAX) finish(false);
        else chunks.push(chunk);
      });
      response.on('end', () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { app?: unknown; home?: unknown } | null;
          finish(body?.app === 'crewload' && body.home === id);
        } catch {
          finish(false);
        }
      });
      response.on('error', () => finish(false));
    });
    const limit = setTimeout(() => finish(false), PROBE_MS + WHOAMI_MS);
    request.on('error', () => finish(false));
    request.end();
  });
}

// The two addresses of one page, drawn from the snapshot at the moment of the request (panel.ts).
const PAGES = new Set(['/', '/waiting']);

// The two faces and the licence the page asks for (the `url()` of fonts.css, `./<name>` from `/` and from `/waiting`): the whole table, address to
// file under `dist/`. Nothing of a request is joined to a path on the disk. The list is a literal on purpose: scripts/check-pack.mjs holds the same
// three files in its own, and test/page.test.ts (C8) fails when the two differ.
export const ASSETS: Readonly<Record<string, { readonly file: string; readonly type: string }>> = {
  '/jetbrains-mono-latin.woff2': { file: 'assets/fonts/jetbrains-mono-latin.woff2', type: 'font/woff2' },
  '/montserrat-latin.woff2': { file: 'assets/fonts/montserrat-latin.woff2', type: 'font/woff2' },
  '/OFL.txt': { file: 'assets/fonts/OFL.txt', type: 'text/plain; charset=utf-8' },
};

function answer(response: ServerResponse, status: number, headers: Record<string, string> = {}, body: string | Buffer = ''): void {
  response.writeHead(status, { ...headers, 'content-length': String(Buffer.byteLength(body)) });
  response.end(body);
}

// A file of the table, read at the request from the folder this file sits in (`dist/`).
function asset(response: ServerResponse, { file, type }: { readonly file: string; readonly type: string }): void {
  readFile(new URL(file, import.meta.url)).then(
    (bytes) => answer(response, 200, { 'content-type': type, 'x-content-type-options': 'nosniff' }, bytes),
    () => answer(response, 500),
  );
}

// A refusal of the gate or of the guard: one line of text that says why (FB-49).
function refused(response: ServerResponse, { status, body, headers = {} }: Refusal): void {
  answer(response, status, { ...headers, 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' }, body);
}

// A write: the method, the guard on the headers, the body, then the route.
async function write(request: IncomingMessage, response: ServerResponse, port: number, token: string, route: WriteRoute): Promise<void> {
  if (request.method !== 'POST') return answer(response, 405, { allow: 'POST' });
  const refusal = guardWrite(request, port, token);
  if (refusal) return refused(response, refusal);
  const body = await readJsonBody(request);
  if (!('ok' in body)) return refused(response, body);
  const result = await route(body.value);
  answer(response, result.status, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' }, JSON.stringify(result.body ?? {}));
}

// The stream of the snapshot (`/events`): the current snapshot at once, then a frame at every change the watch publishes.
// Only GET; the Host gate before it is the same as for the pages.
function events(response: ServerResponse, clients: Set<ServerResponse>, watch: Watch): void {
  response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  response.write(frame(watch.snapshot()));
  clients.add(response);
  response.on('close', () => clients.delete(response));
}

// The snapshot and, in `panel` and `banner`, the markup of the panel and of the place above the map for it: the page puts each in place of the old one.
// `card` is the markup of the card of the map and `cardKey` its key: the page redraws the map only when the key is not the one it shows (D9).
// `cards` is the markup of the drawers of the sessions, outside the card, so that tokens and minutes never change that key (card N6a, Q-1 p.10).
function frame(snapshot: Snapshot): string {
  const card = renderCard(snapshot);
  return `data: ${JSON.stringify({ ...snapshot, panel: renderPanel(snapshot), banner: renderSource(snapshot), card: card.html, cardKey: card.key, cards: renderSessionCards(snapshot) })}\n\n`;
}

function handler(port: number, clients: Set<ServerResponse>, watch: Watch, token: string, writes: Readonly<Record<string, WriteRoute>>, id: string) {
  return (request: IncomingMessage, response: ServerResponse): void => {
    // A page of another site reaches 127.0.0.1 through a name it controls (DNS rebinding): only our own two
    // names are served. No answer carries access-control-allow-origin, so another origin cannot read one.
    if (!hostAllowed(request.headers.host, port)) return refused(response, { status: 403, body: `${STRINGS.hostRefusal}\n` });
    const target = (request.url ?? '').split('?')[0]!;
    if (Object.hasOwn(writes, target)) return void write(request, response, port, token, writes[target]!).catch(() => answer(response, 500));
    if (target === '/events') {
      if (request.method !== 'GET') return answer(response, 405, { allow: 'GET' });
      return events(response, clients, watch);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return answer(response, 405, { allow: 'GET, HEAD' });
    if (Object.hasOwn(ASSETS, target)) return asset(response, ASSETS[target]!);
    if (target === WHOAMI_PATH) return answer(response, 200, { 'content-type': 'application/json', 'x-content-type-options': 'nosniff' }, whoamiBody(id));
    if (!PAGES.has(target)) return answer(response, 404);
    // No site may frame the page (D11, OWASP Clickjacking): in a frame it is our own origin with its token.
    answer(response, 200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "frame-ancestors 'none'", 'x-frame-options': 'DENY' }, renderPage(watch.snapshot(), port, token));
  };
}

// On macOS a bind of 127.0.0.1 succeeds while another program holds the port on 0.0.0.0 or `::`, and then takes
// its IPv4 traffic. So a port is asked first: whoever answers there, or does not refuse, holds it.
export function isTaken(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect(port, '127.0.0.1');
    const done = (taken: boolean) => {
      clearTimeout(limit);
      socket.destroy();
      resolve(taken);
    };
    const limit = setTimeout(() => done(true), PROBE_MS);
    socket.on('connect', () => done(true));
    socket.on('error', (error: NodeJS.ErrnoException) => done(error.code !== 'ECONNREFUSED'));
  });
}

// true: the server listens on 127.0.0.1:port; false: the port was taken between the probe and the bind.
function bind(server: Server, port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const bound = () => {
      server.off('error', failed);
      resolve(true);
    };
    const failed = (error: NodeJS.ErrnoException) => {
      server.off('listening', bound);
      if (error.code === 'EADDRINUSE') resolve(false);
      else reject(error);
    };
    server.once('listening', bound);
    server.once('error', failed);
    server.listen(port, '127.0.0.1');
  });
}

// Two passes (D6): first every port of the range is asked whether it is ours (a free one refuses at once), then the server
// listens on the first free one. The port it now listens on, `{ running }` when ours already serves, or undefined when all are held.
export async function listenFirstFree(
  server: Server,
  first = FIRST_PORT,
  last = LAST_PORT,
  isOurs: (port: number) => Promise<boolean> = async () => false,
): Promise<number | { running: number } | undefined> {
  for (let port = first; port <= last; port += 1) {
    if (await isOurs(port)) return { running: port };
  }
  for (let port = first; port <= last; port += 1) {
    if (!(await isTaken(port)) && (await bind(server, port))) return port;
  }
  return undefined;
}

// Starts the page of this machine and the polling of its source; the process stays alive with them until a signal stops it.
// `notify`: the switch of the panel at the start; false (`--no-notify`, CREWLOAD_NOTIFY=0) polls and shows, and tells nobody until the
// switch is turned on. The notifier is always attached; the flag lives only in the memory of this process (card N3c).
// `writes`: the write routes, each behind the guard, besides the switch; the token of the launch lives only in this process and its page.
// `{ running }`: the same user's crewload already serves there, and nothing was started.
export async function serve({ notify, writes = {} }: { notify: boolean; writes?: Readonly<Record<string, WriteRoute>> } = { notify: true }): Promise<{ serving: number } | { running: number } | undefined> {
  const server = createServer();
  const id = instanceId();
  const port = await listenFirstFree(server, FIRST_PORT, LAST_PORT, (p) => askWhoami(p, id));
  if (typeof port !== 'number') return port;
  const clients = new Set<ServerResponse>();
  // The transcripts of Claude Code (card N6a; CLAUDE_CONFIG_DIR is later, decision Q-1 p.8).
  const projects = join(homedir(), '.claude', 'projects');
  const watch = startWatching({
    read: readClaudeSessions,
    journals: (ids) => journalsOf(projects, ids),
    publish: (snapshot) => {
      const text = frame(snapshot);
      for (const client of clients) client.write(text);
    },
    notify: (row) => sendNotification({ platform: process.platform, project: row.project }),
    on: notify,
  });
  // Attached in the same turn as the bind resolved: no request can arrive in between.
  server.on('request', handler(port, clients, watch, newToken(), { [NOTIFY_PATH]: notifyRoute(watch), ...writes }, id));
  return { serving: port };
}
