import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request, createServer as createHttp, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import * as server from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { root, tempDir } from '../test/helpers.js';
import { ROUTE } from '../test/fixtures/serve-write.mjs';
import { startStand, type Stand } from './server.js';

// The write guard of the local server in a browser (card N3b, design §5.1, criteria 1, 2, 4, 7): the real `serve` of `dist/` with one
// stand-in write route (test/fixtures/serve-write.mjs, outside `src/`) that writes the body into a target file. Every row changes one field
// of the base request; the hash of the target before a refusal equals the hash after it. Texts come from STRINGS; statuses and the values of
// the frame headers are literals of the protocol. The names of the meta and of the header are read through the module (`server.*`): before
// N3b they are undefined, so a missing guard fails on its own assertion, not on the import.
// Linux only: the container of scripts/e2e-linux.sh.

const FIXTURE = join(root, 'test', 'fixtures', 'serve-write.mjs');
const constants = server as unknown as Record<string, string | undefined>;
const TOKEN_META = String(constants.TOKEN_META);
const TOKEN_HEADER = String(constants.TOKEN_HEADER);
const words = STRINGS as unknown as Record<string, string | undefined>;
const line = (key: string): string => `${String(words[key])}\n`;

let dir: string | undefined;
let stands: Stand[] = [];
let attacker: HttpServer | undefined;
test.afterEach(async () => {
  for (const stand of stands) await stand.stop();
  stands = [];
  await new Promise<void>((resolve) => (attacker ? attacker.close(() => resolve()) : resolve()));
  attacker = undefined;
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = undefined;
});

// A stand of the stand-in route with its own target file, which holds `{"n":0}` before the first write.
async function guarded(): Promise<{ stand: Stand; target: string }> {
  dir ??= tempDir();
  const target = join(dir, `target-${stands.length}.json`);
  writeFileSync(target, '{"n":0}');
  const stand = await startStand({ entry: FIXTURE, args: ['--target', target] });
  stands.push(stand);
  return { stand, target };
}

const hash = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex');

// The token of a page: the content of the meta in its <head>, or undefined. It asserts nothing (the presence of the meta is U-T1's).
function tokenOf(html: string): string | undefined {
  const head = html.slice(0, Math.max(0, html.indexOf('</head>')));
  return new RegExp(`<meta name="${TOKEN_META}" content="([^"]*)">`).exec(head)?.[1];
}

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

// One raw request of node: the headers are exactly the ones given (Host included), nothing of a browser is added.
function send(port: number, method: string, path: string, headers: Record<string, string>, body = ''): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, method, path, headers: { 'content-length': String(Buffer.byteLength(body)), ...headers } }, (answer) => {
      let text = '';
      answer.on('data', (chunk) => (text += String(chunk)));
      answer.on('end', () => resolve({ status: answer.statusCode ?? 0, headers: answer.headers, body: text }));
    });
    sent.on('error', reject);
    sent.end(body);
  });
}

async function tokenFrom(stand: Stand): Promise<string | undefined> {
  return tokenOf((await send(stand.port, 'GET', '/', { host: `127.0.0.1:${stand.port}` })).body);
}

// The shape of an imported refusal (design §5): one line, longer than 20, naming Crewload; without it a constant emptied to '' would pass the
// comparison of the body with the import.
function shaped(key: string, ...also: string[]): void {
  const text = String(words[key]);
  expect(text, `STRINGS.${key} is one line`).not.toContain('\n');
  expect(text.length, `STRINGS.${key} is a sentence`).toBeGreaterThan(20);
  for (const word of ['Crewload', ...also]) expect(text, `STRINGS.${key} names ${word}`).toContain(word);
}

// The base write from the page itself: the token of its meta, JSON, posted by the browser (which sets Origin itself).
async function writeFromPage(page: Page, token: string): Promise<number> {
  return page.evaluate(
    async ({ route, header, token: value }) => {
      const answer = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json', [header]: value }, body: '{"n":1}' });
      return answer.status;
    },
    { route: ROUTE, header: TOKEN_HEADER, token },
  );
}

