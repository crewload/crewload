import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { request } from 'node:http';
import { createServer, type Server, type Socket } from 'node:net';
import { join } from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import * as server from '../src/server.js';
import { STRINGS } from '../src/strings.js';
import { root, tempDir } from '../test/helpers.js';
import { agent, startStand, type Stand, type StandOptions } from './server.js';

// The switch «Sound and notification» of the panel «Waiting for you» (card N3c, design §5.1): the first write of the page, only through the
// guard of N3b. The flag lives in the memory of the process: on by default, off with `--no-notify` and CREWLOAD_NOTIFY=0, off after a failed
// notification. The state on the page comes only from the body of a 200 or from a frame, never from the click itself. The path and the names of
// the meta and the header are read through the module (`server.*`) and the word through STRINGS: before N3c they are undefined, so a missing
// switch fails on its own assertion. No pauses: every wait is an `expect` on an event. Linux only: the container of scripts/e2e-linux.sh.

const constants = server as unknown as Record<string, string | undefined>;
const NOTIFY_PATH = String(constants.NOTIFY_PATH);
const TOKEN_META = String(constants.TOKEN_META);
const TOKEN_HEADER = String(constants.TOKEN_HEADER);
const words = STRINGS as unknown as Record<string, string | undefined>;
const NAME = String(words.notifySwitch);
const SLOW = 30_000; // the poll of 10 s, twice, and the time to read the answer
const BANNER = '#wf .portal-banner--warning';

const SWITCH = (page: Page): Locator => page.getByRole('switch', { name: NAME });
const checked = (page: Page, value: 'true' | 'false', timeout = SLOW): Promise<void> => expect(SWITCH(page)).toHaveAttribute('aria-checked', value, { timeout });

let stands: Stand[] = [];
let dirs: string[] = [];
test.afterEach(async () => {
  for (const stand of stands) await stand.stop();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  stands = [];
  dirs = [];
});
test.setTimeout(120_000);

async function stand(options: StandOptions): Promise<Stand> {
  const started = await startStand(options);
  stands.push(started);
  return started;
}

// The state the server draws into a fresh page (`renderPage`): true, false, or undefined when there is no switch. By its class: the switch of the
// theme in the header is a `role="switch"` too, and stands first.
async function serverOn(s: Stand): Promise<boolean | undefined> {
  const found = /class="cl-switch" role="switch" aria-checked="(true|false)"/.exec(await (await fetch(s.url)).text());
  return found ? found[1] === 'true' : undefined;
}

// The page has opened its stream and read the first frame: from here the panel is the one a frame drew.
async function open(page: Page, url: string): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __frames: number };
    w.__frames = 0;
    const Source = window.EventSource;
    window.EventSource = class extends Source {
      constructor(address: string | URL, init?: EventSourceInit) {
        super(address, init);
        this.addEventListener('message', () => (w.__frames += 1));
      }
    };
  });
  await page.goto(url);
  await expect.poll(() => frames(page), { message: 'the first frame of `/events` came' }).toBeGreaterThanOrEqual(1);
}

const frames = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __frames: number }).__frames);

// The product has asked its source once more after now.
async function polled(s: Stand): Promise<void> {
  const before = s.calls();
  await expect.poll(() => s.calls(), { timeout: SLOW }).toBeGreaterThan(before);
}

// The row of the panel of a waiting folder, then one more poll.
async function waits(page: Page, s: Stand, name: string): Promise<void> {
  await expect(page.locator('#wf b', { hasText: new RegExp(`^${name}$`) })).toHaveCount(1, { timeout: SLOW });
  await polled(s);
}

// The data the notifier was given (after `--`), one list per call.
const told = (s: Stand): string[] => s.notifyLog().map((argv) => argv.slice(argv.indexOf('--') + 1).join(' '));

// A mark on the switch shown now: a switch drawn again by a frame has none.
const mark = (page: Page): Promise<void> => page.evaluate(() => void ((document.querySelector('#wf .cl-switch') as unknown as { __old?: number }).__old = 1));
const marked = (page: Page): Promise<boolean> => page.evaluate(() => (document.querySelector('#wf .cl-switch') as unknown as { __old?: number } | null)?.__old === 1);

