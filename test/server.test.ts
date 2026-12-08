import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STRINGS } from '../src/strings.js';
import { agentsFixture, binPath, root, startServer, tempDir, type Server } from './helpers.js';

// The local server against the built CLI (card N3, design §4.2). Raw requests are written by hand where
// `fetch` cannot say what is asked (no Host header, a target in absolute form, a target `new URL` refuses).

interface Answer {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function raw(port: number, request: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1', () => socket.write(request));
    let text = '';
    const limit = setTimeout(() => {
      socket.destroy();
      reject(new Error(`no answer to ${JSON.stringify(request)}`));
    }, 5000);
    socket.on('data', (chunk) => (text += String(chunk)));
    socket.on('error', reject);
    socket.on('close', () => {
      clearTimeout(limit);
      const [head = '', ...rest] = text.split('\r\n\r\n');
      const [first = '', ...lines] = head.split('\r\n');
      const headers = Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf(':')).toLowerCase(), l.slice(l.indexOf(':') + 1).trim()]));
      resolve({ status: Number(first.split(' ')[1]), headers, body: rest.join('\r\n\r\n') });
    });
  });
}

// One request, the connection closed by the server after the answer.
function ask(port: number, target: string, { method = 'GET', host = `127.0.0.1:${port}`, extra = '' } = {}): Promise<Answer> {
  return raw(port, `${method} ${target} HTTP/1.1\r\nHost: ${host}\r\n${extra}Connection: close\r\n\r\n`);
}

let server: Server;
beforeAll(async () => {
  server = await startServer(binPath());
});
afterAll(async () => {
  await server.stop();
});

