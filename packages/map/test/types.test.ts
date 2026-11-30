// S3 and S8h: the type tests compile, and every guarded line fails for the named field and for nothing else.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkCopy, MAP_DIR, tsc } from './tsc-helper.js';

const TYPETEST = join(MAP_DIR, 'test', 'types.typetest.ts');

describe('the types of the map (S3, S8h)', () => {
  it('compile with the directives in place: every guard is used and every pin holds', () => {
    const result = tsc(['-p', join(MAP_DIR, 'tsconfig.test.json')], MAP_DIR);
    expect(result.output.trim()).toBe('');
    expect(result.status).toBe(0);
  });

  it('without the directives each guarded line fails once, with TS2353, naming its field', () => {
    const lines = readFileSync(TYPETEST, 'utf8').split('\n');
    const guarded: { line: number; field: string }[] = [];
    const kept: string[] = [];
    for (const text of lines) {
      const directive = /@ts-expect-error -- field: (\w+)/.exec(text);
      if (directive) guarded.push({ line: kept.length + 1, field: directive[1] ?? '' });
      else kept.push(text);
    }
    expect(guarded.length).toBeGreaterThanOrEqual(10);
    const result = checkCopy({ 'extra/types.typetest.ts': kept.join('\n') });
    expect(result.status).not.toBe(0);
    const found = result.diagnostics.map((d) => ({ line: d.line, code: d.code, message: d.message }));
    expect(found.map((d) => d.line)).toEqual(guarded.map((g) => g.line));
    guarded.forEach((g, index) => {
      expect(found[index]?.code).toBe('TS2353');
      expect(found[index]?.message).toContain(`'${g.field}'`);
    });
  });
});
