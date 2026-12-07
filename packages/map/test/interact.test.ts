// S2 (the part a unit test can hold before a browser runs the scripts): the two scripts of the behaviour are the strings the stamp names, the window
// script keeps none of the code the card left behind, and neither script reaches out of the page. What they DO (hover, keys, touch, the window that
// stays) is the spec of the browser, e2e/map-behaviour.spec.ts.
import { createHash } from 'node:crypto';
import { createContext, Script } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ART_JS, INTERACT_STAMP, WINDOW_JS } from '../src/interact.js';
import { joinTip } from '../src/tip.js';

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

describe('the two scripts of the behaviour are the strings of the stamp (S2)', () => {
  it('the stamp holds the hash of each script, so a hand edit of a string shows as a red test', () => {
    expect(INTERACT_STAMP.windowSha256).toBe(sha(WINDOW_JS));
    expect(INTERACT_STAMP.pictureSha256).toBe(sha(ART_JS));
  });

  // The picture is the script of the mock but for six edits (E4 to E9, the stamp names all six): the press of Escape that closes the tip stops there and does not go on to the document,
  // where the window script would close the window on the same press (N4-01); and the svg of the picture is taken out of the order of Tab (Q-3). The other listener of Escape in the picture
  // (on the document) is the mock's own.
  it('the Escape key of the picture stops at the tip it closes (E4), and the document listener of the picture is untouched', () => {
    expect(ART_JS.split("if(!tip.hidden){e.stopPropagation();hideTip();return;}")).toHaveLength(2);
    expect(ART_JS).not.toContain("if(!tip.hidden){hideTip();return;}");
    expect(ART_JS).toContain("if(e.key==='Escape'&&!tip.hidden&&!map.contains(D.activeElement))hideTip();");
    expect(INTERACT_STAMP.edited).toContain('E4');
    expect(INTERACT_STAMP.pictureMockSha256).not.toBe(INTERACT_STAMP.pictureSha256);
  });

  // E5 (Q-3 of N4): an svg that listens to focusin is a stop of Tab in Chromium, so the first stop of Tab was the picture itself, not the first branch. The script takes every svg of the
  // picture out of the order of Tab, once, at the top of the loop over the svgs, before any listener is put on it; the leaves and hubs keep the roving tabindex of the mock.
  it('the svg of the picture is taken out of the order of Tab once, at the top of the loop over the svgs (E5)', () => {
    const loop = "svgs.forEach(function(svg){svg.setAttribute('tabindex','-1');\n";
    expect(ART_JS.split(loop)).toHaveLength(2);
    expect(ART_JS.split("svg.setAttribute('tabindex','-1')")).toHaveLength(2);
    expect(ART_JS).toContain("svgs.forEach(function(svg){svg.setAttribute('tabindex','-1');\n    svg.addEventListener('pointermove'");
    expect(INTERACT_STAMP.edited).toContain('E5');
    expect(INTERACT_STAMP.carried).toContain('(E4, E5, E6, E7, E8, E9)');
  });

  // E6 (Q-4 of N4): on the zoomed compact picture the second Escape gave the whole map back and then moved the focus to the node of the branch, whose focusin zoomed the picture in again
  // and showed the tip of the branch. The script now gives the focus first, while the picture is still zoomed on that branch (the focusin takes the ordinary way), then zooms out, drops the
  // pending tip and hides the tip the focus has shown.
  it('the second Escape on the zoomed compact picture gives the focus to the node first, then zooms out and leaves no tip (E6)', () => {
    const now = "if(compact(svg)&&S.zoom){var h=br.querySelector('.hubb');rove(br,h);h.focus();zoom(svg,null);S.pend=null;hideTip();}";
    expect(ART_JS.split(now)).toHaveLength(2);
    expect(ART_JS).not.toContain("S.zoom){zoom(svg,null);var h=br.querySelector('.hubb')");
    expect(INTERACT_STAMP.edited).toContain('E6');
  });

  // E7 (Q-6 of N4): a node below a small leaf names the `data-lf` of its parent in `data-up`; the lit path walks that chain up to the small leaf, so the thread of every node on the way
  // to the leaf lights. A node with no `data-up` (a leaf, a small leaf, any node of a tree of four levels) lights what it lit before: its own thread and the thread of its leaf.
  it('the lit path follows data-up through every level below a small leaf, and with no data-up it is the old rule (E7)', () => {
    const now = "for(var u=[],q=lf,x;q&&(x=q.getAttribute('data-up'));q=br.querySelector('.lf[data-lf=\"'+x+'\"]'))u.push(x);arr(br.querySelectorAll('.twg')).forEach(function(t){var d=t.getAttribute('data-l');if(d===l||(p&&d===p)||u.indexOf(d)>=0)t.classList.add('on');});";
    expect(ART_JS.split(now)).toHaveLength(2);
    expect(ART_JS).not.toContain("if(d===l||(p&&d===p))t.classList.add('on');");
    expect(INTERACT_STAMP.edited).toContain('E7');
    expect(INTERACT_STAMP.edited).toContain('with no data-up it is the old rule');
  });

  // E8 (D9 of N3): the page swaps the map when the data change and starts the new one; a second run of a script, or a call of the starter it
  // leaves on the window, puts no second listener on the document or the window. Here the page is a stub that only counts: no map is on it, so the
  // listeners of the maps themselves are the spec of the browser (e2e/map-restart.spec.ts); the stub holds the listeners of the script itself.
  it('a second run of each script adds no listener to the document or the window, and both leave their starter on the window (E8)', () => {
    const counts = { document: 0, window: 0 };
    const document = { querySelectorAll: () => [], querySelector: () => null, addEventListener: () => { counts.document += 1; } };
    const window: { addEventListener: () => void; matchMedia: () => { matches: boolean }; crewloadMap?: Record<string, unknown> } = {
      addEventListener: () => { counts.window += 1; },
      matchMedia: () => ({ matches: false }),
    };
    const page = createContext({ document, window });
    const runBoth = (): void => {
      new Script(WINDOW_JS).runInContext(page);
      new Script(ART_JS).runInContext(page);
    };
    runBoth();
    const afterLoad = { ...counts };
    runBoth();
    runBoth();
    expect(counts, 'the listeners after two more runs are the ones of the load').toEqual(afterLoad);
    expect(typeof window.crewloadMap?.window, 'the window script leaves its starter').toBe('function');
    expect(typeof window.crewloadMap?.picture, 'the picture script leaves its starter').toBe('function');
    expect(INTERACT_STAMP.edited).toContain('E8');
  });

  // E9 (Q-5 of N3): the tip splits `data-tip` at `|` first and then decodes `%25` and `%7C` of each part once, so a name that holds `|` shows
  // whole. The line of the script is run as it stands, on the value `joinTip` writes, so the copy in the script and the module cannot drift apart.
  it('the tip splits data-tip at | first, then decodes each part once, and gives back what joinTip wrote (E9)', () => {
    const now = "var t=(el.getAttribute('data-tip')||'').split('|').map(function(p){return p.replace(/%(25|7C)/g,function(m){return m==='%25'?'%':'|';});})";
    expect(ART_JS.split(now)).toHaveLength(2);
    expect(ART_JS).not.toContain("(el.getAttribute('data-tip')||'').split('|'),s=");
    // The set of tip.test.ts.
    for (const parts of [['a|Working|zzz'], ['x%7Cy', '%257C', '%', '|', ''], ['a', '', 'b']]) {
      const el = { getAttribute: (name: string) => (name === 'data-tip' ? joinTip(parts) : null) };
      const read = new Script(`${now};t`).runInContext(createContext({ el })) as string[];
      expect([...read], JSON.stringify(parts)).toEqual(parts);
    }
    expect(INTERACT_STAMP.edited).toContain('E9');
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