test('NS-1 @path:notify-switch: on by default; off — a new waiting session is not notified; on again — the next one is, and only it', async ({ page }) => {
  const s = await stand({ sessions: [agent('api', 'busy', 1), agent('worker', 'busy', 2)] });
  await open(page, s.url);
  await expect(SWITCH(page)).toHaveCount(1);
  await checked(page, 'true');
  expect(await serverOn(s)).toBe(true);
  await SWITCH(page).click();
  await checked(page, 'false');
  expect(await serverOn(s)).toBe(false);
  s.setSessions([agent('api', 'waiting', 1), agent('worker', 'busy', 2)]);
  await waits(page, s, 'api');
  expect(s.notifyLog(), 'off: nobody is notified').toEqual([]);
  await checked(page, 'false', 0);
  expect(await serverOn(s), 'a poll does not turn the switch back on').toBe(false);
  await SWITCH(page).click();
  await checked(page, 'true');
  await polled(s);
  expect(s.notifyLog(), 'a session that already waited is not notified when the switch comes on').toEqual([]);
  s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2)]);
  await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(1);
  expect(told(s)[0]).toContain('worker');
  expect(told(s)[0]).not.toContain('api');
});

const VARIANTS: [string, StandOptions, boolean][] = [
  ['--no-notify', { args: ['--no-notify'] }, false],
  ['CREWLOAD_NOTIFY=0', { env: { CREWLOAD_NOTIFY: '0' } }, false],
  ['CREWLOAD_NOTIFY=1', { env: { CREWLOAD_NOTIFY: '1' } }, true],
];
for (const [id, options, on] of VARIANTS) {
  test(`NS-2 @path:notify-off: ${id} opens the switch ${on ? 'on' : 'off'}, and the switch turns the notification on`, async ({ page }) => {
    const s = await stand({ ...options, sessions: [agent('api', 'busy', 1), agent('worker', 'busy', 2)] });
    await open(page, s.url);
    await checked(page, on ? 'true' : 'false');
    expect(await serverOn(s)).toBe(on);
    s.setSessions([agent('api', 'waiting', 1), agent('worker', 'busy', 2)]);
    if (on) {
      await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(1);
      expect(told(s)[0]).toContain('api');
      return;
    }
    await waits(page, s, 'api');
    expect(s.notifyLog()).toEqual([]);
    await SWITCH(page).click();
    await checked(page, 'true');
    s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2)]);
    await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(1);
    expect(told(s)[0]).toContain('worker');
  });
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

async function tokenOf(s: Stand): Promise<string> {
  const html = (await send(s.port, 'GET', '/', { host: `127.0.0.1:${s.port}` })).body;
  return new RegExp(`<meta name="${TOKEN_META}" content="([^"]*)">`).exec(html)?.[1] ?? '';
}

async function base(s: Stand): Promise<Record<string, string>> {
  return { host: `127.0.0.1:${s.port}`, origin: `http://127.0.0.1:${s.port}`, [TOKEN_HEADER]: await tokenOf(s), 'content-type': 'application/json' };
}

const post = async (s: Stand, body: string, headers?: Record<string, string>): Promise<Answer> => send(s.port, 'POST', NOTIFY_PATH, headers ?? (await base(s)), body);

test('NS-3: the route stands behind the guard; a body other than exactly {"on": boolean} is 400 and changes nothing; {"on": x} sets, not toggles', async () => {
  const s = await stand({ sessions: [agent('api', 'busy', 1)] });
  const ok = await base(s);
  const without = (name: string): Record<string, string> => Object.fromEntries(Object.entries(ok).filter(([key]) => key !== name));
  const guard: [string, string, Record<string, string>, number, string | undefined][] = [
    ['no token', 'POST', without(TOKEN_HEADER), 403, words.writeRefusal],
    ['a foreign origin', 'POST', { ...ok, origin: 'https://evil.example' }, 403, words.writeRefusal],
    ['text/plain', 'POST', { ...ok, 'content-type': 'text/plain' }, 415, words.jsonOnly],
    ['a foreign host', 'POST', { ...ok, host: `dev.example:${s.port}` }, 403, words.hostRefusal],
  ];
  for (const [what, method, headers, status, text] of guard) {
    const answer = await send(s.port, method, NOTIFY_PATH, headers, '{"on":false}');
    expect(answer.status, what).toBe(status);
    expect(answer.body, what).toBe(`${String(text)}\n`);
    expect(await serverOn(s), what).toBe(true);
  }
  const got = await send(s.port, 'GET', NOTIFY_PATH, { host: `127.0.0.1:${s.port}` });
  expect(got.status).toBe(405);
  expect(got.headers.allow).toBe('POST');
  for (const body of ['{"on":0}', '{"on":""}', '{"on":null}', '{"on":"false"}', '{}', '[]', 'false', 'null', '"off"', '{"on":false,"x":1}']) {
    expect((await post(s, body, ok)).status, body).toBe(400);
    expect(await serverOn(s), body).toBe(true);
  }
  for (let i = 0; i < 2; i += 1) {
    const set = await post(s, '{"on":false}', ok);
    expect(set.status).toBe(200);
    expect(set.body).toBe('{"on":false}');
    expect(String(set.headers['content-type'])).toBe('application/json');
  }
  expect(await serverOn(s), 'the same body twice sets, it does not toggle').toBe(false);
  for (const body of ['{"on":"yes"}', '{"on":1}', '{"on":"true"}', '{"on":[true]}', 'true', '{"on":true,"x":1}']) {
    expect((await post(s, body, ok)).status, body).toBe(400);
    expect(await serverOn(s), body).toBe(false);
  }
  const on = await post(s, '{"on":true}', ok);
  expect([on.status, on.body]).toEqual([200, '{"on":true}']);
  s.setSessions([agent('api', 'waiting', 1)]);
  await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(1);
});

