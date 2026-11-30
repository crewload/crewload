#!/usr/bin/env node
// Builds the stand of the map module and serves it on the loopback address, read-only.
//   node scripts/serve-stand.mjs [--port <n>]      (port 4318 by default; 0 = any free port)
// The stand pages are plain files (packages/map/harness/out), so they also open from file://.
// Prints one line, `stand: http://127.0.0.1:<port>/`, once it listens. Nothing but GET and HEAD, nothing
// outside the output directory, and never an address other than 127.0.0.1.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStand } from '../packages/map/harness/build.mjs';

const HOST = '127.0.0.1';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

function parsePort(argv) {
  const at = argv.indexOf('--port');
  if (at < 0) return 4318;
  const port = Number(argv[at + 1]);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('serve-stand: --port needs an integer from 0 to 65535');
    process.exit(2);
  }
  return port;
}

const out = resolve(fileURLToPath(new URL('../packages/map/harness/out', import.meta.url)));
await buildStand({ outDir: out });

const server = createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url ?? '/', `http://${HOST}`).pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const file = resolve(join(out, pathname === '/' ? 'manifest.json' : `.${pathname}`));
  if (file !== out && !file.startsWith(out + sep)) {
    response.writeHead(403).end();
    return;
  }
  readFile(file).then(
    (body) => {
      response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(request.method === 'HEAD' ? undefined : body);
    },
    () => response.writeHead(404).end(),
  );
});

server.listen(parsePort(process.argv.slice(2)), HOST, () => {
  const { port } = server.address();
  console.log(`stand: http://${HOST}:${port}/`);
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
