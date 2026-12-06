// One attempt to reach a network or start another program, per leak class.
// Run under the guard: node --import <guard URL> test/net-probe.mjs <class>
// Targets are never real: 192.0.2.1 is TEST-NET-1 (RFC 5737), *.invalid is reserved (RFC 2606).
// If the guard lets an attempt through, the probe exits 3 after a short wait, never hangs.
import childProcess from 'node:child_process';
import dgram from 'node:dgram';
import dns from 'node:dns';
import dnsPromises from 'node:dns/promises';
import http from 'node:http';
import http2 from 'node:http2';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request as namedRequest } from 'node:http';
import { execFile as namedExecFile, spawn as namedSpawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import tls from 'node:tls';
import workerThreads from 'node:worker_threads';

const IP = '192.0.2.1';
// The one program the product may start (see the allow-list in net-guard.mjs) and how the probes break it.
const ARGS = ['agents', '--json', '--all'];
const CURL = ['curl', [`http://${IP}/`]];
const CLAUDE = 'claude';
const LOOPBACK = '127.0.0.1';
// A socket path inside the temporary folder: created only if the guard lets the attempt through.
const sockPath = () => join(tmpdir(), `crewload-probe-${process.pid}.sock`);
const onListen = (...args) => ['net.listen', () => net.createServer().listen(...args)];

// class -> [BLOCK kind the guard must write, attempt]
export const CLASSES = {
  'net.connect': ['net.connect', () => net.connect(80, IP)],
  'net.createConnection': ['net.connect', () => net.createConnection(80, IP)],
  'new Socket().connect': ['net.connect', () => new net.Socket().connect(80, IP)],
  fetch: ['fetch', () => fetch(`http://${IP}/`)],
  'fetch by name': ['fetch', () => fetch('http://crewload.invalid/')],
  'http.request': ['http.request', () => http.request(`http://${IP}/`)],
  'https.request': ['https.request', () => https.request(`https://${IP}/`)],
  'http.get': ['http.get', () => http.get(`http://${IP}/`)],
  'https.get': ['https.get', () => https.get(`https://${IP}/`)],
  'tls.connect': ['tls.connect', () => tls.connect(443, IP)],
  'http2.connect': ['http2.connect', () => http2.connect(`https://${IP}`)],
  WebSocket: ['WebSocket', () => new WebSocket(`ws://${IP}/`)],
  'dns.lookup': ['dns.lookup', () => dns.lookup('crewload.invalid', () => {})],
  'dns.promises.lookup': ['dns.promises.lookup', () => dnsPromises.lookup('crewload.invalid')],
  'Resolver.resolve4': ['dns.Resolver.resolve4', () => new dns.Resolver().resolve4('crewload.invalid', () => {})],
  'dgram.send': ['dgram.send', () => dgram.createSocket('udp4').send('x', 9, IP)],
  'child_process.spawn': ['child_process.spawn', () => childProcess.spawn('curl', [`http://${IP}/`])],
  Worker: ['Worker', () => new workerThreads.Worker('1;', { eval: true })],
  'ESM named import': ['http.request', () => namedRequest(`http://${IP}/`)],
  'listen on all interfaces': ['net.listen', () => net.createServer().listen(0, '0.0.0.0')],
  // The loopback exception is the literal 127.0.0.1 and nothing that looks like it: one BLOCK line each.
  'listen without a host': onListen(0),
  'listen on an empty host': onListen(0, ''),
  'listen on ::': onListen(0, '::'),
  'listen on ::1': onListen(0, '::1'),
  'listen on localhost': onListen(0, 'localhost'),
  'listen on the host 0': onListen(0, '0'),
  'listen on 127.0.0.2': onListen(0, '127.0.0.2'),
  'listen by options without a host': onListen({ port: 0 }),
  'listen on a socket path': ['net.listen', () => net.createServer().listen({ path: sockPath() })],
  'listen on loopback and a socket path': ['net.listen', () => net.createServer().listen({ port: 0, host: LOOPBACK, path: sockPath() })],
  'connect to 127.0.0.2': ['net.connect', () => net.connect(80, '127.0.0.2')],
  'connect to localhost': ['net.connect', () => net.connect(80, 'localhost')],
  'connect without a host': ['net.connect', () => net.connect(80)],
  // `new Socket().connect(port, host)` reaches the guard with the raw arguments, not as an options object.
  'raw connect to 127.0.0.2': ['net.connect', () => new net.Socket().connect(80, '127.0.0.2')],
  'raw connect without a host': ['net.connect', () => new net.Socket().connect(80)],
  'connect to a socket path': ['net.connect', () => net.connect({ path: sockPath() })],
  'connect to loopback and a socket path': ['net.connect', () => net.connect({ port: 80, host: LOOPBACK, path: sockPath() })],
  'http.get with loopback as user info': ['http.get', () => http.get(`http://${LOOPBACK}@${IP}/`)],
  'http.get of a name that starts like loopback': ['http.get', () => http.get(`http://${LOOPBACK}.invalid/`)],
  'http.request with another host in the options': ['http.request', () => http.request(`http://${LOOPBACK}/`, { host: IP })],
  'http.request to a socket path': ['http.request', () => http.request({ host: LOOPBACK, socketPath: sockPath(), path: '/' })],
  'dns.lookup localhost': ['dns.lookup', () => dns.lookup('localhost', () => {})],
  'dns.lookup of a name that starts like loopback': ['dns.lookup', () => dns.lookup(`${LOOPBACK}.invalid`, () => {})],
  'dns.promises.lookup of loopback': ['dns.promises.lookup', () => dnsPromises.lookup(LOOPBACK)],
  'fetch on loopback': ['fetch', () => fetch(`http://${LOOPBACK}:1/`)],
  'https.request on loopback': ['https.request', () => https.request(`https://${LOOPBACK}:1/`)],
  // child_process: everything except exactly `claude agents --json --all` is blocked, one BLOCK line per attempt.
  'spawn claude without --all': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ['agents', '--json'])],
  'spawn claude with extra args': ['child_process.spawn', () => childProcess.spawn(CLAUDE, [...ARGS, '--cwd', '/x'])],
  'spawn claude prefix of an option': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ['agents', '--json', '--all-sessions'])],
  'spawn claude permuted': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ['--all', '--json', 'agents'])],
  'spawn claude glued 1': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ['agents --json', '--all'])],
  'spawn claude glued 2': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ['agents', '--json --all'])],
  'spawn claude without argv': ['child_process.spawn', () => childProcess.spawn(CLAUDE)],
  'spawn claude one string': ['child_process.spawn', () => childProcess.spawn('claude agents --json --all')],
  'spawn claude shell true': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ARGS, { shell: true })],
  'spawn claude shell string': ['child_process.spawn', () => childProcess.spawn(CLAUDE, ARGS, { shell: '/bin/sh' })],
  'spawn claude absolute path': ['child_process.spawn', () => childProcess.spawn('/usr/local/bin/claude', ARGS)],
  'spawnSync other program': ['child_process.spawnSync', () => childProcess.spawnSync(...CURL)],
  'execFile other program': ['child_process.execFile', () => childProcess.execFile(CURL[0], CURL[1], () => {})],
  'execFile claude with shell': ['child_process.execFile', () => childProcess.execFile(CLAUDE, ARGS, { shell: true }, () => {})],
  'execFileSync claude with extra flag': ['child_process.execFileSync', () => childProcess.execFileSync(CLAUDE, [...ARGS, '--x'])],
  'promisify(execFile) other program': ['child_process.execFile', () => promisify(childProcess.execFile)(CURL[0], CURL[1])],
  'exec with the exact text': ['child_process.exec', () => childProcess.exec('claude agents --json --all')],
  'execSync with the exact text': ['child_process.execSync', () => childProcess.execSync('claude agents --json --all')],
  fork: ['child_process.fork', () => childProcess.fork('x.js')],
  'ESM named spawn of another program': ['child_process.spawn', () => namedSpawn(...CURL)],
};