// Every file under a folder, with the sha256 of its bytes.
function inventory(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string): void => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out[path] = createHash('sha256').update(readFileSync(path)).digest('hex');
    }
  };
  walk(dir);
  return out;
}

test('NS-4: the switch writes no file: HOME, the working folder and TMPDIR are the same after three writes; a new launch starts on', async () => {
  const [home, cwd, tmp] = [tempDir(), tempDir(), tempDir()];
  dirs.push(home, cwd, tmp);
  const options: StandOptions = { home, cwd, env: { TMPDIR: tmp }, sessions: [agent('api', 'busy', 1)] };
  const first = await stand(options);
  const before = [home, cwd, tmp].map(inventory);
  const ok = await base(first);
  for (const body of ['{"on":false}', '{"on":true}', '{"on":false}']) expect((await post(first, body, ok)).status, body).toBe(200);
  await polled(first);
  await first.stop();
  stands = stands.filter((s) => s !== first);
  expect([home, cwd, tmp].map(inventory)).toEqual(before);
  expect(before[1]).toEqual({});
  expect(before[2]).toEqual({});
  const again = await stand(options);
  expect(await serverOn(again), 'the flag is not kept between launches').toBe(true);
});

// Holds the next write of the switch until `release`; `strip` sends it without the token instead (the real guard answers 403).
async function hold(page: Page): Promise<{ held: () => boolean; release: () => Promise<void> }> {
  let route: Route | undefined;
  await page.route(`**${NOTIFY_PATH}`, (r) => void (route = r));
  return {
    held: () => route !== undefined,
    release: async () => {
      await route!.continue();
      await page.unroute(`**${NOTIFY_PATH}`);
    },
  };
}

async function stripped(page: Page): Promise<void> {
  await page.route(`**${NOTIFY_PATH}`, async (r) => {
    const headers = await r.request().allHeaders();
    delete headers[TOKEN_HEADER];
    await r.continue({ headers });
  });
  const answered = page.waitForResponse((answer) => answer.url().endsWith(NOTIFY_PATH));
  const loaded = page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame(), timeout: 10_000 });
  await SWITCH(page).click();
  expect((await answered).status(), 'the real guard refused the write without the token').toBe(403);
  await loaded; // C-3: a refused token means the page is not the one of this server, so it loads again
  await page.waitForLoadState('load');
  await page.unroute(`**${NOTIFY_PATH}`);
}

test('NS-5: the switch a frame drew changes only from the answer: held — still on; a 200 — off; a 403 — the page loads again and shows what the server says (off)', async ({ page }) => {
  const s = await stand({ sessions: [agent('api', 'waiting', 1)] });
  await open(page, s.url);
  const h = await hold(page);
  await SWITCH(page).click();
  await expect.poll(h.held).toBe(true);
  await checked(page, 'true', 0);
  await h.release();
  await checked(page, 'false');
  expect(await serverOn(s)).toBe(false);
  await stripped(page);
  await checked(page, 'false', 0);
  expect(await serverOn(s)).toBe(false);
  await SWITCH(page).click();
  await checked(page, 'true');
  expect(await serverOn(s)).toBe(true);
});

