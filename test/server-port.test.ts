import { createServer as createHttp } from 'node:http';
import { connect, createServer, type AddressInfo, type ListenOptions, type Server } from 'node:net';
import { describe, expect, it } from 'vitest';
import { FIRST_PORT, LAST_PORT, isTaken, listenFirstFree } from '../src/server.js';
import { binPath, startServer } from './helpers.js';

// The choice of the port (card N3, decision Q-2 A). A foreign socket of this test stands for another program.

async function foreign(options: ListenOptions): Promise<{ server: Server; port: number; seen: () => number }> {
  let connections = 0;
  const server = createServer((socket) => {
    connections += 1;
    socket.end();
  });
  await new Promise<void>((resolve) => server.listen({ port: 0, ...options }, resolve));
  return { server, port: (server.address() as AddressInfo).port, seen: () => connections };
}

const close = (server: Server) => new Promise<void>((resolve) => server.close(() => resolve()));

describe('the port of the local server', () => {
  it('A6 @path:server-port-fallback: with 4760 taken the server takes a later port of the range and answers there', async () => {
    // It reads and drops what comes (N3b: the product asks whoami first); a holder that never reads never sees the asker close, and its close() would wait forever.
    const held = createServer((socket) => socket.resume());
    // A refusal here means somebody else holds 4760 already: for the product that is the same "taken".
    await new Promise<void>((resolve) => held.once('error', () => resolve()).listen(4760, '127.0.0.1', resolve));
    try {
      const server = await startServer(binPath());
      try {
        expect(server.port).toBeGreaterThan(4760);
        expect(server.port).toBeLessThanOrEqual(4770);
        expect((await fetch(server.url)).status).toBe(200);
      } finally {
        await server.stop();
      }
    } finally {
      if (held.listening) await close(held);
    }
  });

  it('A7 the range is 4760-4770; a taken first port gives a later one, a range with nothing free gives none', async () => {
    expect([FIRST_PORT, LAST_PORT]).toEqual([4760, 4770]);
    const other = await foreign({ host: '127.0.0.1' });
    const own = createHttp();
    try {
      expect(await listenFirstFree(own, other.port, other.port)).toBeUndefined();
      expect(own.listening).toBe(false);
      const port = await listenFirstFree(own, other.port, other.port + 5);
      expect(port).toBeGreaterThan(other.port);
      expect((own.address() as AddressInfo).port).toBe(port);
    } finally {
      own.close();
      await close(other.server);
    }
  });

  for (const host of ['0.0.0.0', '::']) {
    it(`A7b a program on ${host} keeps its port: macOS would let a bind of 127.0.0.1 sit on top of it`, async () => {
      const other = await foreign({ host });
      const own = createHttp();
      try {
        const port = await listenFirstFree(own, other.port, other.port + 5);
        expect(port).toBeGreaterThan(other.port);
        const before = other.seen();
        await new Promise<void>((resolve) => connect(other.port, '127.0.0.1').on('close', () => resolve()).resume());
        expect(other.seen()).toBe(before + 1);
      } finally {
        own.close();
        await close(other.server);
      }
    });
  }

  it('A7c the probe says taken for a port somebody answers on and free for a port nobody holds', async () => {
    const other = await foreign({ host: '127.0.0.1' });
    expect(await isTaken(other.port)).toBe(true);
    await close(other.server);
    expect(await isTaken(other.port)).toBe(false);
  });
});
