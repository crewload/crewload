// The witness of `listen` (card N3b, design §5.6): preloaded with `--import` after the network guard, it writes one line
// `listen <host> <port>` per call of `net.Server.prototype.listen` into the file of CREWLOAD_TEST_LISTEN_LOG, then lets the
// call go on. It watches and changes nothing of the product; a test reads the file after the run.
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';

const log = process.env.CREWLOAD_TEST_LISTEN_LOG;
const listen = net.Server.prototype.listen;

net.Server.prototype.listen = function witnessed(...args) {
  const [first, second] = args;
  const port = typeof first === 'object' && first !== null ? first.port : first;
  const host = typeof first === 'object' && first !== null ? first.host : typeof second === 'string' ? second : undefined;
  if (log) appendFileSync(log, `listen ${String(host)} ${String(port)}\n`);
  return listen.apply(this, args);
};
syncBuiltinESMExports();
