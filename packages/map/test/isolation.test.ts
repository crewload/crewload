// S6a and S6a2: the module is plain browser TypeScript. It has no Node types, no Node module, no way to reach the network.
import { builtinModules } from 'node:module';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCopy, MAP_DIR, tsc } from './tsc-helper.js';

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? files(join(dir, name)) : [join(dir, name)]));

// The patterns the source must never hold. `scan` is exported to the control below: each pattern finds its own example.
const FORBIDDEN: [string, RegExp, string][] = [
  ['a triple-slash reference', /\/\/\/\s*<reference\s+(types|path)/, '/// <reference types="node" />'],
  ['a Node builtin module', new RegExp(`(?:from|import|require\\()\\s*['"](?:node:)?(?:${builtinModules.filter((m) => !m.startsWith('_')).join('|')})(?:/[\\w/]+)?['"]`), "import fs from 'node:fs';"],
  ['a network call', /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/, 'await fetch(url);'],
  ['an absolute address', /https?:\/\/(?!www\.w3\.org\/(2000\/svg|1999\/xhtml))/, "const u = 'https://example.com/x';"],
  ['a Node global', /\b(process\.|Buffer\b|__dirname|__filename)/, 'const e = process.env.X;'],
];
export const scan = (text: string): string[] => FORBIDDEN.filter(([, re]) => re.test(text)).map(([name]) => name);

describe('the module stays plain browser code (S6a, S6a2)', () => {
  it('compiles with the DOM library and no Node types (S6a)', () => {
    const result = tsc(['-p', join(MAP_DIR, 'tsconfig.json'), '--noEmit'], MAP_DIR);
    expect(result.output.trim()).toBe('');
    expect(result.status).toBe(0);
  });

  const samples: [string, string, string][] = [
    ['a Node global', 'export const home = process.env.HOME;\n', 'TS2591'],
    ['a Node builtin module', "import { readFileSync } from 'node:fs';\nexport const f = readFileSync;\n", 'TS2591'],
    ['the Buffer of Node', 'export const b = Buffer.from("x");\n', 'TS2591'],
    ['require', 'export const r = require("node:path");\n', 'TS2591'],
  ];
  for (const [title, text, code] of samples) {
    it(`fails to compile when the source uses ${title} (S6a)`, () => {
      const result = checkCopy({ 'src/planted.ts': text });
      expect(result.status).not.toBe(0);
      expect(result.diagnostics.map((d) => d.code)).toContain(code);
    });
  }

  it('has no reference directive, builtin, network call or absolute address in src/ (S6a2)', () => {
    const sources = files(join(MAP_DIR, 'src')).filter((f) => f.endsWith('.ts'));
    expect(sources.length).toBeGreaterThanOrEqual(3);
    for (const file of sources) expect({ file, found: scan(readFileSync(file, 'utf8')) }).toEqual({ file, found: [] });
  });

  it('control: each pattern finds its own example, and the allowed namespaces pass', () => {
    for (const [name, , example] of FORBIDDEN) expect(scan(example)).toContain(name);
    expect(scan('const svg = "http://www.w3.org/2000/svg";')).toEqual([]);
    expect(scan('const html = "http://www.w3.org/1999/xhtml";')).toEqual([]);
  });

  it('has no require( in the built dist/ (S6a2)', () => {
    const dist = join(MAP_DIR, 'dist');
    expect(existsSync(dist), 'run `npm run build:map` first').toBe(true);
    const built = files(dist).filter((f) => f.endsWith('.js'));
    expect(built.length).toBeGreaterThanOrEqual(3);
    for (const file of built) expect({ file, require: /\brequire\(/.test(readFileSync(file, 'utf8')) }).toEqual({ file, require: false });
  });
});
