// Runs the TypeScript compiler of the repository and reads its diagnostics (shared by the type and isolation tests).
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO_DIR = join(MAP_DIR, '..', '..');
const TSC = join(REPO_DIR, 'node_modules', 'typescript', 'bin', 'tsc');

export interface Diagnostic {
  file: string;
  line: number;
  code: string;
  message: string;
}
export interface TscResult {
  status: number;
  output: string;
  diagnostics: Diagnostic[];
}

export function tsc(args: string[], cwd: string): TscResult {
  const run = spawnSync(process.execPath, [TSC, ...args, '--pretty', 'false'], { cwd, encoding: 'utf8' });
  const output = `${run.stdout}${run.stderr}`;
  const diagnostics: Diagnostic[] = [];
  for (const line of output.split('\n')) {
    const found = /^(.+?)\((\d+),\d+\): error (TS\d+): (.*)$/.exec(line);
    if (found) diagnostics.push({ file: found[1] ?? '', line: Number(found[2]), code: found[3] ?? '', message: found[4] ?? '' });
  }
  return { status: run.status ?? -1, output, diagnostics };
}

// A throwaway project: a copy of src/ plus the given files (path -> text), checked with the options of the real
// module tsconfig (DOM, no Node types). Returns the compiler result; the folder is removed at once.
export function checkCopy(files: Record<string, string>, include: string[] = ['src', 'extra']): TscResult {
  const dir = mkdtempSync(join(tmpdir(), 'crewload-map-'));
  try {
    cpSync(join(MAP_DIR, 'src'), join(dir, 'src'), { recursive: true });
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    const config = { extends: join(MAP_DIR, 'tsconfig.json'), compilerOptions: { noEmit: true }, include };
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
    return tsc(['-p', join(dir, 'tsconfig.json')], dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