for (const [id, host] of [['WG-1 @path:local-write-guard', '127.0.0.1'], ['WG-2', 'localhost']] as const) {
  test(`${id}: the page at ${host} writes through the guard with the token of its own meta, and the browser sends its origin`, async ({ page }) => {
    const { stand, target } = await guarded();
    await page.goto(`http://${host}:${stand.port}/`);
    const meta = await page.evaluate((name) => document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? null, TOKEN_META);
    expect(meta, 'the page carries the token in a meta of its <head>').not.toBeNull();
    expect(meta, 'the token is 32 bytes in hex').toMatch(/^[0-9a-f]{64}$/);
    const posted = page.waitForRequest((sent) => sent.method() === 'POST');
    expect(await writeFromPage(page, meta!), 'the write of the page itself is taken').toBe(200);
    expect(readFileSync(target, 'utf8'), 'the target holds the body').toBe('{"n":1}');
    // allHeaders, not headers: the latter does not hand back every header the browser sent.
    expect((await (await posted).allHeaders()).origin, 'the browser sent the origin of the page').toBe(`http://${host}:${stand.port}`);
  });
}

test('WG-3 @path:local-write-guard: no token, a token of another process, a foreign origin, a null origin, no origin, text/plain, 4097 bytes and a body that is not JSON are refused, and the target stays as it was', async () => {
  const { stand, target } = await guarded();
  const { stand: other } = await guarded();
  const p = stand.port;
  const token = await tokenFrom(stand);
  const foreign = await tokenFrom(other);
  const base = { host: `127.0.0.1:${p}`, origin: `http://127.0.0.1:${p}`, [TOKEN_HEADER]: String(token), 'content-type': 'application/json' };
  const without = (name: string): Record<string, string> => Object.fromEntries(Object.entries(base).filter(([key]) => key !== name));
  const rows: [string, Record<string, string>, string, number, string][] = [
    ['no token', without(TOKEN_HEADER), '{"n":1}', 403, 'writeRefusal'],
    ['the token of another process', { ...base, [TOKEN_HEADER]: String(foreign) }, '{"n":1}', 403, 'writeRefusal'],
    ['Origin: https://evil.example', { ...base, origin: 'https://evil.example' }, '{"n":1}', 403, 'writeRefusal'],
    ['Origin: null', { ...base, origin: 'null' }, '{"n":1}', 403, 'writeRefusal'],
    ['no Origin', without('origin'), '{"n":1}', 403, 'writeRefusal'],
    ['Content-Type: text/plain', { ...base, 'content-type': 'text/plain' }, '{"n":1}', 415, 'jsonOnly'],
    ['a body of 4097 bytes', base, JSON.stringify({ n: 'x'.repeat(4097 - 8) }), 413, 'tooLarge'],
    ['a body that is not JSON', base, '{', 400, 'notJson'],
  ];
  const before = hash(target);
  for (const [name, headers, body, status, key] of rows) {
    if (key === 'tooLarge') expect(Buffer.byteLength(body), 'the body of the row is 4097 bytes').toBe(4097);
    const answer = await send(p, 'POST', ROUTE, headers, body);
    expect(answer.status, `${name}: the status`).toBe(status);
    expect(answer.body, `${name}: the body`).toBe(line(key));
    if (status === 413) expect(answer.headers.connection, `${name}: the server closes the connection`).toBe('close');
    expect(hash(target), `${name}: the target did not change`).toBe(before);
  }
  shaped('writeRefusal');
  shaped('jsonOnly');
  shaped('tooLarge');
  shaped('notJson');
  // Control: the base request writes, so the hash above can tell a write from none.
  expect((await send(p, 'POST', ROUTE, base, '{"n":1}')).status, 'the base request is taken').toBe(200);
  expect(hash(target), 'the base request changed the target').not.toBe(before);
});

