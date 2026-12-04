import { readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { request } from 'node:http';
import { connect, createServer, type AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { expect, test } from '@playwright/test';
import { binPath, startServer } from '../test/helpers.js';

// The witness of the bind (card N3, D1). Linux only, like every spec of this repository (scripts/e2e-linux.sh):
// the listening sockets of a process are the sockets among its descriptors that /proc/net/tcp{,6} marks LISTEN.

const LISTEN = '0A';
// 127.0.0.1 as /proc/net/tcp writes it (little-endian).
const LOOPBACK = '0100007F';
const hexPort = (port: number) => port.toString(16).toUpperCase().padStart(4, '0');

function listening(pid: number): { tcp: string[]; tcp6: string[] } {
  const inodes = new Set<string>();
  for (const fd of readdirSync(`/proc/${pid}/fd`)) {
    try {
      const found = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${fd}`));
      if (found) inodes.add(found[1]!);
    } catch {
      // the descriptor closed between the listing and the reading
    }
  }
  const of = (table: 'tcp' | 'tcp6') =>
    readFileSync(`/proc/net/${table}`, 'utf8')
      .split('\n')
      .slice(1)
      .map((line) => line.trim().split(/\s+/))
      .filter((f) => f[3] === LISTEN && inodes.has(f[9] ?? ''))
      .map((f) => f[1]!);
  return { tcp: of('tcp'), tcp6: of('tcp6') };
}

// The first address of this machine that is not the loopback; without one the check cannot be made, so it fails.
function outsideAddress(): string {
  const found = Object.values(networkInterfaces())
    .flat()
    .find((a) => a?.family === 'IPv4' && !a.internal);
  expect(found, 'the container has an address besides the loopback').toBeDefined();
  return found!.address;
}

function reach(host: string, port: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(port, host);
    const done = (what: string) => {
      socket.destroy();
      resolve(what);
    };
    socket.setTimeout(3000, () => done('timeout'));
    socket.on('connect', () => done('connected'));
    socket.on('error', (error: NodeJS.ErrnoException) => done(error.code ?? 'error'));
  });
}

function statusFor(port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: '127.0.0.1', port, headers: { host } }, (answer) => {
      answer.resume();
      answer.on('end', () => resolve(answer.statusCode ?? 0));
    });
    sent.on('error', reject);
    sent.end();
  });
}

test('BIND @path:server-bind: the only listening socket of crewload is 127.0.0.1, and nothing outside reaches it', async () => {
  const outside = outsideAddress();
  // Control: a server of this test on every address is seen as such, and the outside address reaches it.
  const open = createServer((socket) => socket.end());
  await new Promise<void>((resolve) => open.listen(0, '0.0.0.0', resolve));
  const openPort = (open.address() as AddressInfo).port;
  expect(listening(process.pid).tcp).toContain(`00000000:${hexPort(openPort)}`);
  expect(await reach(outside, openPort)).toBe('connected');
  await new Promise<void>((resolve) => open.close(() => resolve()));

  const server = await startServer(binPath());
  try {
    const only = { tcp: [`${LOOPBACK}:${hexPort(server.port)}`], tcp6: [] as string[] };
    expect(listening(server.child.pid!)).toEqual(only);
    expect(await statusFor(server.port, 'evil.example')).toBe(403);
    expect(await statusFor(server.port, `127.0.0.1:${server.port}`)).toBe(200);
    expect(listening(server.child.pid!), 'after requests').toEqual(only);
    expect(await reach(outside, server.port)).toBe('ECONNREFUSED');
  } finally {
    await server.stop();
  }
});
