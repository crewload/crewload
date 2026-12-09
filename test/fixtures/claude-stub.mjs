// Stand-in for the `claude` program in the tests: a real operating-system process that the product starts
// through PATH. The test writes a small sh wrapper (see helpers.ts, writeStub) that runs this file under the
// same network guard as the product, so that one guard log covers the whole tree of processes.
// Configuration comes from the JSON file named by STUB_CONFIG; every call is appended to the journal file
// named in that config (one JSON line per call).
// Nothing here talks to a network: the leak modes only try, under the guard, and a stub whose guard is
// not armed refuses to try (exit 3).
import childProcess from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';

const cfg = JSON.parse(fs.readFileSync(process.env.STUB_CONFIG, 'utf8'));

function stdinKind() {
  try {
    const s = fs.fstatSync(0);
    if (s.isCharacterDevice()) return 'chardev';
    if (s.isSocket()) return 'socket';
    if (s.isFIFO()) return 'fifo';
    if (s.isFile()) return 'file';
    return 'other';
  } catch {
    return 'closed';
  }
}

fs.appendFileSync(
  cfg.argvLog,
  `${JSON.stringify({
    argv: process.argv.slice(2),
    stdin: stdinKind(),
    pid: process.pid,
    env: {
      disableNonessential: process.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC ?? null,
      netLog: Boolean(process.env.CREWLOAD_NET_LOG),
    },
    // The whole environment this process was started with, keys and values (a stand-in: nothing here is a secret). The tests that look for the
    // launch token read it too, so a token put into the environment of the server (every child inherits it) is found (N3b-1).
    environ: { ...process.env },
  })}\n`,
);

// The reader may close the pipe early (the product kills the child on an oversized answer).
process.stdout.on('error', () => process.exit(0));

function body() {
  if (cfg.fixture) return fs.readFileSync(cfg.fixture, 'utf8');
  return cfg.stdout ?? '[]';
}

function bigAnswer() {
  const records = [];
  for (let i = 0; i < 12000; i += 1) {
    records.push({
      cwd: `/work/project-${i % 40}`,
      kind: 'interactive',
      name: `synthetic name ${i}`,
      pid: 5000000 + i,
      sessionId: `b-${i}`,
      startedAt: 1700000000000 + i,
      status: i % 2 === 0 ? 'busy' : 'idle',
    });
  }
  return JSON.stringify(records);
}

function finish(code) {
  process.exitCode = code;
}

function leakGuardOrExit(check) {
  if (!check()) process.exit(3);
}

switch (cfg.mode ?? 'print') {
  case 'print': {
    process.stdout.write(body());
    if (cfg.stderr) process.stderr.write(cfg.stderr);
    finish(cfg.exit ?? 0);
    break;
  }
  case 'big': {
    process.stdout.write(bigAnswer());
    finish(0);
    break;
  }
  case 'flood': {
    // 24 MiB of one VALID array of 1 KiB objects: without a ceiling the product would take it as an answer,
    // so only the ceiling of the product refuses it.
    const chunk = `{"pad":"${'x'.repeat(1000)}"},`;
    process.stdout.write('[');
    let left = 24 * 1024;
    const pump = () => {
      while (left > 0) {
        left -= 1;
        if (!process.stdout.write(chunk)) {
          process.stdout.once('drain', pump);
          return;
        }
      }
      process.stdout.write('{}]');
    };
    pump();
    break;
  }
  case 'selfkill': {
    process.kill(process.pid, 'SIGKILL');
    break;
  }
  case 'hang': {
    // Ignores SIGTERM; limits its own life so that no orphan stays after a failed test.
    process.on('SIGTERM', () => {});
    setTimeout(() => process.exit(0), 30000);
    break;
  }
  case 'gate': {
    // Holds the answer until the file `cfg.gate` exists (the test lets it go), then prints it; limits its own life like `hang`.
    const limit = setTimeout(() => process.exit(0), 30000);
    const wait = () => {
      if (!fs.existsSync(cfg.gate)) return void setTimeout(wait, 20);
      clearTimeout(limit);
      process.stdout.write(body());
      finish(0);
    };
    wait();
    break;
  }
  case 'leak-fetch': {
    process.stdout.write(body());
    leakGuardOrExit(() => globalThis.fetch.name === 'guardedFetch');
    await fetch('http://192.0.2.1/').catch(() => {});
    finish(cfg.exit ?? 0);
    break;
  }
  case 'leak-connect': {
    process.stdout.write(body());
    leakGuardOrExit(() => net.Socket.prototype.connect.name === 'guarded');
    try {
      net.connect(80, '192.0.2.1');
    } catch {
      // the guard threw before any socket existed
    }
    finish(cfg.exit ?? 0);
    break;
  }
  case 'leak-spawn': {
    process.stdout.write(body());
    leakGuardOrExit(() => childProcess.spawn.name === 'guarded');
    try {
      childProcess.spawn('curl', ['http://192.0.2.1/']);
    } catch {
      // the guard threw before any process existed
    }
    finish(cfg.exit ?? 0);
    break;
  }
  default: {
    process.stderr.write(`stub: unknown mode ${String(cfg.mode)}\n`);
    finish(4);
  }
}