test('NS-6: the switch the server drew, with the stream broken: the click of the kit does not flip it; the state comes from the 200', async ({ page }) => {
  const s = await stand({ sessions: [agent('api', 'waiting', 1)] });
  await page.route('**/events', (r) => r.abort());
  await page.addInitScript(() => void ((window as unknown as { __frames: number }).__frames = 0));
  await page.goto(s.url);
  await mark(page);
  const h = await hold(page);
  await SWITCH(page).click();
  await expect.poll(h.held).toBe(true);
  await checked(page, 'true', 0);
  await h.release();
  await checked(page, 'false');
  expect(await marked(page), 'no frame came: the state is the one of the answer').toBe(true);
  expect(await frames(page)).toBe(0);
  expect(await serverOn(s)).toBe(false);
  await stripped(page);
  await checked(page, 'false', 0);
  expect(await serverOn(s)).toBe(false);
  await SWITCH(page).click();
  await checked(page, 'true');
  expect(await serverOn(s)).toBe(true);
});

// The free ports of the range below `port`, held by servers that say nothing (the way e2e/second-instance.spec.ts holds one): a crewload started now
// finds `port` the first free one, as the restart of a person does on a machine where nothing else of the range is free.
async function holdBelow(port: number): Promise<Server[]> {
  const held: Server[] = [];
  for (let at = server.FIRST_PORT; at < port; at += 1) {
    const holder = createServer((socket) => {
      sockets.get(holder)!.add(socket);
      socket.resume();
    });
    sockets.set(holder, new Set());
    const ours = await new Promise<boolean>((resolve, reject) => {
      holder.once('error', (error: Error) => ((error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? resolve(false) : reject(error)));
      holder.listen(at, '127.0.0.1', () => resolve(true));
    });
    if (ours) held.push(holder);
  }
  return held;
}
const sockets = new WeakMap<Server, Set<Socket>>();
const letGo = (held: Server[]): Promise<unknown> =>
  Promise.all(
    held.map(
      (holder) =>
        new Promise<void>((resolve) => {
          for (const socket of sockets.get(holder) ?? []) socket.destroy();
          holder.close(() => resolve());
        }),
    ),
  );

// C-3 (code review, round 1): a page that outlives its server. The restart is the one a person makes: the process is stopped and the same command runs
// again, on the same port of the range; the new process has a new token, and the page still open sends the old one, which the guard refuses with 403.
// The page then loads again from the new process, and the next click is a click of a page with its token. The new process must come up on the port of
// the old one: if a neighbour's stand takes that port in the moment between, the arrangement is made again (a precondition, not a retry of the assertions).
test('NS-R @path:notify-switch-restart: Crewload is started again on the same address while its page stays open: the click on the switch loads the page again, and the next click turns the switch', async ({ page }) => {
  test.setTimeout(180_000);
  const home = tempDir();
  dirs.push(home);
  const options: StandOptions = { home, sessions: [agent('api', 'waiting', 1)] };
  let again: Stand | undefined;
  let oldToken = '';
  for (let attempt = 1; again === undefined; attempt += 1) {
    const first = await stand(options);
    await page.goto(first.url);
    oldToken = await tokenOf(first);
    const held = await holdBelow(first.port);
    await first.stop();
    const next = await stand(options);
    await letGo(held);
    if (next.port === first.port) again = next;
    else {
      expect(attempt, `no restart came up on the port ${first.port} of the first process in 5 tries (the second: ${next.port})`).toBeLessThan(5);
      await next.stop();
    }
  }
  expect(await tokenOf(again), 'a new process has a new token').not.toBe(oldToken);
  expect(await page.locator(`meta[name="${TOKEN_META}"]`).getAttribute('content'), 'the page open is the one of the old process').toBe(oldToken);
  await checked(page, 'true', 0);
  let navigations = 0;
  page.on('framenavigated', (frame) => frame === page.mainFrame() && (navigations += 1));
  const refused = page.waitForResponse((answer) => answer.url().endsWith(NOTIFY_PATH));
  const loaded = page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame(), timeout: 10_000 });
  await SWITCH(page).click();
  expect((await refused).status(), 'the new process refuses the token of the old one').toBe(403);
  await loaded;
  await page.waitForLoadState('load');
  expect(await page.locator(`meta[name="${TOKEN_META}"]`).getAttribute('content'), 'the page loaded again carries the token of the new process').toBe(await tokenOf(again));
  expect(await serverOn(again), 'the refused click changed nothing').toBe(true);
  await checked(page, 'true', 0);
  await SWITCH(page).click();
  await checked(page, 'false');
  expect(await serverOn(again), 'the click of the page loaded again reached the new process').toBe(false);
  expect(navigations, 'one load, for the refusal, and none for the click that worked').toBe(1);
});

