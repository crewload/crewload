import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer as createHttp, type Server as HttpServer } from 'node:http';
import { connect, createServer as createNet, type Server as NetServer, type Socket } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as server from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { ROUTE } from './fixtures/serve-write.mjs';
import { agentsFixture, binPath, describeRun, root, runCli, startServer, tempDir, URL_LINE, type Server } from './helpers.js';

// The write guard of the local server (card N3b, design §5.3, slice 1: blocks A and E). The real `serve` of `dist/` runs in a
// fixture process with one stand-in write route (D10); every request is raw HTTP, so each row changes exactly one field
// of the base request and nothing else (§5, «один дефект»). Texts come from STRINGS; statuses and frame headers are literals.

const FIXTURE = join(root, 'test', 'fixtures', 'serve-write.mjs');
const words = STRINGS as unknown as Record<string, string | undefined>;
const line = (key: string): string => `${String(words[key])}\n`;

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function parse(text: string): Answer {
  const at = text.indexOf('\r\n\r\n');
  const [first = '', ...rows] = text.slice(0, at).split('\r\n');
  const headers: Record<string, string> = {};
  for (const row of rows) {
    const name = row.slice(0, row.indexOf(':')).toLowerCase();
    const value = row.slice(row.indexOf(':') + 1).trim();
    headers[name] = headers[name] === undefined ? value : `${headers[name]}, ${value}`;
  }
  return { status: Number(first.split(' ')[1]), headers, body: text.slice(at + 4) };
}

// One request with the connection closed by the server after the answer. `headers` may repeat a name (an array).
function send(port: number, method: string, target: string, headers: Record<string, string | string[] | undefined>, body = ''): Promise<Answer> {
  const rows = Object.entries({ 'Content-Length': String(Buffer.byteLength(body)), ...headers }).flatMap(([name, value]) =>
    value === undefined ? [] : (Array.isArray(value) ? value : [value]).map((v) => `${name}: ${v}\r\n`));
  const request = `${method} ${target} HTTP/1.1\r\n${rows.join('')}Connection: close\r\n\r\n${body}`;
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(request));
    let text = '';
    const limit = setTimeout(() => {
      socket.destroy();
      reject(new Error(`no answer to ${method} ${target}`));
    }, 5000);
    socket.on('data', (chunk) => (text += String(chunk)));
    socket.on('error', reject);
    socket.on('close', () => {
      clearTimeout(limit);
      resolve(parse(text));
    });
  });
}

// The client of the rows of 413 (U-G6): keep-alive (no Connection header of ours, so a `connection: close` in the answer is the
// server's own), the body written by `feed` until the answer is in. The assertions stand on the bytes received: a reset or a
// broken pipe after a whole answer does not fail the row; one before it does.
interface Streamed extends Answer {
  ms: number; // from the first byte sent to the whole answer
  closedAfterMs: number | undefined; // from the whole answer to the close of the socket by the server, within 1.5 s
}
function stream(port: number, head: string, feed: (socket: Socket, done: () => boolean) => void): Promise<Streamed> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    let bytes = Buffer.alloc(0);
    let whole: (Answer & { at: number }) | undefined;
    let settled = false;
    const finish = (closedAfterMs: number | undefined) => {
      if (settled || whole === undefined) return;
      settled = true;
      clearTimeout(limit);
      socket.destroy();
      resolve({ ...whole, ms: whole.at - start, closedAfterMs });
    };
    const limit = setTimeout(() => {
      if (whole !== undefined) return finish(undefined);
      settled = true;
      socket.destroy();
      reject(new Error(`no whole answer in 5 s to ${JSON.stringify(head.split('\r\n')[0])}`));
    }, 5000);
    const socket = connect(port, '127.0.0.1', () => {
      socket.write(head);
      feed(socket, () => whole !== undefined || settled);
    });
    socket.on('data', (chunk: Buffer) => {
      bytes = Buffer.concat([bytes, chunk]);
      const text = bytes.toString('latin1');
      if (whole !== undefined || !text.includes('\r\n\r\n')) return;
      const answer = parse(text);
      const length = Number(answer.headers['content-length'] ?? Number.NaN);
      if (Buffer.byteLength(answer.body, 'latin1') < length) return;
      whole = { ...answer, at: Date.now() };
      clearTimeout(limit);
      setTimeout(() => finish(undefined), 1500);
    });
    socket.on('error', (error) => {
      if (whole === undefined && !settled) {
        settled = true;
        clearTimeout(limit);
        reject(error);
      }
    });
    socket.on('close', () => {
      if (whole !== undefined) finish(Date.now() - whole.at);
    });
  });
}

