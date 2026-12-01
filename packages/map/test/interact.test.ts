// S2 (the part a unit test can hold before a browser runs the scripts): the two scripts of the behaviour are the strings the stamp names, the window
// script keeps none of the code the card left behind, and neither script reaches out of the page. What they DO (hover, keys, touch, the window that
// stays) is the spec of the browser, e2e/map-behaviour.spec.ts.
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ART_JS, INTERACT_STAMP, WINDOW_JS } from '../src/interact.js';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('the two scripts of the behaviour are the strings of the stamp (S2)', () => {
  it('the stamp holds the hash of each script, so a hand edit of a string shows as a red test', () => {
    expect(INTERACT_STAMP.windowSha256).toBe(sha(WINDOW_JS));
    expect(INTERACT_STAMP.pictureSha256).toBe(sha(ART_JS));
  });

  it('each script compiles as one plain script and is one function called once', () => {
    for (const text of [WINDOW_JS, ART_JS]) {
      expect(() => new Script(text)).not.toThrow();
      expect(text.startsWith('(function(){')).toBe(true);
      expect(text.endsWith('})();')).toBe(true);
    }
  });
});

describe('the window script keeps none of the code the card left behind (S2)', () => {
  // The names of what lib.mjs of the mock keeps next to the window: the theme, the address, the drawer, the switch, the copy button, the quiet switch.
  const LEFT = ['curTheme', 'keep(', 'syncSwitch', 'uncard', 'card(', 'cl-qw', 'cl-drawer', 'data-copy', 'cl-switch', 'data-card', 'data-close', 'data-theme', 'URLSearchParams', 'location'];
  it.each(LEFT)('has no %s', (name) => {
    expect(WINDOW_JS).not.toContain(name);
  });

  it('Escape closes the windows and calls nothing else; a click on the document closes them too', () => {
    expect(WINDOW_JS).toContain("if(e.key==='Escape'){hide(true);}");
    expect(WINDOW_JS).toContain("D.addEventListener('click',function(){hide(true);});");
  });
});

describe('neither script reaches out of the page (S2)', () => {
  it.each([['window', WINDOW_JS], ['picture', ART_JS]] as const)('the %s script has no network, no storage, no cookie, no clock of the page', (_name, text) => {
    expect(text).not.toMatch(/fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|document\.cookie|navigator\./);
  });

  it('the only address in the picture script is the namespace of the SVG', () => {
    expect([...ART_JS.matchAll(/https?:\/\/[^'"\s]+/g)].map((m) => m[0])).toEqual(['http://www.w3.org/2000/svg']);
    expect(WINDOW_JS).not.toMatch(/https?:/);
  });
});
