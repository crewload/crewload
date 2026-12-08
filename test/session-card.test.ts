import { beforeAll, describe, expect, it } from 'vitest';
import type { SessionState } from '../src/model.js';
import { STRINGS } from '../src/strings.js';
import type { Row } from '../src/watch.js';

// Card N6a, the session card (the mock `n3-session-card--default.html`, decisions Q-1 and Q-2 of the director, 08.12): the markup of one
// card from one row of the snapshot, and the forms of its numbers. The module is loaded so that a missing one fails on a named assertion.
type Mod = typeof import('../src/session-card.js');
let mod: Partial<Mod> = {};
beforeAll(async () => {
  mod = await import('../src/session-card.js').catch(() => ({}));
});
const api = (): Mod => mod as Mod;

const START = new Date(2026, 0, 15, 9, 5).getTime(); // 09:05 in the zone of this process
const tokens = (input: number, output: number, cacheRead: number, cacheCreation: number) => ({ input, output, cacheRead, cacheCreation });
const row = (state: SessionState, extra: Partial<Row> = {}): Row => ({ id: 'a1', project: 'web', state, startedAt: START, ...extra });
const card = (r: Row): string => api().renderSessionCard(r, 's-1');
// The text a person reads: the markup less its tags, less what is hidden from a screen reader.
const text = (html: string): string => html.replace(/<svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ');

describe('U17 the forms of the numbers of the card (decision Q-2, D2b-d)', () => {
  it('gives every number of the mock from the number itself: in and out, and the cache with its own step', () => {
    // The 21 numbers of the mock, `in · out · cache` of its 7 sessions.
    const mock: [string, string, string][] = [
      ['412k', '38k', '1.2M'], ['690k', '52k', '2.0M'], ['1.9M', '21k', '3.4M'], ['520k', '61k', '1.1M'],
      ['180k', '9k', '0.4M'], ['95k', '6k', '0.2M'], ['60k', '4k', '0.1M'],
    ];
    const value = (s: string): number => Math.round(parseFloat(s) * (s.endsWith('M') ? 1_000_000 : 1_000));
    for (const [i, o, c] of mock) {
      expect(api().tokenCount(value(i)), i).toBe(i);
      expect(api().tokenCount(value(o)), o).toBe(o);
      expect(api().tokenCount(value(c), true), c).toBe(c);
    }
  });
  it('holds the edges: below 1 000 as is, k up to the step, then M with one digit', () => {
    const cases: [number, string][] = [[0, '0'], [999, '999'], [1_000, '1k'], [999_499, '999k'], [999_500, '1.0M'], [1_900_000, '1.9M'], [1_234_500_000, '1234.5M']];
    for (const [n, s] of cases) expect(api().tokenCount(n), String(n)).toBe(s);
    const cache: [number, string][] = [[0, '0'], [999, '999'], [99_499, '99k'], [99_500, '0.1M'], [400_000, '0.4M']];
    for (const [n, s] of cache) expect(api().tokenCount(n, true), `cache ${n}`).toBe(s);
  });
  it('writes minutes, then hours and minutes, with no days', () => {
    const cases: [number, string][] = [[0, '0 min'], [59, '59 min'], [60, '1 h'], [80, '1 h 20 min'], [120, '2 h'], [1_505, '25 h 5 min']];
    for (const [n, s] of cases) expect(api().duration(n), String(n)).toBe(s);
  });
  it('writes the time of the day in 24 hours, two digits each', () => {
    expect(api().clock(new Date(2026, 0, 15, 9, 5).getTime())).toBe('09:05');
    expect(api().clock(new Date(2026, 0, 15, 14, 2).getTime())).toBe('14:02');
    expect(api().clock(new Date(2026, 0, 15, 0, 0).getTime())).toBe('00:00');
  });
});

describe('U12 the card of one session (decisions Q-1 p.1-3 and Q-2 D4)', () => {
  const stuck = row('working', { age: 20, tokens: tokens(300, 21_000, 1_850_000, 50_000), stuck: true, quiet: 14, spent: tokens(100, 21_000, 1_800_000, 100_000) });

  it('is a dialog that is not modal, hidden, named after its folder, keyed by the leaf, with the close button of the mock', () => {
    const html = card(stuck);
    expect(html).toMatch(/^<aside class="cl-drawer" data-card-id="s-1" role="dialog" aria-modal="false" aria-label="Session card: web" hidden>/);
    expect(html).toContain('data-close aria-label="Close card"');
    expect(html).toContain(`<p class="t2 xs" style="margin-top:14px">${STRINGS.escCloses}</p></aside>`);
    expect(html).not.toContain('a1');
  });
  it('shows the label: the badge with its minutes, the banner with the tokens after the last edit, no h2', () => {
    const html = card(stuck);
    expect(html).toContain('<span class="tfu-badge" data-tone="fail">');
    expect(text(html)).toContain('Spending, no edits · 14 min');
    expect(html).toContain('portal-banner--error');
    expect(text(html)).toContain('No file edits seen for 14 min');
    expect(text(html)).toContain('It kept working and used 1.9M tokens in and 21k out in that time. Check whether it is stuck.');
    expect(html).not.toContain('<h2');
    expect(text(html)).toContain('web · Claude Code');
    expect(text(html)).toContain(`Started`);
    expect(text(html)).toContain(`09:05 · 20 min`);
    expect(text(html)).toContain('in 1.9M · out 21k · cache 1.9M');
  });
  it('has the h2 only when it waits or failed, the tone of each state, and the minutes of the start only where the card shows them', () => {
    const cases: [Row, string, string | undefined, string][] = [
      [row('working', { age: 3, tokens: tokens(1, 2, 3, 4) }), 'ok', undefined, '09:05 · 3 min'],
      [row('waiting', { age: 7 }), 'warn', 'Waiting for your answer', '09:05 · 7 min'],
      [row('failed'), 'fail', 'Exited with an error', '09:05'],
      [row('done'), 'neutral', undefined, '09:05'],
      [row('idle', { age: 80 }), 'neutral', undefined, '09:05 · 1 h 20 min'],
      [row('unknown', { age: 2 }), 'neutral', undefined, '09:05 · 2 min'],
    ];
    for (const [r, tone, h2, started] of cases) {
      const html = card(r);
      expect(html, r.state).toContain(`data-tone="${tone}"`);
      expect(html.match(/<h2[^>]*>([^<]*)<\/h2>/)?.[1], r.state).toBe(h2);
      expect(html, r.state).toContain(`<dt>${STRINGS.cardStarted}</dt><dd>${started}</dd>`);
      expect(text(html), r.state).toContain(r.state === 'working' ? STRINGS.stateWord.working : STRINGS.stateWord[r.state]);
      expect(html, r.state).not.toContain('portal-banner');
    }
    expect(card(row('waiting', { age: 7 }))).not.toMatch(/Waiting for you ·/);
  });
  it('has no line "Started" without a start and no line "Tokens" without a transcript; zero tokens are a line', () => {
    expect(card(row('working', { startedAt: undefined }))).not.toContain(STRINGS.cardStarted);
    expect(card(row('working', { age: 3 }))).not.toContain(STRINGS.cardTokens);
    expect(text(card(row('working', { age: 3, tokens: tokens(0, 0, 0, 0) })))).toContain('in 0 · out 0 · cache 0');
  });
  it('says nothing the version does not know, and a $ only inside a hidden picture', () => {
    for (const r of [stuck, row('waiting', { age: 7 }), row('failed'), row('done'), row('idle', { age: 1 }), row('unknown', { age: 1 })]) {
      const html = card(r);
      expect(html, r.state).not.toMatch(/undefined|NaN|\[object/);
      for (const word of ['Sub-agents', 'Asks', 'Last 3 actions', '≈', 'Codex', '$']) expect(text(html), `${r.state} ${word}`).not.toContain(word);
      expect(text(html), `${r.state} Spend`).not.toMatch(/\bSpend\b/); // the row of the mock, not the word of the label
    }
  });
  it('writes the name of a folder as text, and a session with no folder under the unknown folder', () => {
    const html = card(row('working', { project: '<img src=x onerror=alert(1)> & "q"', age: 1 }));
    expect(html).not.toContain('<img');
    expect(html).toContain('aria-label="Session card: &lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;"');
    expect(text(card(row('working', { project: undefined, age: 1 })))).toContain(`${STRINGS.unknownFolder} · Claude Code`);
  });
});