const tokenOf = (html: string): string | undefined => /<meta name="crewload-token" content="([^"]*)">/.exec(html)?.[1];
const sha = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

let a: Server | undefined;
let target: string;
let token: string | undefined;
let p: number;
const base = (): Record<string, string | undefined> => ({
  Host: `127.0.0.1:${p}`,
  Origin: `http://127.0.0.1:${p}`,
  'X-Crewload-Token': token,
  'Content-Type': 'application/json',
});
// One row: the base request with `change` over it; the target is untouched unless the row expects 200.
async function row(change: Record<string, string | string[] | undefined>, body = '{"n":1}', method = 'POST'): Promise<Answer & { touched: boolean }> {
  const before = sha(target);
  const answer = await send(p, method, ROUTE, { ...base(), ...change }, body);
  return { ...answer, touched: sha(target) !== before };
}
const refused = (answer: Answer & { touched: boolean }, status: number, key: string, what: string) => {
  expect([answer.status, answer.body, answer.touched], what).toEqual([status, line(key), false]);
};
const pageAnswers = async () => expect((await send(p, 'GET', '/', { Host: `127.0.0.1:${p}` })).status).toBe(200);

describe('the write guard (card N3b, block A)', () => {
  beforeAll(async () => {
    target = join(tempDir(), 'target.json');
    writeFileSync(target, '{"n":0}');
    a = await startServer(FIXTURE, { args: ['--target', target] });
    p = a.port;
    token = tokenOf((await send(p, 'GET', '/', { Host: `127.0.0.1:${p}` })).body);
  });
  afterAll(async () => {
    await a?.stop();
  });

  it('U-T1 the page carries one launch token in a <meta> of its <head>; another process has another one', async () => {
    for (const path of ['/', '/waiting']) {
      const html = (await send(p, 'GET', path, { Host: `127.0.0.1:${p}` })).body;
      const head = html.slice(0, html.indexOf('</head>'));
      const metas = head.match(/<meta name="crewload-token" content="([^"]*)">/g) ?? [];
      expect(metas, path).toHaveLength(1);
      const own = tokenOf(head)!;
      expect(own, path).toMatch(/^[0-9a-f]{64}$/);
      expect(html.split(own).length - 1, path).toBe(1);
      expect(own, path).toBe(token);
      expect(Buffer.from(own, 'hex').length).toBeGreaterThanOrEqual(32);
    }
    expect(server.TOKEN_META).toBe('crewload-token');
    expect(server.TOKEN_HEADER).toBe('x-crewload-token');
    const otherTarget = join(tempDir(), 'target.json');
    writeFileSync(otherTarget, '{"n":0}');
    const b = await startServer(FIXTURE, { args: ['--target', otherTarget] });
    try {
      const other = tokenOf((await send(b.port, 'GET', '/', { Host: `127.0.0.1:${b.port}` })).body);
      expect(other).toMatch(/^[0-9a-f]{64}$/);
      expect(other).not.toBe(token);
      const before = sha(otherTarget);
      const crossed = await send(b.port, 'POST', ROUTE, { Host: `127.0.0.1:${b.port}`, Origin: `http://127.0.0.1:${b.port}`, 'X-Crewload-Token': token, 'Content-Type': 'application/json' }, '{"n":1}');
      expect([crossed.status, crossed.body, sha(otherTarget) === before]).toEqual([403, line('writeRefusal'), true]);
    } finally {
      await b.stop();
    }
  });

  it('U-T1f the HTML answers forbid framing: frame-ancestors none and X-Frame-Options DENY (criterion 7)', async () => {
    for (const [method, path] of [['GET', '/'], ['GET', '/waiting'], ['HEAD', '/']] as const) {
      const { headers } = await send(p, method, path, { Host: `127.0.0.1:${p}` });
      const csp = headers['content-security-policy'];
      expect(csp, `${method} ${path}`).toBeDefined();
      const ancestors = csp!.split(';').map((d) => d.trim()).filter((d) => d.split(/\s+/)[0]!.toLowerCase() === 'frame-ancestors');
      expect(ancestors, `${method} ${path}`).toEqual(["frame-ancestors 'none'"]);
      expect(headers['x-frame-options'], `${method} ${path}`).toBe('DENY');
      expect(headers['x-content-type-options'], `${method} ${path}`).toBe('nosniff');
    }
  });

  // S-2 (code review, round 1): the page holds the token of the launch in its <meta>, so no cache keeps it: the browser asks again at every visit.
  it('U-T1g the HTML answers, which carry the token in the <meta>, are not kept by a cache: cache-control no-store (S-2)', async () => {
    for (const [method, path] of [['GET', '/'], ['GET', '/waiting'], ['HEAD', '/']] as const) {
      const { headers } = await send(p, method, path, { Host: `127.0.0.1:${p}` });
      expect(headers['cache-control'], `${method} ${path}`).toBe('no-store');
    }
  });

  it('U-G1 a write route answers only POST: any other method is 405 with allow POST', async () => {
    for (const method of ['PUT', 'PATCH', 'DELETE', 'GET', 'HEAD', 'OPTIONS']) {
      const answer = await row({}, method === 'GET' || method === 'HEAD' ? '' : '{"n":1}', method);
      expect([answer.status, answer.headers.allow, answer.touched], method).toEqual([405, 'POST', false]);
      expect(answer.headers['access-control-allow-origin'], method).toBeUndefined();
    }
  });

  it('U-G2 a write with a Host of another name is refused with the text about port forwarding, not the write refusal', async () => {
    refused(await row({ Host: `dev.example:${p}` }), 403, 'hostRefusal', 'Host dev.example');
  });

  it('U-G3 a write whose Origin is not exactly this server is refused', async () => {
    const origins: Array<[string, string | string[] | undefined]> = [
      ['none', undefined], ['null', 'null'], ['evil', 'https://evil.example'], ['slash', `http://127.0.0.1:${p}/`],
      ['next port', `http://127.0.0.1:${p + 1}`], ['https', `https://127.0.0.1:${p}`], ['suffix', `http://127.0.0.1:${p}.evil.example`],
      ['digit', `http://127.0.0.1:${p}0`], ['ipv6', `http://[::1]:${p}`], ['two', [`http://127.0.0.1:${p}`, 'https://evil.example']],
    ];
    for (const [what, origin] of origins) refused(await row({ Origin: origin }), 403, 'writeRefusal', `Origin ${what}`);
  });

  it('U-G3+ either of the two names of this server is a right Origin for either Host', async () => {
    for (const [host, origin] of [[`127.0.0.1:${p}`, `http://localhost:${p}`], [`localhost:${p}`, `http://127.0.0.1:${p}`]]) {
      const answer = await row({ Host: host, Origin: origin });
      expect(answer.status, `${host} ${origin}`).toBe(200);
    }
  });

  it('U-G4 a write without the launch token of this process is refused', async () => {
    const t = token ?? '';
    const other = 'a'.repeat(64);
    const variants: Array<[string, string | undefined]> = [
      ['none', undefined], ['empty', ''], ['other', other], ['last changed', t.slice(0, -1) + (t.endsWith('0') ? '1' : '0')],
      ['longer', `${t}a`], ['shorter', t.slice(0, -1)], ['upper', t.toUpperCase()],
    ];
    for (const [what, value] of variants) refused(await row({ 'X-Crewload-Token': value }), 403, 'writeRefusal', `token ${what}`);
  });

  it('U-G5 a write whose type is not JSON is 415', async () => {
    const types = [undefined, 'text/plain', 'text/plain; x=application/json', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/jsonp', 'application/json-patch+json'];
    for (const type of types) refused(await row({ 'Content-Type': type }), 415, 'jsonOnly', `type ${String(type)}`);
  });

  it('U-G5+ the type is read by its essence: parameters and case do not matter (D5)', async () => {
    for (const type of ['application/json; charset=utf-8', 'Application/JSON']) expect((await row({ 'Content-Type': type })).status, type).toBe(200);
  });

  it('U-G6 a body over 4096 bytes is 413 with connection close, decided by the header or at byte 4097; the size is checked after Origin and token (D3, D4)', async () => {
    expect(server.MAX_BODY).toBe(4096);
    const fit = `{"s":"${'a'.repeat(4096 - 8)}"}`;
    expect(Buffer.byteLength(fit)).toBe(4096);
    const ok = await row({}, fit);
    expect([ok.status, JSON.parse(readFileSync(target, 'utf8'))]).toEqual([200, JSON.parse(fit)]);
    const headOf = (extra: Record<string, string | undefined>) =>
      `POST ${ROUTE} HTTP/1.1\r\n${Object.entries({ ...base(), ...extra }).flatMap(([n, v]) => (v === undefined ? [] : [`${n}: ${v}\r\n`])).join('')}\r\n`;
    const chunk = (data: string) => `${Buffer.byteLength(data).toString(16)}\r\n${data}\r\n`;
    const endless = (socket: Socket, done: () => boolean) => {
      const timer = setInterval(() => {
        if (done() || socket.destroyed) return clearInterval(timer);
        socket.write(chunk('a'.repeat(1024)));
      }, 50);
    };
    const tooLarge = (answer: Streamed, what: string, withinMs: number) => {
      expect([answer.status, answer.body], what).toEqual([413, line('tooLarge')]);
      expect(answer.headers.connection, what).toBe('close');
      expect(answer.ms, what).toBeLessThan(withinMs);
      expect(answer.closedAfterMs, `${what}: the server closes the socket`).toBeDefined();
      expect(answer.closedAfterMs!, what).toBeLessThan(1000);
    };
    const over = `{"s":"${'a'.repeat(4097 - 8)}"}`;
    const before = sha(target);
    tooLarge(await stream(p, headOf({ 'Content-Length': '4097' }), (s) => s.write(over)), '4097 bytes', 2000);
    await pageAnswers();
    tooLarge(await stream(p, headOf({ 'Content-Length': '5000' }), () => undefined), 'Content-Length 5000, no body', 1000);
    await pageAnswers();
    tooLarge(await stream(p, headOf({ 'Transfer-Encoding': 'chunked' }), (s) => s.write(chunk('a'.repeat(5000)) + '0\r\n\r\n')), 'chunked 5000', 2000);
    await pageAnswers();
    tooLarge(await stream(p, headOf({ 'Transfer-Encoding': 'chunked' }), endless), 'chunked endless', 2000);
    await pageAnswers();
    expect(sha(target)).toBe(before);
    // D4: the size is not looked at before Origin and token, so a 413 is seen only by our own page.
    const foreign = await stream(p, headOf({ Origin: 'https://evil.example', 'Transfer-Encoding': 'chunked' }), endless);
    expect([foreign.status, foreign.body], 'evil Origin, endless body').toEqual([403, line('writeRefusal')]);
    expect(foreign.ms).toBeLessThan(1000);
    await pageAnswers();
    const stranger = await stream(p, headOf({ 'X-Crewload-Token': 'a'.repeat(64), 'Content-Length': '5000' }), () => undefined);
    expect([stranger.status, stranger.body], 'other token, Content-Length 5000').toEqual([403, line('writeRefusal')]);
    await pageAnswers();
    expect(sha(target)).toBe(before);
  });

  it('U-G7 a body that is not JSON is 400', async () => {
    for (const body of ['{', '']) refused(await row({}, body), 400, 'notJson', JSON.stringify(body));
  });

  it('U-G8 the base request writes the body', async () => {
    const answer = await row({}, '{"n":8}');
    expect([answer.status, answer.touched]).toEqual([200, true]);
    expect(JSON.parse(readFileSync(target, 'utf8'))).toEqual({ n: 8 });
  });

  it('the refusals are one line each that names Crewload (an empty constant would pass the comparison with the import)', () => {
    for (const key of ['writeRefusal', 'jsonOnly', 'notJson', 'tooLarge']) {
      const text = String(words[key]);
      expect(text.includes('\n'), key).toBe(false);
      expect(text.length, key).toBeGreaterThan(20);
      expect(text, key).toContain('Crewload');
    }
  });
});

