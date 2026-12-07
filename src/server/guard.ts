import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { STRINGS } from '../strings.js';

// The guard of every write route of the local server (card N3b). A page of another site can send a request to 127.0.0.1
// (CSRF) or reach it through a name it controls (DNS rebinding): a write passes only with our Host, the exact Origin of our
// page, the launch token our page carries in its <head>, and a JSON body. The checks before the body read only the headers
// (design D4): Host → Origin → token → type → Content-Length; then the body, cut at MAX_BODY + 1 bytes.

export const TOKEN_HEADER = 'x-crewload-token';
export const TOKEN_META = 'crewload-token';
export const MAX_BODY = 4096;
// The one write of the product (card N3c): the switch «Sound and notification» of the panel. Here, in the module of the guard, so the page
// (panel.ts) takes it without importing server.ts, which imports the page.
export const NOTIFY_PATH = '/api/notify';

export type Refusal = { status: 400 | 403 | 405 | 413 | 415; body: string; headers?: Record<string, string> };

const refuse = (status: Refusal['status'], text: string, headers?: Record<string, string>): Refusal => ({ status, body: `${text}\n`, ...(headers ? { headers } : {}) });
const tooLarge = (): Refusal => refuse(413, STRINGS.tooLarge, { connection: 'close' });

// 32 random bytes, hex; it lives in the memory of the process only and is never written to the disk.
export function newToken(): string {
  return randomBytes(32).toString('hex');
}

// The one Host check of the gate and of the guard: our two names with the port we listen on.
export function hostAllowed(host: string | undefined, port: number): boolean {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

function sameToken(given: string | string[] | undefined, token: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Undefined: the headers may write. The method and the Host gate are the caller's (the dispatcher answers 405 and 403 before).
export function guardWrite(request: IncomingMessage, port: number, token: string): Refusal | undefined {
  const origin = request.headers.origin;
  if (origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`) return refuse(403, STRINGS.writeRefusal);
  if (!sameToken(request.headers[TOKEN_HEADER], token)) return refuse(403, STRINGS.writeRefusal);
  const type = (request.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase();
  if (type !== 'application/json') return refuse(415, STRINGS.jsonOnly);
  if (Number(request.headers['content-length'] ?? 0) > MAX_BODY) return tooLarge();
  return undefined;
}

// The body, read to its end or cut at MAX_BODY + 1 bytes (413), then parsed (400 when it is not JSON).
export function readJsonBody(request: IncomingMessage, limit = MAX_BODY): Promise<{ ok: true; value: unknown } | Refusal> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let over = false;
    request.on('data', (chunk: Buffer) => {
      if (over) return;
      size += chunk.length;
      if (size > limit) {
        over = true;
        request.pause();
        return resolve(tooLarge());
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      if (over) return;
      try {
        resolve({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown });
      } catch {
        resolve(refuse(400, STRINGS.notJson));
      }
    });
    request.on('error', () => {
      if (!over) resolve(refuse(400, STRINGS.notJson));
    });
  });
}
