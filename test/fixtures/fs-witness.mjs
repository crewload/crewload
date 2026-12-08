// The witness of the files (N7, design F2): preloaded like the network guard, it wraps the public file functions of `node:fs` and
// `node:fs/promises`, writes one line `READ <path>` or `WRITE <path>` per call into the file named by CREWLOAD_FS_LOG, and calls the original.
// The same trick as test/net-guard.mjs: the exports are replaced on the module object, then module.syncBuiltinESMExports() lets the
// named imports (`import { readdir } from 'node:fs/promises'`) see the replacement. It lives outside `src/`, so the package never carries it.
// It sees what goes through the public API; a read that bypasses it (process.binding, a child program) is the survivor Z6 of the design.
import fs from 'node:fs';
import module from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FS_LOG_ENV = 'CREWLOAD_FS_LOG';
// The log of the network guard is written by the guard itself, through the same public API: it is not the product's file.
const NET_LOG_ENV = 'CREWLOAD_NET_LOG';

const logFile = process.env[FS_LOG_ENV];
const skipped = new Set([logFile, process.env[NET_LOG_ENV]].filter((file) => typeof file === 'string'));
// The original, taken before any wrapper exists: the witness never writes its own line through itself.
const append = fs.appendFileSync;

function pathOf(target) {
  if (typeof target === 'string') return resolve(target);
  if (target instanceof URL) return target.protocol === 'file:' ? fileURLToPath(target) : undefined;
  if (Buffer.isBuffer(target)) return resolve(target.toString());
  return undefined; // a file descriptor: its open was logged
}

function note(kind, target) {
  if (logFile === undefined) return;
  const path = pathOf(target);
  if (path === undefined || skipped.has(path)) return;
  append(logFile, `${kind} ${path}\n`);
}

// A flag string or number of `open` that can change the file.
const writing = (flags) => typeof flags === 'string' && /[wa+]/.test(flags);

// [kind, index of the path in the arguments] of each call that touches a file.
const reading = (...indexes) => () => indexes.map((index) => ['READ', index]);
const changing = (...indexes) => () => indexes.map((index) => ['WRITE', index]);
const TABLE = {
  readFile: reading(0), readFileSync: reading(0), createReadStream: reading(0),
  readdir: reading(0), readdirSync: reading(0), opendir: reading(0), opendirSync: reading(0),
  stat: reading(0), statSync: reading(0), lstat: reading(0), lstatSync: reading(0),
  access: reading(0), accessSync: reading(0), exists: reading(0), existsSync: reading(0),
  readlink: reading(0), readlinkSync: reading(0), realpath: reading(0), realpathSync: reading(0),
  watch: reading(0), watchFile: reading(0),
  open: (args) => [[writing(args[1]) ? 'WRITE' : 'READ', 0]], openSync: (args) => [[writing(args[1]) ? 'WRITE' : 'READ', 0]],
  writeFile: changing(0), writeFileSync: changing(0), appendFile: changing(0), appendFileSync: changing(0), createWriteStream: changing(0),
  mkdir: changing(0), mkdirSync: changing(0), mkdtemp: changing(0), mkdtempSync: changing(0),
  rm: changing(0), rmSync: changing(0), rmdir: changing(0), rmdirSync: changing(0), unlink: changing(0), unlinkSync: changing(0),
  rename: changing(0, 1), renameSync: changing(0, 1), truncate: changing(0), truncateSync: changing(0),
  chmod: changing(0), chmodSync: changing(0), utimes: changing(0), utimesSync: changing(0),
  symlink: changing(1), symlinkSync: changing(1), link: changing(1), linkSync: changing(1),
  copyFile: (() => [['READ', 0], ['WRITE', 1]]), copyFileSync: (() => [['READ', 0], ['WRITE', 1]]),
  cp: (() => [['READ', 0], ['WRITE', 1]]), cpSync: (() => [['READ', 0], ['WRITE', 1]]),
};

function wrap(object, name, which) {
  const original = object[name];
  if (typeof original !== 'function') return;
  const wrapper = function (...args) {
    for (const [kind, index] of which(args)) note(kind, args[index]);
    return original.apply(this, args);
  };
  Object.defineProperty(wrapper, 'name', { value: name });
  Object.assign(wrapper, original); // `realpathSync.native` and the like
  object[name] = wrapper;
}

for (const [name, which] of Object.entries(TABLE)) {
  wrap(fs, name, which);
  wrap(fs.promises, name, which);
}
module.syncBuiltinESMExports();