describe('the stand-in route is not in the package (card N3b, block E)', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
  const holding = (paths: string[]) => paths.filter((f) => {
    const text = readFileSync(f, 'latin1');
    return text.includes(ROUTE) || text.includes('test-write');
  });

  it('U-D no file under dist/ names the stand-in route; the same scanner finds it in the fixture (control)', () => {
    expect(holding(files(join(root, 'dist')))).toEqual([]);
    expect(holding([FIXTURE])).toEqual([FIXTURE]);
  });
});

// Block B (design §5.3): whoami and the two passes over the range, without a process. Ephemeral ports only, never 4760+.
// The first assertion of each test is that the functions exist: on the HEAD before N3b that is the red (undefined).
type Role = 'ours' | 'free' | 'silent' | 'destroy' | 'end' | { status: number; type: string; body: string };
const api = server as unknown as Record<string, unknown> & {
  askWhoami(port: number, id: string): Promise<boolean>;
  instanceId(home?: string): string;
  whoamiBody(id: string): string;
  listenFirstFree(own: HttpServer, first: number, last: number, isOurs: (port: number) => Promise<boolean>): Promise<number | { running: number } | undefined>;
};
const exists = () => {
  for (const name of ['askWhoami', 'instanceId', 'whoamiBody']) expect(typeof api[name], name).toBe('function');
};
const opened: (HttpServer | NetServer)[] = [];
const held: Socket[] = [];
const listenOn = (srv: HttpServer | NetServer, port: number) =>
  new Promise<void>((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, '127.0.0.1', () => resolve());
  });
