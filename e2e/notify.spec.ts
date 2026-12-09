import { expect, test } from '@playwright/test';
import { STRINGS } from '../src/strings.js';
import { agent, runOnce, startStand, type Stand } from './server.js';

// `crewload --test-notification` and the notification of the page against the stand-in of `notify-send` (card N3, slice b, design §5.3 NT-1..NT-5). Linux only: the
// container of scripts/e2e-linux.sh. The words of the notification are not fixed here: the form is (the `--` before the data).

test('NT-5 @path:test-notification: a notifier that works prints `sent`, exit 0, one call, the data after `--`', () => {
  const run = runOnce({ args: ['--test-notification'], notifier: 'ok' });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe('sent\n');
  expect(run.notifications).toHaveLength(1);
  const argv = run.notifications[0]!;
  const dashes = argv.indexOf('--');
  expect(dashes, JSON.stringify(argv)).toBeGreaterThanOrEqual(0);
  expect(argv.slice(dashes + 1), JSON.stringify(argv)).toHaveLength(2);
});

test('NT-5 no notifier on the machine: `failed:` with the name of the program, exit 1', () => {
  const run = runOnce({ args: ['--test-notification'], notifier: 'none' });
  expect(run.status, run.stderr).toBe(1);
  expect(run.stdout).toBe('failed: notify-send is not installed\n');
});

test('NT-5 a notifier that fails: `failed:` with its exit code, exit 1', () => {
  const run = runOnce({ args: ['--test-notification'], notifier: 'fail' });
  expect(run.status, run.stderr).toBe(1);
  expect(run.stdout).toBe('failed: notify-send exited with code 1\n');
  expect(run.notifications).toHaveLength(1);
});

test('NT-5 a notifier that hangs: `failed:` within 15 s', () => {
  const run = runOnce({ args: ['--test-notification'], notifier: 'hang', timeoutMs: 20_000 });
  expect(run.status, run.stderr).toBe(1);
  expect(run.stdout).toMatch(/^failed: notify-send did not finish in \d+ s\n$/);
  expect(run.elapsedMs).toBeLessThan(15_000);
});

test('NT-5 CREWLOAD_NOTIFY=0 does not switch the test off (B5)', () => {
  const run = runOnce({ args: ['--test-notification'], notifier: 'ok', env: { CREWLOAD_NOTIFY: '0' } });
  expect(run.status, run.stderr).toBe(0);
  expect(run.stdout).toBe('sent\n');
  expect(run.notifications).toHaveLength(1);
});

test('NT-5 `--test-notification --bogus` is refused: exit 2, the notifier is not started', () => {
  const run = runOnce({ args: ['--test-notification', '--bogus'], notifier: 'ok' });
  expect(run.status).toBe(2);
  expect(run.stderr).toContain("unknown option '--bogus'");
  expect(run.notifications).toHaveLength(0);
});

// The notification of the running page (NT-1..NT-4). The poll is every 10 s: a transition shows within 10-20 s, and a second poll
// that must not notify again takes another 10 s.
const SLOW = 30_000;
const PANEL = 'section[aria-labelledby="wf-h"]';
const BANNER = `${PANEL} .portal-banner--warning`;
const two = (): unknown[] => [agent('api', 'busy', 1), agent('worker', 'busy', 2)];
const afterTransition = (): unknown[] => [agent('api', 'waiting', 1), agent('worker', 'busy', 2)];

// Waits until the product has shown the waiting session, and then until it has asked its source once more.
// `shown` reads the page as text. A probe is the row of the panel (`<b>name</b>`), not the bare name: the map of the page names every session, and the
// bare `api` is in the sheets and the scripts of the page too.
async function settled(stand: Stand, shown: (text: string) => boolean): Promise<void> {
  await expect.poll(async () => shown(await (await fetch(stand.url)).text()), { timeout: SLOW }).toBe(true);
  const before = stand.calls();
  await expect.poll(() => stand.calls(), { timeout: SLOW }).toBeGreaterThan(before);
}