test('NS-K @path:notify-switch-keyboard: Space and Enter switch, one key one write; the focus stays on the switch through the frames, and is not taken from elsewhere', async ({ page }) => {
  const s = await stand({ sessions: [agent('api', 'waiting', 1), agent('worker', 'busy', 2), agent('third', 'busy', 3)] });
  await open(page, s.url);
  // Every write the page sends, counted when it leaves (decision Q-2 of the director): a native button clicks on the release of Space, so a
  // second click on the press would send a second write before `press` returns. The `request` event counts a write that was cut off too.
  const writes: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === NOTIFY_PATH) writes.push(r.postData() ?? '');
  });
  await SWITCH(page).focus();
  await mark(page);
  await page.keyboard.press('Space');
  await checked(page, 'false');
  expect(await serverOn(s)).toBe(false);
  await expect.poll(() => marked(page), { message: 'its own frame drew the panel again' }).toBe(false);
  await expect(SWITCH(page)).toBeFocused();
  await mark(page);
  s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2), agent('third', 'busy', 3)]);
  await expect(page.locator('#wf b', { hasText: /^worker$/ })).toHaveCount(1, { timeout: SLOW });
  expect(await marked(page), 'the frame of the session drew the panel again').toBe(false);
  expect(await page.evaluate(() => document.activeElement?.matches('#wf .cl-switch[role=switch]') === true && document.activeElement.isConnected)).toBe(true);
  expect(writes, 'one Space = one write').toEqual(['{"on":false}']);
  await page.keyboard.press('Enter');
  await checked(page, 'true');
  expect(await serverOn(s)).toBe(true);
  await page.locator('[data-theme-switch]').focus();
  s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2), agent('third', 'waiting', 3)]);
  await expect(page.locator('#wf b', { hasText: /^third$/ })).toHaveCount(1, { timeout: SLOW });
  await expect(page.locator('[data-theme-switch]')).toBeFocused();
  expect(writes, 'one key = one write').toEqual(['{"on":false}', '{"on":true}']);
});

test('NS-T: a switch turned in one tab shows in every open tab within 3 s, without a poll, and in a tab opened later', async ({ context }) => {
  const s = await stand({ sessions: [agent('api', 'waiting', 1)] });
  const [a, b] = [await context.newPage(), await context.newPage()];
  await open(a, `http://127.0.0.1:${s.port}/`);
  await open(b, `http://localhost:${s.port}/waiting`);
  const c = s.calls();
  await expect.poll(() => s.calls(), { intervals: [50], timeout: SLOW }).toBeGreaterThan(c);
  const at = s.calls();
  await SWITCH(a).click();
  await checked(b, 'false', 3000);
  expect(s.calls(), 'the frame came without a poll').toBe(at);
  expect(await serverOn(s)).toBe(false);
  const later = await context.newPage();
  await open(later, s.url);
  await checked(later, 'false', 0);
  await SWITCH(b).click();
  await checked(a, 'true', 3000);
  expect(await serverOn(s)).toBe(true);
});

test('NS-E0 @path:notify-error: no notification program: the banner and the switch off', async ({ page }) => {
  const s = await stand({ notifier: 'none', sessions: [agent('api', 'busy', 1), agent('worker', 'busy', 2)] });
  await open(page, s.url);
  s.setSessions([agent('api', 'waiting', 1), agent('worker', 'busy', 2)]);
  await expect(page.locator(BANNER)).toHaveCount(1, { timeout: SLOW });
  await checked(page, 'false');
  expect(await serverOn(s)).toBe(false);
});

