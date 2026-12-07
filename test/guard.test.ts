import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { connect, type Socket } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as server from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { ROUTE } from './fixtures/serve-write.mjs';
import { root, startServer, tempDir, type Server } from './helpers.js';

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

let a: Server;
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

beforeAll(async () => {
  target = join(tempDir(), 'target.json');
  writeFileSync(target, '{"n":0}');
  a = await startServer(FIXTURE, { args: ['--target', target] });
  p = a.port;
  token = tokenOf((await send(p, 'GET', '/', { Host: `127.0.0.1:${p}` })).body);
});
afterAll(async () => {
  await a.stop();
});

describe('the write guard (card N3b, block A)', () => {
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
