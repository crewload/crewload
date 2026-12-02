// K7: the sheets of the kit, cut out of the page of the accepted mock: files with a recorded hash and recorded cuts. The resets hold
// what the screens read and nothing of a component; the styles hold the components and nothing of the mock-up notice. Neither holds
// the picture or anything of the outside world.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const STYLES = join(dirname(fileURLToPath(import.meta.url)), '..', 'styles');
const text = readFileSync(join(STYLES, 'reset.css'), 'utf8');
const provenance = JSON.parse(readFileSync(join(STYLES, 'reset.PROVENANCE.json'), 'utf8')) as {
  source: { export: string; sha256: string; fileSha256: string };
  rewrite: { from: string; to: string }[];
  file: string;
  sha256: string;
};

describe('the resets of the page (K7)', () => {
  it('is the file the provenance describes: hash, two cuts', () => {
    expect(createHash('sha256').update(readFileSync(join(STYLES, 'reset.css'))).digest('hex')).toBe(provenance.sha256);
    expect(provenance.file).toBe('reset.css');
    expect(provenance.source.export).toBe('BASE_CSS');
    expect(provenance.source.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(provenance.rewrite).toHaveLength(2);
  });
  it('holds the resets the screens read, and nothing of the picture or of the page components', () => {
    for (const reset of ['*{box-sizing:border-box}', 'body{margin:0', 'h1,h2,h3,h4{margin:0', 'p{margin:0}', ':focus-visible{outline', 'a{color:var(--link-color)']) {
      expect(text, reset).toContain(reset);
    }
    expect(text).not.toMatch(/\.wa-btn|\.cl-|prefers-color-scheme|@import|url\(/);
  });
});

const base = readFileSync(join(STYLES, 'base.css'), 'utf8');
const baseProvenance = JSON.parse(readFileSync(join(STYLES, 'base.PROVENANCE.json'), 'utf8')) as typeof provenance;

describe('the styles of the components (K7)', () => {
  it('is the file the provenance describes: hash, the same export as the resets, four cuts', () => {
    expect(createHash('sha256').update(readFileSync(join(STYLES, 'base.css'))).digest('hex')).toBe(baseProvenance.sha256);
    expect(baseProvenance.file).toBe('base.css');
    expect(baseProvenance.source).toEqual(provenance.source);
    expect(baseProvenance.rewrite).toHaveLength(4);
  });
  it('holds the components of the screens, and nothing of the mock-up notice or the picture', () => {
    for (const rule of ['.wa-btn{', '.portal-card{', '.portal-banner{', '.tfu-badge{', '.header{', '.theme-switcher{', '.aeo-tabs{', '.portal-code-block{', '.ai-help__box{', '.cl-switch{', '.cl-table{', '.cl-lk{']) {
      expect(base, rule).toContain(rule);
    }
    expect(base).not.toMatch(/\.cl-show|\.cl-map|\.cl-artmap|prefers-color-scheme|@import|url\(/);
  });
});
