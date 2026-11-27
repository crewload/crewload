// Network guard, preloaded with: node --import <file URL of this file> dist/cli.js
// It replaces the functions through which a Node process can reach a network or start
// another program, then calls module.syncBuiltinESMExports() so that named ESM imports
// (import { request } from 'node:http') see the replaced functions too.
// Every blocked attempt is written to the log named by CREWLOAD_NET_LOG and thrown.
// This is a substitution of functions inside the process, not an OS sandbox: native addons
// and process.binding bypass it (accepted: no runtime dependencies, check:pack refuses *.node).
import childProcess from 'node:child_process';
import dgram from 'node:dgram';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import https from 'node:https';
import module from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import workerThreads from 'node:worker_threads';
import { LOG_ENV, armedLine, blockLine } from './net-log.mjs';

const logPath = process.env[LOG_ENV];

function log(line) {
  if (logPath) fs.appendFileSync(logPath, `${line}\n`);
}

function describe(args) {
  // net.Socket#connect receives its options as a normalized array [options, callback].
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  let text;
  if (typeof first === 'string') text = first;
  else if (first && typeof first === 'object') {
    text = first.href ?? first.url ?? [first.protocol, first.host ?? first.hostname, first.port, first.path].filter(Boolean).join(':');
  } else text = String(first);
  return String(text || 'unknown').replace(/\s+/g, '_').slice(0, 120);
}

function blocked(kind, args) {
  const error = new Error(`crewload net guard: ${kind} blocked`);
  log(blockLine(kind, describe(args)));
  return error;
}

// Replaces obj[name]; a missing property stays missing (older or newer Node).
function guard(obj, name, kind, mode = 'throw') {
  if (!obj || typeof obj[name] !== 'function') return;
  obj[name] = function guarded(...args) {
    const error = blocked(kind, args);
    if (mode === 'reject') return Promise.reject(error);
    throw error;
  };
}

// net, tls, http2
guard(net.Socket.prototype, 'connect', 'net.connect');
guard(net.Server.prototype, 'listen', 'net.listen');
guard(tls, 'connect', 'tls.connect');
guard(http2, 'connect', 'http2.connect');

// http, https
for (const lib of [http, https]) {
  const label = lib === http ? 'http' : 'https';
  guard(lib, 'request', `${label}.request`);
  guard(lib, 'get', `${label}.get`);
}

// dns, dns.promises, Resolver
const resolverNames = [
  'resolve', 'resolve4', 'resolve6', 'resolveAny', 'resolveCaa', 'resolveCname', 'resolveMx',
  'resolveNaptr', 'resolveNs', 'resolvePtr', 'resolveSoa', 'resolveSrv', 'resolveTxt', 'reverse',
];
for (const name of ['lookup', 'lookupService', ...resolverNames]) {
  guard(dns, name, `dns.${name}`);
  guard(dns.promises, name, `dns.promises.${name}`, 'reject');
}
for (const name of resolverNames) {
  guard(dns.Resolver.prototype, name, `dns.Resolver.${name}`);
  guard(dns.promises.Resolver.prototype, name, `dns.promises.Resolver.${name}`, 'reject');
}

// dgram
for (const name of ['send', 'connect', 'bind']) guard(dgram.Socket.prototype, name, `dgram.${name}`);

// fetch and WebSocket (globals)
if (typeof globalThis.fetch === 'function') {
  globalThis.fetch = function guardedFetch(...args) {
    return Promise.reject(blocked('fetch', args));
  };
}
if (typeof globalThis.WebSocket === 'function') {
  globalThis.WebSocket = function GuardedWebSocket(...args) {
    throw blocked('WebSocket', args);
  };
}

// Starting another program or a worker: any child_process call and any Worker.
for (const name of ['exec', 'execFile', 'execFileSync', 'execSync', 'fork', 'spawn', 'spawnSync']) {
  guard(childProcess, name, `child_process.${name}`);
}
workerThreads.Worker = class GuardedWorker {
  constructor(...args) {
    throw blocked('Worker', args);
  }
};

module.syncBuiltinESMExports();
log(armedLine());
