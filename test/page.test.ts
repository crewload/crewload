import { basename } from 'node:path';
import { describe, expect, it } from 'vitest';
import { icon, renderMap } from '#map';
import { FONT_FILES } from '../scripts/check-pack.mjs';
import { renderCard, renderPage, renderSource, renderSummary } from '../src/panel.js';
import { ASSETS } from '../src/server.js';
import type { SourceReason } from '../src/sources/claude.js';
import { STRINGS } from '../src/strings.js';
import { CARD_CSS } from '../src/session-card.js';
import { buildLegend, buildModel, leafKeys } from '../src/view.js';
import type { Row, Snapshot } from '../src/watch.js';
import { readPackage } from './helpers.js';

// The page of this machine as the text the server gives (card N3, slice c, second part B2: C6 and C8 of the test design). What the page looks
// like is the business of the e2e specs; here the order of its parts and the table of its addresses are read in the text, where the browser
// would only show a page that happens to work.
const rows: Row[] = [
  { id: 's1', state: 'waiting', project: 'api' },
  { id: 's2', state: 'working', project: 'web' },
];
const snapshot: Snapshot = { sessions: rows, waiting: rows.filter((r) => r.state === 'waiting') };

// The specifier is a variable: a literal that does not resolve fails the load of the whole file (the same as C7 in view.test.ts).
const SHEETS = '#kit/sheets';
const sheets = (): Promise<Record<'FONTS_CSS' | 'TOKENS_CSS' | 'RESET_CSS' | 'BASE_CSS' | 'THEME_JS', string>> => import(/* @vite-ignore */ SHEETS);

