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
import { promisify } from 'node:util';
import workerThreads from 'node:worker_threads';
import { LOG_ENV, allowLine, armedLine, blockLine } from './net-log.mjs';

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

// Starting another program or a worker. Exactly one program may be started: `claude agents --json --all`
// (the documented way to list Claude Code sessions: code.claude.com/docs/en/agent-view, and the decision
// Q-1 of card N1). The list is a literal HERE, not an import from src/: a mutant of the product argv must
// not move the allow-list with it. Everything else (another program, another argv, a shell string, an
// absolute path, `exec`, `fork`, a Worker) is blocked.
const ALLOWED_CHILD = [{ file: 'claude', args: ['agents', '--json', '--all'] }];
const originalChild = {};
for (const name of ['exec', 'execFile', 'execFileSync', 'execSync', 'fork', 'spawn', 'spawnSync']) {
  originalChild[name] = childProcess[name];
}

function childTarget(file, args) {
  return describe([[file, ...(Array.isArray(args) ? args : [])].join('|')]);
}

// (file, args?, options?, callback?) -> [file, args | undefined, options | undefined]
function splitChildArgs(a) {
  const [file, second, third] = a;
  if (Array.isArray(second)) return [file, second, third];
  return [file, undefined, second];
}

function childAllowed(file, args, options) {
  if (typeof file !== 'string' || !Array.isArray(args)) return false;
  if (options && typeof options === 'object' && options.shell) return false;
  return ALLOWED_CHILD.some((a) => a.file === file && a.args.length === args.length && a.args.every((x, i) => x === args[i]));
}

for (const name of ['spawn', 'spawnSync', 'execFile', 'execFileSync']) {
  const orig = originalChild[name];
  if (typeof orig !== 'function') continue;
  const kind = `child_process.${name}`;
  const wrapper = function guarded(...a) {
    const [file, args, options] = splitChildArgs(a);
    if (!childAllowed(file, args, options)) {
      log(blockLine(kind, childTarget(file, args)));
      throw new Error(`crewload net guard: ${kind} blocked`);
    }
    log(allowLine(kind, childTarget(file, args)));
    return orig.apply(this, a);
  };
  // util.promisify(execFile) uses its own symbol: copying it from the original would bypass the wrapper.
  if (name === 'execFile' && typeof orig[promisify.custom] === 'function') {
    wrapper[promisify.custom] = function guardedPromisified(...a) {
      const [file, args, options] = splitChildArgs(a);
      if (!childAllowed(file, args, options)) {
        log(blockLine(kind, childTarget(file, args)));
        return Promise.reject(new Error(`crewload net guard: ${kind} blocked`));
      }
      log(allowLine(kind, childTarget(file, args)));
      return orig[promisify.custom].apply(this, a);
    };
  }
  childProcess[name] = wrapper;
}
// A shell string or a forked script proves nothing about the argv: always blocked.
for (const name of ['exec', 'execSync', 'fork']) {
  guard(childProcess, name, `child_process.${name}`);
}
workerThreads.Worker = class GuardedWorker {
  constructor(...args) {
    throw blocked('Worker', args);
  }
};

module.syncBuiltinESMExports();
log(armedLine());