test('WG-4: under another host name the page and a write are refused with the words about port forwarding', async ({ browser: shared }) => {
  const { stand, target } = await guarded();
  const p = stand.port;
  // dev.example resolves to the loopback inside this browser only: the page is asked for under a host name the product does not know.
  // A browser of its own, because launch options in a group of the file would force a worker of their own (Playwright refuses that).
  const browser = await shared.browserType().launch({ args: ['--host-resolver-rules=MAP dev.example 127.0.0.1'] });
  try {
    const page = await browser.newPage();
    const answer = await page.goto(`http://dev.example:${p}/`);
    expect(answer?.status(), 'the page under dev.example').toBe(403);
    await expect(page.locator('body'), 'the page says why').toHaveText(String(words.hostRefusal));
  } finally {
    await browser.close();
  }
  const before = hash(target);
  const token = await tokenFrom(stand);
  const write = await send(p, 'POST', ROUTE, { host: `dev.example:${p}`, origin: `http://127.0.0.1:${p}`, [TOKEN_HEADER]: String(token), 'content-type': 'application/json' }, '{"n":1}');
  expect(write.status, 'a write under dev.example').toBe(403);
  expect(write.body, 'the write is told about the host, not about the write').toBe(line('hostRefusal'));
  expect(hash(target), 'the target did not change').toBe(before);
  shaped('hostRefusal', '127.0.0.1', 'localhost');
});

// The page of a foreign site on another port of the loopback: another origin for the browser.
async function attackerSite(pages: Record<string, string>): Promise<number> {
  attacker = createHttp((asked, answer) => {
    const html = pages[asked.url ?? ''];
    answer.writeHead(html === undefined ? 404 : 200, { 'content-type': 'text/html; charset=utf-8' });
    answer.end(html ?? '');
  });
  await new Promise<void>((resolve) => attacker!.listen(0, '127.0.0.1', resolve));
  return (attacker.address() as AddressInfo).port;
}

test('WG-5 @path:local-write-guard: a foreign site cannot show the page of the radar in a frame, while a frame of its own loads', async ({ page }) => {
  const { stand } = await guarded();
  const radar = `http://127.0.0.1:${stand.port}/`;
  const q = await attackerSite({
    '/attack': `<!doctype html><title>attack</title><iframe id="radar" src="${radar}"></iframe><iframe id="control" src="/ok"></iframe>`,
    '/ok': '<!doctype html><title>ok</title><body>ok</body>',
  });
  const radarAnswer = page.waitForResponse((answer) => answer.url() === radar);
  await page.goto(`http://127.0.0.1:${q}/attack`, { waitUntil: 'load' });
  expect((await radarAnswer).status(), 'the request of the frame reached the server: the browser blocks the frame, not the network').toBe(200);
  await expect(page.frameLocator('#control').locator('body'), 'a frame of the foreign site itself loads').toHaveText('ok');
  await expect(page.frameLocator('#radar').locator('.cl-where'), 'the radar is not shown in the frame').toHaveCount(0);
});

test('WG-6: a foreign tab posts a no-cors fetch and a text/plain form that is valid JSON, and the target does not change', async ({ page }) => {
  const { stand, target } = await guarded();
  const action = `http://127.0.0.1:${stand.port}${ROUTE}`;
  const q = await attackerSite({ '/': '<!doctype html><title>attack</title><body>attack</body>' });
  await page.goto(`http://127.0.0.1:${q}/`);
  const before = hash(target);
  await page.evaluate(async (url) => {
    await fetch(url, { method: 'POST', mode: 'no-cors', headers: { 'content-type': 'text/plain' }, body: '{"n":2}' });
  }, action);
  const posted = page.waitForResponse((answer) => answer.url() === action && answer.request().method() === 'POST');
  // The body of a text/plain form is `name=value`: here `{"n":3,"x":"="}`, valid JSON.
  await page.evaluate((url) => {
    const form = document.createElement('form');
    form.method = 'post';
    form.enctype = 'text/plain';
    form.action = url;
    const field = document.createElement('input');
    field.name = '{"n":3,"x":"';
    field.value = '"}';
    form.append(field);
    document.body.append(form);
    form.submit();
  }, action);
  await posted;
  expect(hash(target), 'the target did not change').toBe(before);
});