// `n` consecutive ports that were free a moment ago.
async function range(n: number): Promise<number> {
  for (;;) {
    const probe = createNet();
    await listenOn(probe, 0);
    const p = (probe.address() as { port: number }).port;
    const rest = Array.from({ length: n - 1 }, () => createNet());
    const ok = await Promise.all(rest.map((r, i) => listenOn(r, p + 1 + i).then(() => true, () => false)));
    await Promise.all([probe, ...rest].map((r) => new Promise((resolve) => (r.listening ? r.close(resolve) : resolve(undefined)))));
    if (ok.every(Boolean) && p + n < 65536) return p;
  }
}
async function hold(port: number, role: Role, id: string): Promise<void> {
  if (role === 'free') return;
  if (role === 'silent' || role === 'destroy' || role === 'end') {
    // `end` reads too: a socket that never reads never sees the asker close, and the close() of the holder would wait forever.
    const srv = createNet((socket) => (role === 'silent' ? held.push(socket) : role === 'destroy' ? socket.destroy() : socket.resume().end()));
    opened.push(srv);
    return listenOn(srv, port);
  }
  const answer = role === 'ours' ? { status: 200, type: 'application/json', body: api.whoamiBody(id) } : role;
  const srv = createHttp((_request, response) => {
    response.writeHead(answer.status, { 'content-type': answer.type });
    response.end(answer.body);
  });
  opened.push(srv);
  return listenOn(srv, port);
}
async function pass(roles: Role[], last: number, id: string) {
  const p = await range(roles.length);
  for (const [i, role] of roles.entries()) await hold(p + i, role, id);
  const own = createHttp();
  opened.push(own);
  const started = Date.now();
  const result = await api.listenFirstFree(own, p, p + last, (port) => api.askWhoami(port, id));
  return { p, own, result, ms: Date.now() - started };
}