test('NS-E1 @path:notify-switch-retry: a failure turns the switch off; on again, the next one is tried; the banner leaves only with a sent one', async ({ page }) => {
  const four = (w: string[]): unknown[] => ['api', 'worker', 'third', 'fourth'].map((name, i) => agent(name, w.includes(name) ? 'waiting' : 'busy', i + 1));
  const s = await stand({ notifier: 'fail', sessions: four([]) });
  await open(page, s.url);
  s.setSessions(four(['api']));
  await expect(page.locator(BANNER)).toHaveCount(1, { timeout: SLOW });
  await checked(page, 'false');
  expect(s.notifyLog()).toHaveLength(1);
  s.setSessions(four(['api', 'worker']));
  await waits(page, s, 'worker');
  expect(s.notifyLog(), 'off: not tried').toHaveLength(1);
  await SWITCH(page).click();
  await checked(page, 'true');
  await expect(page.locator(BANNER), 'the banner stays until a notification is sent (B7)').toHaveCount(1);
  s.setSessions(four(['api', 'worker', 'third']));
  await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(2);
  await checked(page, 'false');
  await expect(page.locator(BANNER)).toHaveCount(1);
  s.setNotifier('ok');
  await SWITCH(page).click();
  await checked(page, 'true');
  s.setSessions(four(['api', 'worker', 'third', 'fourth']));
  await expect.poll(() => s.notifyLog().length, { timeout: SLOW }).toBe(3);
  await expect(page.locator(BANNER)).toHaveCount(0, { timeout: SLOW });
  await checked(page, 'true', 0);
});

test('NS-8: the flag does not live in the panel: the panel leaves with the last session and comes back off', async ({ page }) => {
  const s = await stand({ sessions: [agent('api', 'busy', 1)] });
  await open(page, s.url);
  await SWITCH(page).click();
  await checked(page, 'false');
  s.setSessions([]);
  await expect(page.locator('#wf section')).toHaveCount(0, { timeout: SLOW });
  s.setSessions([agent('api', 'busy', 1)]);
  await expect(page.locator('#wf section')).toHaveCount(1, { timeout: SLOW });
  await checked(page, 'false', 0);
  expect(await serverOn(s)).toBe(false);
});

test.describe('on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('NS-touch @path:notify-switch-touch: a tap switches, with nobody waiting', async ({ page }) => {
    const s = await stand({ sessions: [agent('worker', 'busy', 1)] });
    await open(page, s.url);
    await expect(page.locator('#wf li', { hasText: String(words.panelNobody) })).toHaveCount(1);
    await SWITCH(page).tap();
    await checked(page, 'false');
    expect(await serverOn(s)).toBe(false);
    await expect(page.locator('#wf li', { hasText: String(words.panelNobody) })).toHaveCount(1);
    await SWITCH(page).tap();
    await checked(page, 'true');
  });
});

// The value of a token in one theme, from the sheet of the kit itself: `#RRGGBB` → `rgb(r, g, b)`.
const TOKENS = readFileSync(join(root, 'packages', 'kit', 'tokens', 'tokens.css'), 'utf8');
function token(theme: 'light' | 'dark', name: string): string {
  const start = theme === 'light' ? TOKENS.indexOf(':root, [data-theme="light"]') : TOKENS.indexOf('[data-theme="dark"]');
  const hex = new RegExp(`${name}:\\s*#([0-9A-Fa-f]{6});`).exec(TOKENS.slice(start))?.[1] ?? '';
  const [r, g, bl] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${bl})`;
}

for (const theme of ['light', 'dark'] as const) {
  test(`NS-V ${theme}: the track of the switch in the colours of the kit, on and off, and the ring of the focus`, async ({ page }) => {
    const s = await stand({ sessions: [agent('api', 'waiting', 1)] });
    await open(page, `${s.url}?theme=${theme}`);
    const probe = (name: string): Promise<string> =>
      page.evaluate((value) => {
        const el = document.createElement('div');
        el.style.backgroundColor = `var(${value})`;
        document.getElementById('wf')!.appendChild(el);
        const color = getComputedStyle(el).backgroundColor;
        el.remove();
        return color;
      }, name);
    const [link, secondary] = [await probe('--link-color'), await probe('--text-secondary')];
    expect(link, 'the probe reads the token of the sheet').toBe(token(theme, '--link-color'));
    expect(secondary).toBe(token(theme, '--text-secondary'));
    expect(new Set([link, secondary, 'rgba(0, 0, 0, 0)']).size).toBe(3);
    expect(token('light', '--link-color')).not.toBe(token('dark', '--link-color'));
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    for (let i = 0; i < 20 && !(await SWITCH(page).evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press('Tab');
    await expect(SWITCH(page)).toBeFocused();
    await expect(SWITCH(page)).toHaveCSS('outline-style', 'solid');
    await expect(SWITCH(page)).toHaveCSS('outline-color', link);
    await expect(SWITCH(page)).toHaveCSS('background-color', link);
    await expect(SWITCH(page)).toHaveCSS('border-top-color', link);
    await SWITCH(page).click();
    await checked(page, 'false');
    await expect(SWITCH(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(SWITCH(page)).toHaveCSS('border-top-color', secondary);
  });
}
