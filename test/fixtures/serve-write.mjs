// The stand-in write route of card N3b (design D10): the real `serve` of `dist/` with one write route that puts the body
// into the file of `--target`. It lives outside `src/`, so the package never carries it (U-D). It prints the address as
// the CLI does, so the helpers of the tests read it the same way.
// A test imports only ROUTE: the server starts only when this file is the entry of the process.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ROUTE = '/api/test-write';

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

async function main() {
  const { serve } = await import('../../dist/server.js');
  const at = process.argv.indexOf('--target');
  const target = at === -1 ? undefined : process.argv[at + 1];
  if (target === undefined) {
    process.stderr.write('serve-write: --target <file> is required\n');
    process.exit(2);
  }

  const result = await serve({
    notify: false,
    writes: {
      [ROUTE]: async (body) => {
        writeFileSync(target, JSON.stringify(body));
        return { status: 200, body: { ok: true } };
      },
    },
  });
  // Before N3b `serve` answers a number; after it, `{ serving }` or `{ running }`.
  const port = typeof result === 'number' ? result : result?.serving;
  if (port === undefined) {
    process.stderr.write('serve-write: no port\n');
    process.exit(1);
  }
  process.stdout.write(`http://127.0.0.1:${port}/\n`);
}
