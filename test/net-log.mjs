// Format of the network guard log. The guard writes it, the tests read it.
// One module, two importers: a change of format breaks both sides at once.
export const LOG_ENV = 'CREWLOAD_NET_LOG';
export const ARMED = 'armed';
export const BLOCK = 'BLOCK';

export function armedLine() {
  return `${ARMED} node ${process.version} pid ${process.pid}`;
}

export function blockLine(kind, target) {
  return `${BLOCK} ${kind} ${target}`;
}

// Returns how many `armed` lines the log holds and every blocked attempt.
export function parseLog(text) {
  const lines = String(text).split('\n').filter((l) => l.length > 0);
  const armed = lines.filter((l) => l.startsWith(`${ARMED} `)).length;
  const blocks = lines
    .filter((l) => l.startsWith(`${BLOCK} `))
    .map((l) => {
      const [, kind = '', ...rest] = l.split(' ');
      return { kind, target: rest.join(' ') };
    });
  return { armed, blocks };
}
