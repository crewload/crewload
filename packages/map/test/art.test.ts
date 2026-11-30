// S1 (the part a unit test can hold before a browser draws the map): the CSS of the picture is bound to the root of
// the picture, every variable it reads is defined, it carries no colour of its own, and it moves only when the
// reader allows motion. The pixels themselves are the snapshots of the stand (S1, S1d).
import { describe, expect, it } from 'vitest';
import { ART_CSS, ART_RULES, DARK, LIGHT, THEME_CSS } from '../src/art.js';
import { blockOf, declarations, withoutBlock } from './css-helper.js';

const MOTION = '@media (prefers-reduced-motion: no-preference)';

describe('the CSS of the picture is bound to the root of the picture (S1)', () => {
  it('sets light on the root and dark on the root that carries data-theme="dark"; nothing on the page', () => {
    expect(THEME_CSS).toBe(`.cl-artmap{${LIGHT}\n}\n.cl-artmap[data-theme="dark"]{${DARK}\n}\n`);
    expect(ART_CSS.includes(THEME_CSS)).toBe(true);
    expect(ART_CSS.endsWith(ART_RULES)).toBe(true);
  });

  it('reads no setting of the page: no :root, no html, no body, no colour-scheme query', () => {
    expect(ART_CSS).not.toMatch(/:root|prefers-color-scheme|(^|[\s,}])(html|body)\b/);
    expect(ART_CSS).not.toMatch(/\[data-theme="light"\]/);
  });

  it('has one media query: the one that allows motion', () => {
    const queries = [...ART_CSS.matchAll(/@media[^{]*/g)].map((m) => m[0].trim());
    expect(queries).toEqual([MOTION]);
  });
});

describe('every variable of the picture is defined (S1)', () => {
  const light = declarations(LIGHT);
  const dark = declarations(DARK);

  it('light defines the base, dark only overrides names that light defines', () => {
    expect(light.size).toBeGreaterThan(40);
    expect(dark.size).toBeGreaterThan(20);
    expect([...dark.keys()].filter((name) => !light.has(name))).toEqual([]);
  });

  it('each --cl-* name that a rule reads is defined in light', () => {
    const read = new Set([...ART_RULES.matchAll(/var\((--cl-[\w-]+)/g)].map((m) => m[1] ?? ''));
    expect(read.size).toBeGreaterThan(30);
    expect([...read].filter((name) => !light.has(name))).toEqual([]);
  });

  it('no variable is declared twice in one block', () => {
    for (const block of [LIGHT, DARK]) {
      const names = [...block.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1] ?? '');
      expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
    }
  });
});

describe('the CSS carries no colour of its own (S1)', () => {
  it('has no hex, rgb, hsl or lab literal: colour comes from tokens and color-mix', () => {
    expect(ART_CSS).not.toMatch(/#[0-9a-fA-F]{3,8}(?![\w-])/);
    expect(ART_CSS).not.toMatch(/\b(rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(/);
  });

  it('has no address: nothing in it asks the outside world for anything', () => {
    expect(ART_CSS).not.toMatch(/https?:|\/\/|@import|url\((?!#)/);
  });
});

describe('the picture moves only when the reader allows motion (S2d, static half)', () => {
  const outside = withoutBlock(ART_CSS, MOTION);
  const inside = blockOf(ART_CSS, MOTION) ?? '';

  it('has a motion block, and outside it no animation and no transition', () => {
    expect(inside.length).toBeGreaterThan(100);
    expect(outside.replace(/@keyframes[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/g, '')).not.toMatch(/\b(animation|transition)[\w-]*\s*:/);
  });

  it('transitions name opacity and nothing else', () => {
    const transitions = [...inside.matchAll(/\btransition\s*:\s*([^;}]+)/g)].map((m) => m[1] ?? '');
    expect(transitions.length).toBeGreaterThan(0);
    for (const value of transitions) expect(value.trim().split(/\s+/)[0]).toBe('opacity');
  });

  it('every animation runs a keyframes block that exists and moves transform or opacity only', () => {
    const frames = new Map<string, string>();
    for (const m of ART_CSS.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) frames.set(m[1] ?? '', blockOf(ART_CSS, m[0]) ?? '');
    const used = [...inside.matchAll(/\banimation\s*:\s*([\w-]+)/g)].map((m) => m[1] ?? '');
    expect(used.length).toBeGreaterThan(3);
    for (const name of used) expect(frames.has(name)).toBe(true);
    for (const [name, body] of frames) {
      const properties = [...body.matchAll(/([\w-]+)\s*:/g)].map((m) => m[1] ?? '');
      expect(properties.length, name).toBeGreaterThan(0);
      for (const property of properties) expect(['transform', 'opacity'], `${name}: ${property}`).toContain(property);
    }
  });
});

describe('the scan is not blind (control)', () => {
  it('finds a block, a variable and a motion rule planted in a sample', () => {
    const sample = `a{--cl-x: 1; --cl-y:2}\n${MOTION}{.x{animation:spin 1s}}\n.y{animation:spin 1s}`;
    expect([...declarations('--cl-x: 1; --cl-y:2').keys()]).toEqual(['--cl-x', '--cl-y']);
    expect(blockOf(sample, MOTION)).toBe('.x{animation:spin 1s}');
    expect(withoutBlock(sample, MOTION)).toContain('.y{animation');
    expect(withoutBlock(sample, MOTION)).not.toContain('.x{animation');
  });
});
