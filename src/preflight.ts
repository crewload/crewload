// The check of the runtime, as a pure function: the shim (src/bin.ts) hands it the two values it reads, the tests hand it any.
// It has no imports and reads nothing of the running program, so it parses and runs on a Node far older than the rest of the package.
export type RuntimeCheck = { ok: true } | { ok: false; text: string };

// The same major version as `engines.node` of package.json; a test keeps the two together.
const MIN_NODE = 22;

// Windows first: a person who updates Node on Windows must not meet a second refusal. A version that cannot be read is refused too.
export function checkRuntime(version: string, platform: string): RuntimeCheck {
  if (platform === 'win32') return { ok: false, text: 'Windows is not supported in this version. Use WSL (Windows Subsystem for Linux).' };
  if (!(parseInt(version, 10) >= MIN_NODE)) return { ok: false, text: `crewload needs Node.js ${MIN_NODE} or newer (you have ${version}). Update Node and run again.` };
  return { ok: true };
}