test.describe('the notification of the page', () => {
  test.setTimeout(120_000);
  let stands: Stand[] = [];
  test.afterEach(async () => {
    await Promise.all(stands.map((s) => s.stop()));
    stands = [];
  });

  test('NT-1 @path:notify-default @path:notify-off: by default one call, with `--no-notify` and CREWLOAD_NOTIFY=0 none; a later poll adds none', async () => {
    const variants: Array<[string[], Record<string, string>, number]> = [
      [[], {}, 1],
      [['--no-notify'], {}, 0],
      [[], { CREWLOAD_NOTIFY: '0' }, 0],
    ];
    stands = await Promise.all(variants.map(([args, env]) => startStand({ args, env, sessions: two() })));
    // The first poll is the baseline and notifies nobody; the change comes after it.
    await Promise.all(stands.map((s) => expect.poll(() => s.calls(), { timeout: SLOW }).toBeGreaterThan(0)));
    for (const s of stands) s.setSessions(afterTransition());
    await Promise.all(stands.map((s) => settled(s, (text) => text.includes('<b>api</b>') && text.includes('Waiting for you'))));
    stands.forEach((s, i) => {
      const log = s.notifyLog();
      expect(log, `variant ${i}`).toHaveLength(variants[i]![2]);
      if (log.length === 0) return;
      const argv = log[0]!;
      const dashes = argv.indexOf('--');
      expect(dashes, JSON.stringify(argv)).toBeGreaterThanOrEqual(0);
      expect(argv.slice(dashes + 1), JSON.stringify(argv)).toHaveLength(2);
      expect(argv.slice(0, dashes).join(' ')).not.toContain('api');
      expect(argv.slice(dashes + 1).filter((a) => a.includes('api'))).toHaveLength(1);
      expect(argv.join(' ')).not.toContain('SENTINEL');
    });
    // N3b-1: the launch token is the one lock of the write routes, and the notifier is started with the environment of the server. What it was
    // given is read whole: the token is in none of its forms (hex, base64, base64url), and the record is the environment of a process (control).
    const token = /<meta name="crewload-token" content="([0-9a-f]{64})">/.exec(await (await fetch(stands[0]!.url)).text())?.[1];
    expect(token, 'the page of the stand carries the launch token').toBeDefined();
    const bytes = Buffer.from(token!, 'hex');
    const seen = stands[0]!.notifyEnv();
    expect(seen, 'the notifier recorded its environment, once').toHaveLength(1);
    expect(seen[0]!.NOTIFY_MODE, 'the record is the environment of the process: what the wrapper exported is in it').toBe('ok');
    expect(seen[0]!.PATH, 'and so is what the server gave').toBeTruthy();
    const text = JSON.stringify(seen);
    expect([token!, bytes.toString('base64'), bytes.toString('base64url')].filter((form) => text.includes(form))).toEqual([]);
  });

  test('NT-2 CREWLOAD_NOTIFY=1 does not switch the notification off: one call', async () => {
    stands = [await startStand({ env: { CREWLOAD_NOTIFY: '1' }, sessions: two() })];
    const s = stands[0]!;
    await expect.poll(() => s.calls(), { timeout: SLOW }).toBeGreaterThan(0);
    s.setSessions(afterTransition());
    await settled(s, (text) => text.includes('<b>api</b>'));
    expect(s.notifyLog()).toHaveLength(1);
  });

  test('NT-3 @path:notify-error: no notification program: the banner of the page appears without a reload, the server lives', async ({ page }) => {
    stands = [await startStand({ notifier: 'none', sessions: two() })];
    const s = stands[0]!;
    await page.goto(s.url);
    await page.evaluate(() => ((window as unknown as { __mark: number }).__mark = 7));
    await expect(page.locator(BANNER)).toHaveCount(0);
    s.setSessions(afterTransition());
    await expect(page.locator(BANNER)).toHaveCount(1, { timeout: SLOW });
    expect(await page.evaluate(() => (window as unknown as { __mark?: number }).__mark)).toBe(7);
    expect((await fetch(s.url)).status).toBe(200);
  });

  test('NT-4 a notifier that fails: the banner; it survives a redraw open; a notifier that works and a new transition take it away', async ({ page }) => {
    stands = [await startStand({ notifier: 'fail', sessions: [agent('api', 'busy', 1), agent('worker', 'busy', 2), agent('third', 'busy', 3)] })];
    const s = stands[0]!;
    await page.goto(s.url);
    s.setSessions([agent('api', 'waiting', 1), agent('worker', 'busy', 2), agent('third', 'busy', 3)]);
    await expect(page.locator(BANNER)).toHaveCount(1, { timeout: SLOW });
    await page.locator(`${BANNER} summary`).click();
    await expect(page.locator(`${BANNER} details`)).toHaveJSProperty('open', true);
    // Another session waits: the list is drawn again, the banner stays, and the open `<details>` stays open.
    s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2), agent('third', 'busy', 3)]);
    await expect(page.locator(`${PANEL} > ul > li`)).toHaveCount(2, { timeout: SLOW });
    await expect(page.locator(BANNER)).toHaveCount(1);
    await expect(page.locator(`${BANNER} details`)).toHaveJSProperty('open', true);
    // NT-4′ (card N3c): the failure turned the switch off; the person turns it on, and the banner stays until a notification is sent (B7).
    const toggle = page.getByRole('switch', { name: (STRINGS as unknown as Record<string, string>).notifySwitch });
    await expect(toggle).toHaveAttribute('aria-checked', 'false');
    // The program works again; the switch is turned on, the next transition is notified, and a notification that was sent takes the banner away (B7).
    s.setNotifier('ok');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator(BANNER)).toHaveCount(1);
    s.setSessions([agent('api', 'waiting', 1), agent('worker', 'waiting', 2), agent('third', 'waiting', 3)]);
    await expect(page.locator(`${PANEL} > ul > li`)).toHaveCount(3, { timeout: SLOW });
    await expect(page.locator(BANNER)).toHaveCount(0, { timeout: SLOW });
    await expect(toggle).toHaveAttribute('aria-checked', 'true');
  });
});