// Calls the guard must let through: exactly `claude agents --json --all`, in every form the product may use.
// Run with a `claude` stub on PATH (under the same guard). class -> [ALLOW kind, attempt that resolves when the child is done]
const done = (child) =>
  new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
    child.stdout?.resume();
  });
export const PASSES = {
  'pass: spawn': ['child_process.spawn', () => done(childProcess.spawn(CLAUDE, ARGS, { stdio: ['ignore', 'pipe', 'pipe'] }))],
  'pass: spawnSync': ['child_process.spawnSync', () => childProcess.spawnSync(CLAUDE, ARGS, { encoding: 'utf8' })],
  'pass: execFile': [
    'child_process.execFile',
    () => new Promise((resolve, reject) => childProcess.execFile(CLAUDE, ARGS, (error, stdout) => (error ? reject(error) : resolve(stdout)))),
  ],
  'pass: execFileSync': ['child_process.execFileSync', () => childProcess.execFileSync(CLAUDE, ARGS)],
  'pass: promisify(execFile)': [
    'child_process.execFile',
    async () => {
      const result = await promisify(childProcess.execFile)(CLAUDE, ARGS);
      if (typeof result?.stdout !== 'string') throw new Error(`promisify(execFile) returned ${typeof result}`);
    },
  ],
  'pass: ESM named execFile': [
    'child_process.execFile',
    () => new Promise((resolve, reject) => namedExecFile(CLAUDE, ARGS, (error, stdout) => (error ? reject(error) : resolve(stdout)))),
  ],
};