describe('the local server', () => {
  it('V1 @path:server-start: one address of the literal 127.0.0.1 is printed and `/` answers with a page', async () => {
    expect(server.stdout().match(/http:\/\/\S+/g)).toEqual([server.url]);
    expect(server.stdout()).not.toContain('localhost');
    const answer = await fetch(server.url);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await answer.text()).toContain('<!doctype html>');
  });

  it('V2 @path:server-host-guard: a Host that is not this server is refused with a 403 that says why (card N3b, FB-49), on every path', async () => {
    const p = server.port;
    const refusal = `${STRINGS.hostRefusal}\n`;
    const refusedWith = (answer: Answer, what: string) => {
      expect([answer.status, answer.body], what).toEqual([403, refusal]);
      expect(answer.headers['content-type'], what).toBe('text/plain; charset=utf-8');
      expect(answer.headers['x-content-type-options'], what).toBe('nosniff');
      expect(answer.headers['access-control-allow-origin'], what).toBeUndefined();
    };
    const refused = ['evil.example', `evil.example:${p}`, '127.0.0.1', `127.0.0.1:${p + 1}`, `localhost:${p + 1}`, `127.0.0.1:${p}.evil`, `127.0.0.1.evil:${p}`, `[::1]:${p}`, `LOCALHOST:${p}`, ''];
    for (const path of ['/', '/waiting', '/nope', '/api/whoami', '/montserrat-latin.woff2']) {
      for (const host of refused) refusedWith(await ask(p, path, { host }), `${path} with Host ${JSON.stringify(host)}`);
      refusedWith(await raw(p, `GET ${path} HTTP/1.0\r\n\r\n`), `${path} without a Host header`);
    }
    refusedWith(await ask(p, `http://127.0.0.1:${p}/`, { host: 'evil.example' }), 'absolute form');
    // The form of the line, after the body: an empty constant would pass the comparison with the import.
    expect(STRINGS.hostRefusal.includes('\n')).toBe(false);
    expect(STRINGS.hostRefusal.length).toBeGreaterThan(40);
    expect(STRINGS.hostRefusal).toContain('127.0.0.1');
    expect(STRINGS.hostRefusal).toContain('localhost');
    for (const host of [`127.0.0.1:${p}`, `localhost:${p}`]) {
      expect((await ask(p, '/', { host })).status, host).toBe(200);
    }
  });

  it('H4 the header of `/` and of `/waiting` names the port the server printed, as the server was bound to it', async () => {
    for (const target of ['', 'waiting']) {
      const html = await (await fetch(new URL(target, server.url))).text();
      expect(html.match(/127\.0\.0\.1:\d+/g), `/${target}`).toEqual([`127.0.0.1:${server.port}`]);
    }
  });

  it('V3 no answer lets another origin read it', async () => {
    const extra = 'Origin: https://evil.example\r\n';
    for (const [method, path] of [['GET', '/'], ['GET', '/waiting'], ['GET', '/nope'], ['HEAD', '/'], ['OPTIONS', '/']] as const) {
      const answer = await ask(server.port, path, { method, extra });
      expect(answer.status, `${method} ${path}`).toBeGreaterThan(0);
      expect(answer.headers['access-control-allow-origin'], `${method} ${path}`).toBeUndefined();
    }
  });

  it('V4 only GET and HEAD are served', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
      const answer = await ask(server.port, '/', { method, extra: 'Content-Length: 0\r\n' });
      expect([answer.status, answer.headers.allow], method).toEqual([405, 'GET, HEAD']);
    }
    const head = await ask(server.port, '/', { method: 'HEAD' });
    expect([head.status, head.body]).toEqual([200, '']);
  });

  it('V4 the stream takes GET only, whatever else the request is', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      const answer = await ask(server.port, '/events', { method, extra: 'Content-Length: 0\r\n' });
      expect([answer.status, answer.headers.allow], `${method} /events`).toEqual([405, 'GET']);
    }
  });

  it('V5 a target that is not a page gets 400 or 404 and no file, and the server goes on', async () => {
    for (const target of ['//[', '//a:99999/', '/%', '/%E0%A4%A', '/..%2f..%2fpackage.json', '//etc/passwd', '/package.json', '/dist/cli.js']) {
      const answer = await ask(server.port, target);
      expect([400, 404], target).toContain(answer.status);
      expect(answer.body, target).toBe('');
    }
    expect((await ask(server.port, '/')).status).toBe(200);
  });

  it('V6 a query does not change the page, a trailing slash is not the page', async () => {
    expect((await ask(server.port, '/?theme=light')).status).toBe(200);
    expect((await ask(server.port, '/waiting?theme=dark')).status).toBe(200);
    expect((await ask(server.port, '/waiting/')).status).toBe(404);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    it(`A8 ${signal} ends the server within 3 s with a connection still open, and frees the port`, async () => {
      const own = await startServer(binPath());
      const held = connect(own.port, '127.0.0.1');
      held.on('error', () => {});
      try {
        await new Promise<void>((resolve) => held.once('connect', () => resolve()));
        held.write('GET / HTTP/1.1\r\n');
        const started = Date.now();
        const ended = await own.stop(signal);
        expect(Date.now() - started).toBeLessThan(3000);
        expect(ended.signal).not.toBe('SIGKILL');
        await expect(fetch(own.url)).rejects.toThrow();
      } finally {
        held.destroy();
        if (own.child.exitCode === null && own.child.signalCode === null) await own.stop('SIGKILL');
      }
    });
  }
});

// The stream of the snapshot (card N3, slice b, design §5.3: W5, V7, V8). One session of the fixture waits (`third`).
interface Frame {
  sessions: Record<string, unknown>[];
  waiting: Record<string, unknown>[];
  panel?: string; // the markup of the panel "Waiting for you" for this snapshot (src/panel.ts)
  banner?: string; // the markup of the place above the map: the banner of a source that failed, or nothing (src/panel.ts)
  card?: string; // the markup of the card of the map: the line of sums and the map (src/panel.ts)
  cardKey?: string; // the key of that markup, the one the page puts on the card it draws
  cards?: string; // the markup of the drawers of the sessions, one per leaf (card N6a, decision Q-1 p.10)
  source?: string;
  notifyError?: string;
}

