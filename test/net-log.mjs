// Format of the network guard log. The guard writes it, the tests read it.
// One module, two importers: a change of format breaks both sides at once.
export const LOG_ENV = 'CREWLOAD_NET_LOG';
export const ARMED = 'armed';
export const BLOCK = 'BLOCK';
export const ALLOW = 'ALLOW';

export function armedLine() {
  return `${ARMED} node ${process.version} pid ${process.pid}`;
}

export function blockLine(kind, target) {
  return `${BLOCK} ${kind} ${target}`;
}

// A call the guard let through: the one program the product may start, with exactly its argv.
export function allowLine(kind, target) {
  return `${ALLOW} ${kind} ${target}`;
}

/**
 * @param {string[]} lines
 * @param {string} prefix
 * @returns {{ kind: string, target: string }[]}
 */
function entries(lines, prefix) {
  return lines
    .filter((l) => l.startsWith(`${prefix} `))
    .map((l) => {
      const [, kind = '', ...rest] = l.split(' ');
      return { kind, target: rest.join(' ') };
    });
}

// Returns how many `armed` lines the log holds (and their pids, in order), every blocked
// attempt and every allowed call.
export function parseLog(text) {
  const lines = String(text).split('\n').filter((l) => l.length > 0);
  const armedLines = lines.filter((l) => l.startsWith(`${ARMED} `));
  const armedPids = armedLines.map((l) => Number(l.split(' ').pop()));
  return {
    armed: armedLines.length,
    armedPids,
    blocks: entries(lines, BLOCK),
    allows: entries(lines, ALLOW),
  };
}