describe('the second instance asks whoami before it listens (card N3b, block B)', () => {
  const ID = '/nonexistent/a';
  afterEach(async () => {
    for (const socket of held.splice(0)) socket.destroy();
    await Promise.all(opened.splice(0).map((srv) => new Promise((resolve) => (srv.listening ? srv.close(resolve) : resolve(undefined)))));
  });

  it('U-W1 our own crewload on the first port: running there, nothing listens', async () => {
    exists();
    const id = api.instanceId(ID);
    const { p, own, result } = await pass(['ours', 'free', 'free'], 2, id);
    expect(result).toEqual({ running: p });
    expect(own.listening).toBe(false);
  });

  it('U-W1+ an extra key in the answer does not matter', async () => {
    exists();
    const id = api.instanceId(ID);
    const body = JSON.stringify({ ...(JSON.parse(api.whoamiBody(id)) as object), x: 1 });
    const { p, result } = await pass([{ status: 200, type: 'application/json', body }], 0, id);
    expect(result).toEqual({ running: p });
  });

  it('U-W2 another program first, ours next: running on the next port', async () => {
    exists();
    const id = api.instanceId(ID);
    const { p, result } = await pass([{ status: 200, type: 'application/json', body: '{"app":"other"}' }, 'ours', 'free'], 2, id);
    expect(result).toEqual({ running: p + 1 });
  });

  it('U-W3 a free port before ours: running on ours, the free one stays free (D6, two passes)', async () => {
    exists();
    const id = api.instanceId(ID);
    const { p, own, result } = await pass(['free', 'ours'], 1, id);
    expect(result).toEqual({ running: p + 1 });
    expect(own.listening).toBe(false);
  });

  it('U-W4 an answer that is not ours means another program: the server listens on the next port', async () => {
    exists();
    const id = api.instanceId(ID);
    const foreign: Role[] = [
      { status: 200, type: 'application/json', body: JSON.stringify({ app: 'other', home: id }) },
      { status: 200, type: 'application/json', body: api.whoamiBody(api.instanceId('/other')) },
      { status: 200, type: 'application/json', body: '{"app":"crewload"}' },
      { status: 200, type: 'application/json', body: 'not json' },
      { status: 200, type: 'text/html', body: `<pre>${api.whoamiBody(id)}</pre>` },
      { status: 500, type: 'application/json', body: api.whoamiBody(id) },
      { status: 403, type: 'text/plain', body: '' },
      { status: 404, type: 'text/plain', body: '' },
      'destroy',
      'end',
    ];
    for (const role of foreign) {
      const { p, own, result } = await pass([role, 'free'], 1, id);
      expect(result, JSON.stringify(role)).toBe(p + 1);
      expect((own.address() as { port: number }).port, JSON.stringify(role)).toBe(p + 1);
      for (const socket of held.splice(0)) socket.destroy();
      await Promise.all(opened.splice(0).map((srv) => new Promise((resolve) => (srv.listening ? srv.close(resolve) : resolve(undefined)))));
    }
  });

  it('U-W5 a port that takes the connection and stays silent is another program, decided in under 2000 ms', { timeout: 5000 }, async () => {
    exists();
    const id = api.instanceId(ID);
    const { p, result, ms } = await pass(['silent', 'free'], 1, id);
    expect(result).toBe(p + 1);
    expect(ms).toBeLessThan(2000);
  });

  it('U-W6 the answer of whoami holds only app and a 16-hex digest of the home, never the home itself', () => {
    exists();
    const id = api.instanceId(ID);
    const body = JSON.parse(api.whoamiBody(id)) as Record<string, string>;
    expect(Object.keys(body)).toEqual(['app', 'home']);
    expect(body.app).toBe('crewload');
    expect(body.home).toMatch(/^[0-9a-f]{16}$/);
    expect(api.whoamiBody(api.instanceId())).not.toContain(homedir());
  });

  it('U-W7 ours exactly on the last port of the range is found', async () => {
    exists();
    const id = api.instanceId(ID);
    const other: Role = { status: 200, type: 'application/json', body: '{"app":"other"}' };
    const { p, result } = await pass([other, other, 'ours'], 2, id);
    expect(result).toEqual({ running: p + 2 });
  });

  it('U-W7\' ours past the last port is not looked for; no port is free', async () => {
    exists();
    const id = api.instanceId(ID);
    const other: Role = { status: 200, type: 'application/json', body: '{"app":"other"}' };
    const { result } = await pass([other, other, 'ours'], 1, id);
    expect(result).toBeUndefined();
  });

  it('U-W8 the last port of the range is bound in the second pass', async () => {
    exists();
    const id = api.instanceId(ID);
    const other: Role = { status: 200, type: 'application/json', body: '{"app":"other"}' };
    const { p, result } = await pass([other, other, 'free'], 2, id);
    expect(result).toBe(p + 2);
  });
});