// Opens `/events`, reads frames until `accept` says yes (or 8 s pass), closes the stream.
async function frameWhere(url: string, accept: (frame: Frame) => boolean, host?: string): Promise<{ status: number; type: string | null; frames: Frame[] }> {
  const control = new AbortController();
  const limit = setTimeout(() => control.abort(), 8000);
  const frames: Frame[] = [];
  try {
    const response = await fetch(`${url}events`, { signal: control.signal, ...(host ? { headers: { host } } : {}) });
    if (response.status !== 200 || response.body === null) return { status: response.status, type: response.headers.get('content-type'), frames };
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += value;
      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';
      for (const part of parts) {
        const data = part.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
        if (data !== '') frames.push(JSON.parse(data) as Frame);
      }
      if (frames.some(accept)) break;
    }
    return { status: 200, type: response.headers.get('content-type'), frames };
  } finally {
    clearTimeout(limit);
    control.abort();
  }
}

describe('the stream of the page', () => {
  let polled: Server;
  let home: string;
  beforeAll(async () => {
    // Session p-1 (busy) has a transcript: an edit 20 min ago and tokens 1 min ago, so its row carries the label (card N6a, V7).
    home = tempDir();
    const now = Date.now();
    const line = (ago: number, blocks: unknown[]) => JSON.stringify({
      type: 'assistant', cwd: '/w/SENTINEL-transcript', timestamp: new Date(now - ago).toISOString(), requestId: `r-${ago}`,
      message: { id: `m-${ago}`, role: 'assistant', usage: { input_tokens: 3, output_tokens: 5, cache_read_input_tokens: 7, cache_creation_input_tokens: 11 }, content: blocks },
    });
    const project = join(home, '.claude', 'projects', 'P');
    mkdirSync(project, { recursive: true });
    writeFileSync(join(project, 'p-1.jsonl'), [
      line(20 * 60_000, [{ type: 'tool_use', id: 't-1', name: 'Edit', input: { file_path: '/w/SENTINEL-transcript' } }]),
      line(60_000, [{ type: 'text', text: 'SENTINEL-transcript' }]),
    ].map((l) => `${l}\n`).join(''));
    polled = await startServer(binPath(), { home, stub: { fixture: agentsFixture('privacy') } });
  });
  afterAll(async () => {
    await polled.stop();
    rmSync(home, { recursive: true, force: true });
  });

  it('W5 @path:events-resync: `/events` is an event stream and a new subscriber gets the current snapshot', async () => {
    const first = await frameWhere(polled.url, (f) => f.waiting.length === 1);
    expect(first.status).toBe(200);
    expect(first.type).toMatch(/^text\/event-stream/);
    const last = first.frames.at(-1)!;
    expect(last.sessions).toHaveLength(3);
    expect(last.waiting.map((r) => r.project)).toEqual(['third']);
    // The frame carries the panel drawn for this snapshot: the one waiting folder, escaped, in a section the page can find.
    expect(last.panel).toContain('<section aria-labelledby="wf-h">');
    expect(last.panel).toContain('<b>third</b>');
    // The source answered: the place above the map is empty, and the frame says so (the page removes a banner it shows, PG-4).
    expect(last.banner).toBe('');
    // A subscriber that comes later is told what is true now with its first frame.
    const later = await frameWhere(polled.url, () => true);
    expect(later.frames[0]!.waiting.map((r) => r.project)).toEqual(['third']);
  });

  // The seam of the redraw (D9, part 2V-3): the page keeps the card it drew while a frame brings the key it shows, so the key of a frame and the
  // key on the card of the page must be made the same way from the same markup; else the first frame redraws the map the page has just drawn.
  it('W5c the frame carries the card of the map and its key, the same the page drew for the same snapshot', async () => {
    const { frames } = await frameWhere(polled.url, (f) => f.waiting.length === 1);
    const last = frames.at(-1)!;
    const page = await (await fetch(polled.url)).text();
    const card = /<div id="card" data-key="([0-9a-f]{16})">([\s\S]*?)<\/div><\/div><div class="cl-side/.exec(page);
    expect(card, 'the page draws the card of the map with its key').not.toBeNull();
    expect(last.cardKey).toBe(card![1]);
    expect(last.card).toBe(card![2]);
    expect(last.card).toMatch(/class="[^"]*\bcl-artmap\b/);
  });

  // Card N6a (decision Q-1 p.10, K26): the drawers go in a field of their own, outside the card of the map, so that tokens and minutes never
  // change the key of the map; each drawer has the key of a leaf of the card of the same frame.
  it('W5d the frame carries one drawer per leaf in its own field, with the key of the leaf, and the panel the button of the waiting row', async () => {
    const { frames } = await frameWhere(polled.url, (f) => f.waiting.length === 1);
    const last = frames.at(-1)!;
    // The map draws its picture twice (the wide one and the compact one): a leaf is its key, once.
    const leaves = [...new Set([...last.card!.matchAll(/<g class="lf[^"]*"[^>]*data-card="([^"]+)"/g)].map((m) => m[1]!))];
    const drawers = [...(last.cards ?? '').matchAll(/<aside class="cl-drawer" data-card-id="([^"]+)"/g)].map((m) => m[1]!);
    expect(leaves).toHaveLength(3);
    expect(drawers.sort()).toEqual(leaves.sort());
    expect(last.card).not.toContain('cl-drawer');
    expect([...last.panel!.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1]!).every((key) => leaves.includes(key))).toBe(true);
    expect(last.panel).toContain(STRINGS.openCard);
  });

  it('V7 the frames hold the names of the folders and the states, and no id, pid or path of the machine', async () => {
    const { frames } = await frameWhere(polled.url, (f) => f.waiting.length === 1);
    const text = JSON.stringify(frames);
    expect(text).not.toMatch(/sessionId|pid|\/Users\/|\/home\/|SENTINEL/);
    // Card N6a (D6): five keys more, each a whole number of at least 0, true, or the four counters; no time of an edit, no text.
    const added = ['age', 'quiet', 'spent', 'stuck', 'tokens'];
    const counters = (v: unknown) => typeof v === 'object' && v !== null && Object.keys(v).sort().join() === 'cacheCreation,cacheRead,input,output'
      && Object.values(v).every((n) => Number.isSafeInteger(n) && (n as number) >= 0);
    const rows = frames.at(-1)!.sessions;
    for (const row of rows) {
      expect(Object.keys(row).every((k) => ['id', 'project', 'reason', 'since', 'startedAt', 'state', ...added].includes(k))).toBe(true);
      for (const key of added.filter((k) => k in row)) {
        const value = row[key];
        expect(value === true || (Number.isSafeInteger(value) && (value as number) >= 0) || counters(value), key).toBe(true);
      }
    }
    const lit = rows.find((row) => row.project === 'leaf-project')!;
    expect(Object.keys(lit).filter((k) => added.includes(k)).sort()).toEqual(added);
  });

  it('V2 the host guard holds on `/events`: a Host that is not this server gets the 403 that says why', async () => {
    const wrong = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const socket = connect(polled.port, '127.0.0.1', () => socket.write('GET /events HTTP/1.1\r\nHost: evil.test\r\nConnection: close\r\n\r\n'));
      let text = '';
      socket.on('data', (c) => (text += String(c)));
      socket.on('error', reject);
      socket.on('close', () => resolve({ status: Number(text.split(' ')[1]), body: text.split('\r\n\r\n')[1] ?? '' }));
    });
    expect(wrong).toEqual({ status: 403, body: `${STRINGS.hostRefusal}\n` });
  });

  it('V8 the answer of the source that fails is a field of the snapshot and the page still answers', async () => {
    const bare = await startServer(binPath());
    try {
      const { frames } = await frameWhere(bare.url, (f) => f.source !== undefined);
      expect(frames.at(-1)!.source).toBe('not-found');
      // The frame carries the banner for it, with the words of this reason (the words themselves: test/page.test.ts, S1).
      expect(frames.at(-1)!.banner).toContain('portal-banner--error');
      expect(frames.at(-1)!.banner).toContain(STRINGS.sourceBody['not-found']);
      expect((await fetch(bare.url)).status).toBe(200);
    } finally {
      await bare.stop();
    }
  });

  it('A8 SIGTERM ends the server within 3 s with `/events` still open', async () => {
    const own = await startServer(binPath(), { stub: { fixture: agentsFixture('privacy') } });
    const control = new AbortController();
    try {
      const response = await fetch(`${own.url}events`, { signal: control.signal });
      expect(response.status).toBe(200);
      const started = Date.now();
      const ended = await own.stop('SIGTERM');
      expect(Date.now() - started).toBeLessThan(3000);
      expect(ended.signal).not.toBe('SIGKILL');
    } finally {
      control.abort();
      if (own.child.exitCode === null && own.child.signalCode === null) await own.stop('SIGKILL');
    }
  });
});