describe('C6 the parts of the page stand in the order of the stand that passed the mock (D8)', () => {
  it('the theme script, then the sheets: fonts, tokens, reset, base, the CSS of the map, and last the rules of the drawer (N6a, decision Q-2 D1)', async () => {
    const { FONTS_CSS, TOKENS_CSS, RESET_CSS, BASE_CSS, THEME_JS } = await sheets();
    const html = renderPage(snapshot, 4760);
    const map = renderMap(buildModel(snapshot), { theme: 'light' });
    // Each part is looked up as its whole text, taken from the file of the kit or from the module, not from a marker of ours.
    const at = (name: string, text: string): number => {
      // An import that is not there is `undefined`, and the page holds the word "undefined" in its script: a part must be a text first.
      expect(typeof text === 'string' && text.length > 0, `${name} is a text`).toBe(true);
      const found = html.indexOf(text);
      expect(found, `${name} is in the page`).toBeGreaterThan(-1);
      return found;
    };
    const order = [at('THEME_JS', THEME_JS), at('FONTS_CSS', FONTS_CSS), at('TOKENS_CSS', TOKENS_CSS), at('RESET_CSS', RESET_CSS), at('BASE_CSS', BASE_CSS), at('the CSS of the map', map.css), at('the CSS of the drawer', CARD_CSS)];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });
  it('the focus ring of reset.css stands before the CSS of the map, or the ring of the mock returns on the branches (Н4-27)', async () => {
    const { RESET_CSS } = await sheets();
    const ring = RESET_CSS.indexOf(':focus-visible');
    expect(ring).toBeGreaterThan(-1);
    const html = renderPage(snapshot, 4760);
    expect(html.indexOf(':focus-visible')).toBe(html.indexOf(RESET_CSS) + ring);
    expect(html.indexOf(renderMap(buildModel(snapshot), { theme: 'light' }).css)).toBeGreaterThan(html.indexOf(RESET_CSS));
  });
  it('the map comes after the sheets, its two scripts after it (the window first, then the picture), and the panel keeps its place', () => {
    const html = renderPage(snapshot, 4760);
    const map = renderMap(buildModel(snapshot), { theme: 'light', legend: buildLegend(snapshot) });
    const picture = html.indexOf(map.html);
    expect(picture).toBeGreaterThan(html.indexOf('</style>'));
    const win = html.indexOf(`<script>${map.js.window}</script>`);
    const art = html.indexOf(`<script>${map.js.picture}</script>`);
    expect(win).toBeGreaterThan(picture);
    expect(art).toBeGreaterThan(win);
    // L5: the script that gives the map the theme of <html> is the first one after the map, before its two scripts.
    const sync = html.indexOf('<script>(() => {\n  const root = document.documentElement;');
    expect(sync).toBeGreaterThan(picture);
    expect(html.indexOf('<script>', picture)).toBe(sync);
    expect(html.match(/new MutationObserver\(/g)).toHaveLength(1);
    expect(html.match(/<div id="wf">/g)).toHaveLength(1);
    expect(html.match(/new EventSource\(/g)).toHaveLength(1);
  });
  it('draws the map of an empty machine too: the core and no branch', () => {
    const html = renderPage({ sessions: [], waiting: [] }, 4760);
    expect(html).toContain('cl-artmap');
    expect(html).toContain('<div id="wf"></div>');
  });
});

describe('C8 the table of addresses of the server is the list of the package, and every url() of the page is in the table', () => {
  it('has one address for each file of check-pack and no other, each the file `dist/` holds', () => {
    // Both lists are literals: the table in src/server.ts and FONT_FILES in scripts/check-pack.mjs. A face added to one and not to the other fails here.
    expect(Object.keys(ASSETS).sort()).toEqual(FONT_FILES.map((file) => `/${basename(file)}`).sort());
    expect(Object.values(ASSETS).map((asset) => `dist/${asset.file}`).sort()).toEqual([...FONT_FILES].sort());
  });
  it('types the faces as fonts and the licence as text', () => {
    for (const [address, asset] of Object.entries(ASSETS)) {
      expect(asset.type, address).toBe(address.endsWith('.woff2') ? 'font/woff2' : 'text/plain; charset=utf-8');
    }
  });
  it('every url() of the sheets of the page leads, from `/` and from `/waiting` alike, to an address of the table', async () => {
    const html = renderPage(snapshot, 4760);
    const urls = [...html.matchAll(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/g)].map((m) => m[2]!).filter((u) => !u.startsWith('data:') && !u.startsWith('#'));
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      for (const from of ['http://127.0.0.1:4760/', 'http://127.0.0.1:4760/waiting']) {
        expect(Object.keys(ASSETS), `${url} from ${from}`).toContain(new URL(url, from).pathname);
      }
    }
  });
});

// The header of the page (card N3, slice c, second part B2b): the one place where a person reads which port this machine answers on, and the
// one line that says what Crewload does not do. The port is the one the server was bound to, given to the page; the page holds no number of its own.
const header = (html: string): string => /<header class="header">.*?<\/header>/s.exec(html)?.[0] ?? '';

describe('H the header names the port it is given and says what Crewload itself sends', () => {
  it('H1 prints the port of the argument and no other address with a port, for the first, a middle and the last port of the range', () => {
    expect(STRINGS.headerWhere, 'the table of words holds the line of the header').toBeTypeOf('string');
    for (const port of [4760, 4763, 4770]) {
      const html = renderPage(snapshot, port);
      expect(header(html)).toContain(`<span class="cl-where">${STRINGS.headerWhere} · 127.0.0.1:${port}</span>`);
      expect(html.match(/127\.0\.0\.1:\d+/g), `port ${port}`).toEqual([`127.0.0.1:${port}`]);
    }
  });
  it('H2 stands once, before the map and the panel, with the wordmark, the quiet line, and the tip that the quiet line points at by its id', () => {
    for (const shown of [snapshot, { sessions: [], waiting: [] }]) {
      const html = renderPage(shown, 4761);
      expect(html.match(/<header /g)).toHaveLength(1);
      expect(html.indexOf('<header class="header">')).toBeGreaterThan(html.indexOf('<body'));
      expect(html.indexOf('</header>')).toBeLessThan(html.indexOf('<main class="cl-shell">'));
      const head = header(html);
      expect(head).toContain('<span class="cl-wordmark">Crewload</span>');
      expect(head).toContain(`<button type="button" class="cl-quiet" aria-describedby="tip-local">${STRINGS.headerQuiet}</button>`);
      expect(head).toContain(`<span role="tooltip" id="tip-local" class="cl-tip">${STRINGS.headerTip}</span>`);
      expect(html.match(/id="tip-local"/g)).toHaveLength(1);
      expect(head).toContain('data-theme-switch');
    }
  });
  it('H3 keeps the tip to what this card shows: no sentence about spend (the founder took it out, 06.12), no word about Codex or money', () => {
    const head = header(renderPage(snapshot, 4760));
    expect(head).not.toContain('Spend is an estimate');
    for (const word of ['Codex', '$', 'API prices', 'bill']) expect(head, word).not.toContain(word);
    expect(STRINGS.headerTip).toContain('Crewload itself sends nothing over the network');
    expect(STRINGS.headerQuiet).toBe('Local only · sends nothing · no telemetry');
  });
  it('H4 names the session logs and what is taken from them, and says what Crewload itself sends: variant A of the founder, 09.12 (AL-02; the logs: 08.12, card N6a, Q-1 p.6), byte for byte', () => {
    expect(STRINGS.headerTip).toBe('Crewload listens only on 127.0.0.1. It reads <code>claude agents --json</code> and, from Claude Code’s session logs in <code>~/.claude/projects</code>, takes only token counts and the times of file edits — never the conversation. Crewload itself sends nothing over the network; there is no account and no telemetry.');
  });
});

// The banner of a source that failed (card N3, slice c, third part B: PG-4 and PG-5 of the test design, decision F1-A of the founder). The words
// are the founder's, byte for byte (`Q-1-decision.md` F1-A, and the card, "Решения founder", for `stopped`), so they stand here as literals: a
// change of `strings.ts` that this list does not repeat is a red test. The banner lives in its own place above the map, as in the mock
// `n1-agent-map--source-error-claude.html`, not in the panel: it is there when no session is known at all.
const TITLE = '<code>claude agents</code> didn’t answer';
const BUGS = (readPackage() as unknown as { bugs: { url: string } }).bugs.url;
const REPORT = `<a href="${BUGS}">Report this</a>`;
const WORDS: Record<SourceReason, string> = {
  'not-found': 'Crewload can’t find the <code>claude</code> command on this machine. Install Claude Code or add it to your PATH, then reload.',
  timeout: '<code>claude agents --json</code> didn’t answer within 5 seconds. Crewload tries again every 10 seconds.',
  'version-too-old': 'Crewload reads Claude Code sessions with <code>claude agents --json</code>. This Claude Code doesn’t have that command yet — update it with <code>claude update</code>, then reload.',
  'bad-output': `Claude Code answered in a format Crewload doesn’t understand — it may have changed. ${REPORT}`,
  stopped: '<code>claude agents --json</code> stopped before it finished. Crewload tries again every 10 seconds.',
};
// The class attribute of the banner, not the bare class: the sheets of the page name `.portal-banner--error` too.
const ERROR = 'class="portal-banner portal-banner--error"';
const RELOAD = '<div class="portal-banner__action"><button type="button" class="wa-btn wa-btn--wrap wa-btn--neutral-outline wa-btn--sm" data-reload><span class="wa-btn__content">Reload</span></button></div>';
// The place of the banner: from its opening tag to the end of the first column, where the map begins.
const place = (html: string): string => {
  const at = html.indexOf('<div id="src">');
  expect(at, 'the page has the place of the banner').toBeGreaterThan(-1);
  return html.slice(at, html.indexOf('</div>', html.indexOf('<div class="cl-side')));
};
const failed = (source: SourceReason, shown: Snapshot = snapshot): Snapshot => ({ ...shown, source });

describe('S the banner of a source that failed: its own words for each reason, above the map, with "Reload"', () => {
  it('S1 has, for each of the five reasons, the one error banner with the title of the mock and the description of the founder', () => {
    for (const reason of Object.keys(WORDS) as SourceReason[]) {
      const html = renderPage(failed(reason), 4760);
      expect(html.split(ERROR), reason).toHaveLength(2);
      expect(html, reason).toContain(`<div class="portal-banner__message">${TITLE}</div><div class="portal-banner__description">${WORDS[reason]}</div>${RELOAD}`);
      // Every other reason's own words are absent: the page never names a wrong cause.
      for (const other of Object.keys(WORDS) as SourceReason[]) if (other !== reason) expect(html, `${reason} without ${other}`).not.toContain(WORDS[other]);
    }
  });
  it('S2 stands in its own place in the column of the map, before the map, also when no session is known', () => {
    for (const shown of [snapshot, { sessions: [], waiting: [] }]) {
      const html = renderPage(failed('not-found', shown), 4760);
      const map = renderMap(buildModel(shown), { theme: 'light', legend: buildLegend(shown) });
      const inner = shown.sessions.length > 0 ? `<section class="portal-card" aria-label="Agent map">${renderSummary(shown)}${map.html}</section>` : renderCard(shown).html;
      expect(inner).toContain(map.html);
      expect(html).toContain(`<main class="cl-shell"><div><div id="src">${renderSource(failed('not-found', shown))}</div><div id="card" data-key="${renderCard(shown).key}">${inner}</div></div>`);
      expect(place(html)).toContain(ERROR);
      expect(html.indexOf(ERROR)).toBeLessThan(html.indexOf(map.html));
    }
  });
  it('S3 is gone, and its place is empty, when the source answered', () => {
    const html = renderPage(snapshot, 4760);
    expect(html).toContain('<div id="src"></div>');
    expect(html).not.toContain(ERROR);
    expect(renderSource(snapshot)).toBe('');
  });
  it('S4 links "Report this" to the issue form of package.json with a plain link the theme script does not rewrite, only for a bad output', () => {
    expect(BUGS).toBe('https://github.com/crewload/crewload/issues');
    expect(renderSource(failed('bad-output'))).toContain(REPORT);
    expect(renderSource(failed('bad-output'))).not.toContain('data-keep');
    for (const reason of ['not-found', 'timeout', 'version-too-old', 'stopped'] as const) expect(renderSource(failed(reason)), reason).not.toContain('Report this');
  });
  it('S5 asks "Report this" above the map for a session in a state Crewload does not know, with no banner when the source answered', () => {
    const odd: Snapshot = { sessions: [{ id: 's9', state: 'unknown' }], waiting: [] };
    const html = renderPage(odd, 4760);
    expect(place(html)).toContain(REPORT);
    expect(html).not.toContain('class="portal-banner');
    expect(renderSource(snapshot)).not.toContain('Report this');
  });
  it('S6 keeps the words in the one table: the title, the five descriptions, the link and the button', () => {
    expect(STRINGS.sourceTitle).toBe(TITLE);
    expect(STRINGS.reportThis).toBe('Report this');
    expect(STRINGS.reload).toBe('Reload');
    for (const reason of ['not-found', 'timeout', 'version-too-old', 'stopped'] as const) expect(STRINGS.sourceBody[reason]).toBe(WORDS[reason]);
    expect(`${STRINGS.sourceBody['bad-output']} ${REPORT}`).toBe(WORDS['bad-output']);
  });
});

// Slice c, part B2c: the card of the map with its line of sums and its legend (the mock's `sumline()` and `legendNpm()`; F2-A of the founder, 03.12:
// no spend, no Codex, "idle" in the legend; the sentence of the fold, 06.12). The words are written out here, not read from `strings.ts`: a word that
// changes in the table must change here too, in the sight of a reviewer.
const many = (counts: Partial<Record<Row['state'], number>>, project = 'web'): Row[] =>
  Object.entries(counts).flatMap(([state, n]) => Array.from({ length: n }, (_, i) => ({ id: `${state}-${project}-${i}`, state: state as Row['state'], project })));
const snap = (list: Row[]): Snapshot => ({ sessions: list, waiting: list.filter((r) => r.state === 'waiting') });
const badges = (html: string): string[] => [...html.matchAll(/<span class="tfu-badge" data-tone="(\w+)">(.*?)<\/span>/g)].map((m) => `${m[1]}|${m[2]}`);

describe('SL the line of sums: all the sessions, then working, waiting and failed when there are any, with the mark of the map', () => {
  it('each count is the count of the snapshot, in the order and the tones of the mock, the mark of the state before it', () => {
    const html = renderSummary(snap([...many({ working: 3, waiting: 2, failed: 1, done: 1, idle: 1 }), { id: 'u', state: 'unknown', project: 'api' }]));
    expect(html.startsWith('<div class="cl-sumline" aria-label="Summary">')).toBe(true);
    expect(badges(html)).toEqual([
      'neutral|9 sessions',
      `ok|${icon('working')}3 working`,
      `warn|${icon('waiting')}2 waiting for you`,
      `fail|${icon('failed')}1 exited with an error`,
    ]);
  });
  it('a stuck session is counted under "spending, no edits", with the tone fail and the mark of `burning`, after waiting and before failed, not under working (N6a)', () => {
    const list = [...many({ working: 3, waiting: 1, failed: 1 })];
    list[0] = { ...list[0]!, stuck: true };
    expect(badges(renderSummary(snap(list)))).toEqual([
      'neutral|5 sessions',
      `ok|${icon('working')}2 working`,
      `warn|${icon('waiting')}1 waiting for you`,
      `fail|${icon('burning')}1 spending, no edits`,
      `fail|${icon('failed')}1 exited with an error`,
    ]);
  });
  it('one session is "1 session", and a state with no session has no badge', () => {
    expect(badges(renderSummary(snap(many({ waiting: 1 }))))).toEqual(['neutral|1 session', `warn|${icon('waiting')}1 waiting for you`]);
  });
  it('no session, no line: the empty page of the mock has neither the line nor the legend', () => {
    const page = renderPage(snap([]), 4760);
    expect(renderSummary(snap([]))).toBe('');
    expect(page).not.toContain('class="cl-sumline');
    expect(page).not.toContain('class="cl-legend');
  });
});

describe('LG the legend of the page: the states of this version and the one kind of agent, inside the map', () => {
  const page = renderPage(snap(many({ working: 2, done: 1 })), 4760);
  const legend = page.slice(page.indexOf('<div class="cl-legend"'), page.indexOf('</section>'));
  it('the words of the mock without spend and Codex, "spending, no edits" always (N6a), "idle" after "done", then the two threads', () => {
    const spans = [...legend.matchAll(/<span>(?:<svg[^]*?<\/svg>)(.*?)<\/span>/g)].map((m) => m[1]);
    expect(spans).toEqual(['working', 'waiting for you', 'spending, no edits', 'exited with an error', 'done', 'idle', 'Claude Code', 'thicker thread — more active sessions: 1 · 2 · 3–4 · 5+', 'beaded thread — nothing running']);
    expect(legend).toContain('aria-label="Legend"');
  });
  // U15 (card N6a): `$` is the glyph of the mark of the label, so it may stand only inside a picture hidden from the reader; "spending" only as the
  // word of the label; no Codex, no money of a day, no "≈" (the KEPT mutant n3-spend-badge puts a badge of dollars in the line of sums).
  it('U15 says no money and no Codex in the legend and the line of sums, with a stuck session on the map and without one', () => {
    const withStuck = renderPage(snap([...many({ working: 1 }), { id: 'z', state: 'working', project: 'web', stuck: true }]), 4760);
    for (const shown of [page, withStuck]) {
      const legendOf = shown.slice(shown.indexOf('<div class="cl-legend"'), shown.indexOf('</section>'));
      const sums = shown.slice(shown.indexOf('<div class="cl-sumline"'), shown.indexOf('<div class="cl-map cl-artmap'));
      expect(legendOf.includes('$'), 'the mark of the label is in the legend (positive control)').toBe(true);
      const read = (legendOf + sums).replace(/<svg[^>]*aria-hidden="true"[^>]*>[^]*?<\/svg>/g, '');
      for (const word of ['Codex', '$', 'today', '≈']) expect(read.includes(word), word).toBe(false);
      expect(read.split('spending').length - 1, '"spending" only in "spending, no edits"').toBe(read.split('spending, no edits').length - 1);
    }
    expect(withStuck.slice(withStuck.indexOf('<div class="cl-sumline"'), withStuck.indexOf('<div class="cl-map cl-artmap'))).toContain('1 spending, no edits');
  });
  it('the card of the mock: the banner above it, then the line of sums, then the map with the legend last inside it', () => {
    const at = (text: string): number => page.indexOf(text);
    const order = [at('<div id="src">'), at('<div id="card" data-key="'), at('<section class="portal-card" aria-label="Agent map">'), at('<div class="cl-sumline"'), at('<div class="cl-map cl-artmap'), at('<div class="cl-legend"'), at('</section>')];
    expect(order.every((n) => n > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(page.slice(at('<div class="cl-legend"'), at('</section>')).endsWith('</div></div>')).toBe(true);
  });
  it('the sentence of the fold only when a folder holds more than 4 sessions', () => {
    const note = '<p class="cl-legend">Folders with more than 4 sessions show only the sessions that need you; the rest is the number in the grey circle.</p>';
    expect(renderPage(snap(many({ working: 4 })), 4760)).not.toContain('<p class="cl-legend">');
    expect(renderPage(snap([...many({ working: 4, waiting: 1 }), ...many({ done: 1 }, 'api')]), 4760)).toContain(note);
  });
});

// The card of the map, its three faces (decision Q-4 of the director, 07.12): each is the section of the mock with its attributes byte for byte,
// in the slot `#card` of the page; the words are the mock's less the struck ones (F2-A: Codex and spend; 06.12: "Sessions you sent to the
// background appear first."). The page puts a card in place whole, so a busy card takes its `aria-busy` with it.
describe('Q4 the card is the section of the mock: the map, the machine with no session, the reading', () => {
  const none: Snapshot = { sessions: [], waiting: [] };
  const reading: Snapshot = { ...none, loading: true };
  const CHEVRON = '<svg class="ai-help__chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  it('the map: the plain card of the mock, the line of sums first', () => {
    expect(renderCard(snapshot).html.startsWith('<section class="portal-card" aria-label="Agent map"><div class="cl-sumline"')).toBe(true);
    expect(renderCard(snapshot).html.endsWith('</section>')).toBe(true);
  });
  it('no session: the core, the title, the sentence and the closed help of the mock, with Claude Code alone', () => {
    const map = renderMap(buildModel(none), { theme: 'light', legend: buildLegend(none) });
    expect(map.html).toContain('cl-artcore');
    expect(renderCard(none).html).toBe(
      `<section class="portal-card portal-card--centered" aria-label="Agent map" style="padding:32px 20px">${map.html}<h2 style="margin-top:8px">No agents in sight</h2>`
        + '<p class="t2" style="margin:6px auto 14px;max-width:460px">Start <code>claude</code> in any terminal — Crewload finds them on its own.</p>'
        + `<details class="ai-help__box" style="max-width:560px;margin:0 auto"><summary class="ai-help__summary"><span class="ai-help__heads"><span class="ai-help__title">How Crewload finds them</span></span>${CHEVRON}</summary>`
        + '<div class="ai-help__body"><ul class="sm" style="padding-left:18px;margin:0"><li>Claude Code: reads <code>claude agents --json</code> every 10 seconds.</li></ul></div></details></section>',
    );
  });
  it('reading: a busy card with the breathing core and the one source being read, no word of an empty machine', () => {
    const html = renderCard(reading).html;
    expect(html.startsWith('<section class="portal-card portal-card--centered" aria-label="Agent map" aria-busy="true" style="padding:32px 20px"><div class="cl-artmap cl-artcore" data-theme="light">')).toBe(true);
    expect(html).toContain('<svg class="cl-mapsvg cl-art breathe" viewBox="0 0 600 184" role="img" aria-label="Reading sessions…">');
    expect(html).toContain('<text class="lb-core" x="300" y="136">Reading sessions…</text></svg>');
    expect(html.endsWith(`<ul class="cl-list" style="max-width:420px;margin:8px auto 0;text-align:left"><li class="row">${icon('idle')}<span>Claude Code — reading <code>claude agents --json</code></span></li></ul></section>`)).toBe(true);
    for (const word of ['No agents in sight', 'no sessions yet', 'Codex', 'cl-sumline']) expect(html, word).not.toContain(word);
  });
  it('the page holds the card in its slot, with the key of the card and nothing busy outside it', () => {
    for (const shown of [snapshot, none, reading]) {
      const card = renderCard(shown);
      const page = renderPage(shown, 4760);
      expect(page).toContain(`<div id="card" data-key="${card.key}">${card.html}</div>`);
      expect(page.split('aria-busy').length - 1, 'aria-busy only on a reading card').toBe(shown.loading ? 1 : 0);
    }
    expect(new Set([snapshot, none, reading].map((shown) => renderCard(shown).key)).size, 'three faces, three keys').toBe(3);
  });
});

// The session cards of card N6a (slice 4b, decisions Q-1 p.10 and Q-2 D5): every leaf of the map opens a drawer of its own, the drawers stand in
// a place of their own outside the card of the map (D9, K26), and each waiting row of the panel has the button of the mock with the key of its
// leaf, never the id of the session (P3).
describe('D the drawers of the sessions and the buttons of the panel take the key of the leaf', () => {
  it('one drawer per leaf in #cards, outside #card; the button of the waiting row opens the drawer of its own leaf', () => {
    const html = renderPage(snapshot, 4760);
    const card = /<div id="card"[^>]*>([\s\S]*?)<\/div><\/div><div class="cl-side/.exec(html)![1]!;
    const cards = /<div id="cards">([\s\S]*?)<\/div><script>/.exec(html);
    expect(cards, 'the drawers have a place of their own').not.toBeNull();
    expect(card, 'no drawer inside the card of the map').not.toContain('cl-drawer');
    const keys = leafKeys(snapshot);
    expect(keys.size, 'one key per row').toBe(rows.length);
    for (const key of keys.values()) expect(rows.map((r) => r.id), 'a key is never the id of the session').not.toContain(key);
    for (const [row, key] of keys) {
      expect(card, `the leaf of ${row.project} carries its key`).toMatch(new RegExp(`<g class="lf[^"]*"[^>]*data-card="${key}"`));
      expect(cards![1]!.split(`data-card-id="${key}"`).length - 1, `one drawer for ${row.project}`).toBe(1);
    }
    const panel = /<div id="wf">([\s\S]*?)<\/div><\/main>/.exec(html)![1]!;
    const api = keys.get(rows[0]!)!;
    expect(panel).toContain(`data-card="${api}"`);
    expect(panel.split(STRINGS.openCard).length - 1, 'one button: one waiting row').toBe(1);
    expect(panel).not.toContain(`data-card="${keys.get(rows[1]!)!}"`);
  });
});