// Block C (design §5.3): the real CLI twice under the guard on the real range. Safe because of D1-A: each test process has its
// own HOME, so the crewload of the person at this machine is someone else's for the test.
const WITNESS = join(root, 'test', 'fixtures', 'listen-witness.mjs');
const treeOf = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort();

describe('a second crewload of the same user prints the address of the first and exits (card N3b, block C)', () => {
  it('U-SI-cli the second run says already running at the address of the first, listens nowhere, exits 0', { timeout: 30_000 }, async () => {
    const home = join(tempDir(), 'home');
    mkdirSync(home);
    const first = await startServer(binPath(), { home });
    try {
      const listenLog = join(tempDir(), 'listen.log');
      const before = treeOf(home);
      const second = runCli(binPath(), [], { home, preload: [WITNESS], timeoutMs: 5000, env: { CREWLOAD_TEST_LISTEN_LOG: listenLog } });
      expect(second.status, describeRun(second)).toBe(0);
      expect(second.elapsedMs).toBeLessThanOrEqual(3000);
      expect(second.stdout).toBe(`${String(words.alreadyRunningAt)} ${first.url}\n`);
      expect(URL_LINE.test(second.stdout)).toBe(false);
      expect(second.stderr).toBe('');
      expect([second.armed, second.blocks.length, second.allows.length]).toEqual([1, 0, 0]);
      let listens = '';
      try {
        listens = readFileSync(listenLog, 'utf8');
      } catch {
        listens = '';
      }
      expect(listens).toBe('');
      expect(treeOf(home)).toEqual(before);
      expect((await send(first.port, 'GET', '/', { Host: `127.0.0.1:${first.port}` })).status).toBe(200);
      const text = String(words.alreadyRunningAt);
      expect([text.includes('\n'), text.length > 20, text.includes('Crewload')]).toEqual([false, true, true]);
    } finally {
      await first.stop();
    }
  });
});

