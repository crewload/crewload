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

async function main(name) {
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
