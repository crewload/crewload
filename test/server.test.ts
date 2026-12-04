import { connect } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { binPath, startServer, type Server } from './helpers.js';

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

  it('V2 @path:server-host-guard: a Host that is not this server is refused with an empty 403, on every path', async () => {
    const p = server.port;
    const refused = ['evil.example', `evil.example:${p}`, '127.0.0.1', `127.0.0.1:${p + 1}`, `localhost:${p + 1}`, `127.0.0.1:${p}.evil`, `127.0.0.1.evil:${p}`, `[::1]:${p}`, `LOCALHOST:${p}`, ''];
    for (const path of ['/', '/waiting', '/nope']) {
      for (const host of refused) {
        const answer = await ask(p, path, { host });
        expect([answer.status, answer.body], `${path} with Host ${JSON.stringify(host)}`).toEqual([403, '']);
      }
      const none = await raw(p, `GET ${path} HTTP/1.0\r\n\r\n`);
      expect([none.status, none.body], `${path} without a Host header`).toEqual([403, '']);
    }
    const absolute = await ask(p, `http://127.0.0.1:${p}/`, { host: 'evil.example' });
    expect([absolute.status, absolute.body]).toEqual([403, '']);
    for (const host of [`127.0.0.1:${p}`, `localhost:${p}`]) {
      expect((await ask(p, '/', { host })).status, host).toBe(200);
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