// The two faces and the licence of the page (card N3, slice c, second part B2; D4): the server gives them from a table of its own, address
// to file, and nothing of a request becomes a path on the disk. The bytes are read from the folder the package ships, not from the kit.
const FONTS = ['jetbrains-mono-latin.woff2', 'montserrat-latin.woff2', 'OFL.txt'];
describe('the faces of the page', () => {
  for (const name of FONTS) {
    it(`F1 gives /${name} with its own type and the bytes of dist/assets/fonts/${name}`, async () => {
      const answer = await fetch(`${server.url}${name}`);
      expect(answer.status).toBe(200);
      expect(answer.headers.get('content-type')).toBe(name.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8');
      expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
      expect(answer.headers.get('access-control-allow-origin')).toBeNull();
      expect(Buffer.from(await answer.arrayBuffer()).equals(readFileSync(join(root, 'dist', 'assets', 'fonts', name)))).toBe(true);
    });
  }
  it('F2 follows the address up to `?` and answers HEAD without a body', async () => {
    const withQuery = await fetch(`${server.url}montserrat-latin.woff2?v=1`);
    expect(withQuery.status).toBe(200);
    const head = await ask(server.port, '/montserrat-latin.woff2', { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(head.headers['content-type']).toBe('font/woff2');
    expect(head.body).toBe('');
  });
  it('F3 answers the Host gate and the method gate as for the pages: 403 for a foreign name, 405 for a write', async () => {
    expect((await ask(server.port, '/montserrat-latin.woff2', { host: 'evil.example' })).status).toBe(403);
    const post = await ask(server.port, '/montserrat-latin.woff2', { method: 'POST' });
    expect(post.status).toBe(405);
    expect(post.headers.allow).toBe('GET, HEAD');
  });
  it('F4 gives no file for a path that is not in the table: other folders, other names, a way up, an encoded way up', async () => {
    for (const target of [
      '/fonts/montserrat-latin.woff2',
      '/assets/fonts/montserrat-latin.woff2',
      '/montserrat-latin.woff2/x',
      '/Montserrat-Latin.woff2',
      '/package.json',
      '/dist/cli.js',
      '/..%2fpackage.json',
      '/%2e%2e/package.json',
      '/../package.json',
      '/montserrat-latin.woff2%00.txt',
    ]) {
      const answer = await ask(server.port, target);
      expect(answer.status, target).toBe(404);
      expect(answer.headers['content-type'] ?? '', target).not.toContain('font');
    }
  });
});
