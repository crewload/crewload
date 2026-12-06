import { expect, test } from '@playwright/test';
import { runOnce } from './server.js';

// `crewload --test-notification` against the stand-in of `notify-send` (card N3, slice b, design §5.3 NT-5). Linux only: the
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