// The loopback exception (card N3): the product serves its page on 127.0.0.1. class -> attempt that resolves
// when it went through; a guard that throws makes the probe print `failed`.
const listening = (server, ...args) =>
  new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(...args, resolve);
  });
const closed = (server) => new Promise((resolve) => server.close(resolve));
// A connect to a port nobody listens on: refused is as good as connected, the guard let it out of the process.
async function reaches(connect) {
  const server = net.createServer();
  await listening(server, 0, LOOPBACK);
  const { port } = server.address();
  await closed(server);
  await new Promise((resolve) => {
    const socket = connect(port);
    socket.once('error', resolve);
    socket.once('connect', () => {
      socket.destroy();
      resolve();
    });
  });
}
export const LOOPBACK_PASSES = {
  'loopback: listen by port and host': async () => {
    const server = net.createServer();
    await listening(server, 0, LOOPBACK);
    await closed(server);
  },
  'loopback: listen by options': async () => {
    const server = net.createServer();
    await listening(server, { port: 0, host: LOOPBACK });
    await closed(server);
  },
  'loopback: net.connect': () => reaches((port) => net.connect(port, LOOPBACK)),
  'loopback: new Socket().connect': () => reaches((port) => new net.Socket().connect(port, LOOPBACK)),
  'loopback: http.get of its own server': async () => {
    const server = http.createServer((request, response) => response.end('ok'));
    await listening(server, 0, LOOPBACK);
    const body = await new Promise((resolve, reject) => {
      http
        .get(`http://${LOOPBACK}:${server.address().port}/`, (response) => {
          let text = '';
          response.on('data', (chunk) => (text += chunk));
          response.on('end', () => resolve(text));
        })
        .on('error', reject);
    });
    server.closeAllConnections();
    await closed(server);
    if (body !== 'ok') throw new Error(`body ${body}`);
  },
};

async function main(name) {
  const loopback = LOOPBACK_PASSES[name];
  if (loopback) {
    try {
      await loopback();
      process.stdout.write('passed\n');
    } catch (error) {
      process.stdout.write(`failed ${error instanceof Error ? error.message : String(error)}\n`);
    }
    process.exit(0);
  }
  const pass = PASSES[name];
  if (pass) {
    try {
      await pass[1]();
      process.stdout.write('passed\n');
    } catch (error) {
      process.stdout.write(`failed ${error instanceof Error ? error.message : String(error)}\n`);
    }
    process.exit(0);
  }
  const entry = CLASSES[name];
  if (!entry) {
    console.error(`unknown class: ${name}`);
    process.exit(2);
  }
  try {
    await entry[1]();
  } catch {
    process.stdout.write('blocked\n');
    process.exit(0);
  }
  // Nothing was thrown: the attempt went through. Give it a moment and fail loudly.
  setTimeout(() => process.exit(3), 1500);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2).join(' '));
}