// Block D (design §5.3): the launch token reaches nobody but the page. One whole life of a server on real surfaces (a home
// owned by the test, the stand-in `claude` with sessions to show, every refusal, a second instance, SIGTERM), then the token
// is looked for, as hex and as both base64 forms of its bytes, in everything that life left behind.
const forms = (t: string): string[] => {
  const bytes = Buffer.from(t, 'hex');
  return [t, bytes.toString('base64'), bytes.toString('base64url')];
};
// The places of `texts` that hold any form of the token: one entry per place, however many forms it holds.
const leaks = (t: string, texts: Record<string, string>): string[] =>
  Object.entries(texts).filter(([, text]) => forms(t).some((form) => text.includes(form))).map(([where]) => where);
const filesOf = (dir: string): Record<string, string> =>
  Object.fromEntries(
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .map((name) => join(dir, name))
      .filter((path) => statSync(path).isFile())
      .map((path) => [path, readFileSync(path, 'latin1')]),
  );
const wire = (answer: Answer): string => `${Object.entries(answer.headers).map(([name, value]) => `${name}: ${value}`).join('\n')}\n\n${answer.body}`;
// A whole frame of `/events` is one `data:` line and a blank line (the JSON of a frame holds no raw newline).
const framesIn = (text: string): number => (text.match(/^data: .*\n\n/gm) ?? []).length;
// The headers and the decoded stream of `/events`, read until `enough` says so or 8 s pass.
async function eventsText(url: string, enough: (text: string) => boolean): Promise<string> {
  const control = new AbortController();
  const limit = setTimeout(() => control.abort(), 8000);
  let head = '';
  let text = '';
  try {
    const response = await fetch(`${url}events`, { signal: control.signal });
    head = [...response.headers].map(([name, value]) => `${name}: ${value}`).join('\n');
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    while (!enough(text)) {
      const { value, done } = await reader.read();
      if (done) break;
      text += value;
    }
  } catch {
    // Aborted after 8 s: what was read is handed back, and the count of frames below says what is missing.
  } finally {
    clearTimeout(limit);
    control.abort();
  }
  return `${head}\n\n${text}`;
}

