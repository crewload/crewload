import { expect, test as base } from '@playwright/test';
import { STAND_ORIGIN } from './map-contract.js';

// Every spec of the stand runs inside this guard (an auto fixture, so no spec can forget it):
//  - a request to anything but the stand, file: and data: is aborted and recorded; at the end of the test a
//    non-empty record is a failure, unless the test says it expects the block (the decoy test does);
//  - a console.error or an uncaught page error is a failure of the test, with the same exception: the aborted
//    request of the decoy logs ERR_BLOCKED_BY_CLIENT, and only that line is tolerated there.

export function isLocal(url: string): boolean {
  if (url.startsWith('data:') || url.startsWith('file:')) return true;
  try {
    return new URL(url).origin === STAND_ORIGIN;
  } catch {
    return false;
  }
}

export interface Guard {
  /** The requests the guard aborted, in order. */
  blocked: string[];
  /** The test asserts that something outside is blocked: an empty record then fails the test. */
  expectBlocked(): void;
}

const BLOCKED_BY_CLIENT = /ERR_BLOCKED_BY_CLIENT/;

export const test = base.extend<{ guard: Guard }>({
  guard: [
    async ({ context, page }, use) => {
      const blocked: string[] = [];
      const errors: string[] = [];
      let blockExpected = false;
      await context.route('**/*', (route) => {
        const url = route.request().url();
        if (isLocal(url)) return route.continue();
        blocked.push(url);
        return route.abort('blockedbyclient');
      });
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(String(error)));

      await use({
        blocked,
        expectBlocked() {
          blockExpected = true;
        },
      });

      if (blockExpected) {
        expect(blocked, 'the test expects a request outside the stand to be blocked').not.toEqual([]);
      } else {
        expect(blocked, 'requests outside the stand (127.0.0.1:4318, file:, data:)').toEqual([]);
      }
      const unexpected = blockExpected ? errors.filter((text) => !BLOCKED_BY_CLIENT.test(text)) : errors;
      expect(unexpected, 'console.error and uncaught page errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