describe('the launch token leaks nowhere (card N3b, block D)', () => {
  it('U-L no output, answer, frame, home file, guard log or claude call of a whole life of the server holds the token; planted ones are found (control)', { timeout: 30_000 }, async () => {
    const home = join(tempDir(), 'home');
    mkdirSync(home);
    const aim = join(tempDir(), 'target.json');
    writeFileSync(aim, '{"n":0}');
    const life = await startServer(FIXTURE, { home, stub: { fixture: agentsFixture('privacy') }, args: ['--target', aim] });
    const texts: Record<string, string> = {};
    let t: string;
    let stopped = false;
    try {
      const at = life.port;
      const host = `127.0.0.1:${at}`;
      const get = (path: string) => send(at, 'GET', path, { Host: host });
      const page = (await get('/')).body;
      t = tokenOf(page) ?? '';
      expect(t).toMatch(/^[0-9a-f]{64}$/);
      expect(page.split(t).length - 1, '/').toBe(1);
      expect((await get('/waiting')).body.split(t).length - 1, '/waiting').toBe(1);

      const good: Record<string, string | undefined> = { Host: host, Origin: `http://${host}`, 'X-Crewload-Token': t, 'Content-Type': 'application/json' };
      const write = (change: Record<string, string | undefined>, body = '{"n":1}', method = 'POST') => send(at, method, ROUTE, { ...good, ...change }, body);
      const head = `POST ${ROUTE} HTTP/1.1\r\n${Object.entries({ ...good, 'Content-Length': '5000' }).map(([name, value]) => `${name}: ${String(value)}\r\n`).join('')}\r\n`;
      const answers: [string, Answer, number][] = [
        ['403 Host', await write({ Host: `dev.example:${at}` }), 403],
        ['403 Origin', await write({ Origin: 'https://evil.example' }), 403],
        ['403 no token', await write({ 'X-Crewload-Token': undefined }), 403],
        ['403 other token', await write({ 'X-Crewload-Token': 'a'.repeat(64) }), 403],
        ['405', await write({}, '', 'GET'), 405],
        ['413', await stream(at, head, () => undefined), 413],
        ['415', await write({ 'Content-Type': 'text/plain' }), 415],
        ['400', await write({}, '{'), 400],
        ['404', await get('/nope'), 404],
        ['whoami', await get('/api/whoami'), 200],
      ];
      for (const [what, answer, status] of answers) {
        expect(answer.status, what).toBe(status);
        texts[`answer ${what}`] = wire(answer);
      }

      // The first stream is read until a frame shows the sessions of the stand-in; a later subscriber gets a frame at once.
      const shown = await eventsText(life.url, (text) => /^data: .*<b>third<\/b>.*\n\n/m.test(text));
      const later = await eventsText(life.url, (text) => framesIn(text) >= 1);
      expect(/^data: .*<b>third<\/b>.*\n\n/m.test(shown), 'a frame shows the sessions of the stand-in').toBe(true);
      expect(framesIn(shown) + framesIn(later)).toBeGreaterThanOrEqual(2);
      texts['events 1'] = shown;
      texts['events 2'] = later;

      const second = runCli(binPath(), [], { home, timeoutMs: 5000 });
      expect([second.status, second.stdout.includes(life.url)], describeRun(second)).toEqual([0, true]);
      texts['second stdout'] = second.stdout;
      texts['second stderr'] = second.stderr;

      const calls = life.stubCalls();
      expect(calls.length, 'the stand-in claude was called').toBeGreaterThan(0);
      // N3b-1: a call holds the whole environment of the child (keys and values), so a token put into process.env of the server is read here. Control: it is the environment.
      expect(calls[0]!.environ, 'the call records the environment of the process').toMatchObject({ CREWLOAD_NOTIFY: '0', HOME: home });
      texts['claude calls'] = JSON.stringify(calls);

      const end = await life.stop('SIGTERM');
      stopped = true;
      texts['guard log'] = end.guardLog;
    } finally {
      if (!stopped) await life.stop();
    }
    texts['server stdout'] = life.stdout();
    texts['server stderr'] = life.stderr();
    Object.assign(texts, filesOf(home));
    expect(leaks(t, texts)).toEqual([]);

    const planted = join(tempDir(), 'planted');
    mkdirSync(join(planted, '.crewload'), { recursive: true });
    writeFileSync(join(planted, '.crewload', 'control'), t);
    expect(leaks(t, { ...filesOf(planted), line: `token=${Buffer.from(t, 'hex').toString('base64')}` })).toHaveLength(2);
  });
});
