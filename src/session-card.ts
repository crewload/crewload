import { badge, banner, btn, esc } from '#kit';
import { icon } from '#map';
import type { Tokens } from './cost/transcripts.js';
import { STRINGS } from './strings.js';
import { KIND_STATE, kindOf, leafKeys, wordOf, type Kind } from './view.js';
import type { Row, Snapshot } from './watch.js';

// The session card of card N6a (the mock `n3-session-card--default.html`, `npm.mjs:120-129`): one row of the snapshot gives one drawer, drawn on
// the server. Only what the row knows is written (decision Q-1 p.1): the state, the folder, the provider, the start and the tokens; the label adds
// its minutes and its banner. Every name of a folder goes through `esc`.

// The three rules of the drawer, byte for byte from the accepted mock (`team-radar-mocks-show-v5/build/lib.mjs:357-359`, fileSha256 `10fdcb7c5725b3b4…`):
// the own `cl-` rules of the screen N-3, last on the page after the CSS of the map (decision Q-2 D1; not the kit: only this screen draws it).
export const CARD_CSS = `.cl-drawer{position:fixed;right:16px;top:96px;bottom:16px;z-index:50;width:min(380px,calc(100vw - 32px));overflow:auto;background:var(--background-secondary);border:1px solid var(--border-primary);border-radius:16px;box-shadow:var(--shadow-lift);padding:var(--spacing-xs-plus)}
.cl-drawer[hidden]{display:none}
.cl-drawer .portal-banner{padding:var(--spacing-xxs-plus) var(--spacing-xs);gap:var(--spacing-xxs-plus);margin:var(--spacing-xxs-plus) 0 0}`;

// The tone of the badge of each kind (`npm.mjs:19`; idle and unknown: the quiet grey of F2-A, decision Q-2 D4).
const TONE: Record<Kind, 'ok' | 'warn' | 'fail' | 'neutral'> = { working: 'ok', waiting: 'warn', stuck: 'fail', failed: 'fail', done: 'neutral', idle: 'neutral', unknown: 'neutral' };
// The title of the card: only where the row knows it (decision Q-1 p.1).
const TITLE: Partial<Record<Kind, string>> = { waiting: STRINGS.cardWaitingTitle, failed: STRINGS.cardFailedTitle };

// A count of tokens as the mock writes it (decision Q-2 D2b): below 1 000 as is, then whole thousands with `k`; when those reach the step
// (1 000; 100 for the cache, which the mock writes "0.4M" next to "in 180k"), millions with one digit and `M`.
export function tokenCount(n: number, cache = false): string {
  if (n < 1_000) return String(n);
  const k = Math.round(n / 1_000);
  if (k < (cache ? 100 : 1_000)) return `${k}k`;
  return `${(Math.round(n / 100_000) / 10).toFixed(1)}M`;
}

// Minutes as the mock writes them (D2c): "N min", from an hour "H h M min", "H h" on a whole hour; no days.
export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest === 0 ? '' : ` ${rest} min`}`;
}

// The time of the day, 24 hours, in the zone of the machine whatever its language (D2d): the server writes it, not the page.
export function clock(ms: number): string {
  const date = new Date(ms);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

// "in" is the whole input of the model, "cache" what of it was read from the cache (variant A of the founder, Q-2, 08.12).
const input = (t: Tokens): number => t.input + t.cacheRead + t.cacheCreation;

// `id`: the key of the leaf of this session on the map (`data-card` of the leaf), never the id of the session.
export function renderSessionCard(row: Row, id: string): string {
  const kind = kindOf(row);
  const folder = esc(row.project ?? STRINGS.unknownFolder);
  const quiet = row.stuck && row.quiet !== undefined ? duration(row.quiet) : undefined;
  const word = `${icon(KIND_STATE[kind], 'c')}${wordOf(kind)}${quiet === undefined ? '' : ` · ${quiet}`}`;
  const title = TITLE[kind];
  const label = quiet !== undefined && row.spent !== undefined
    ? banner('error', STRINGS.stuckTitle(quiet), STRINGS.stuckBody(tokenCount(input(row.spent)), tokenCount(row.spent.output)))
    : '';
  const started = row.startedAt === undefined ? '' : `<dt>${STRINGS.cardStarted}</dt><dd>${clock(row.startedAt)}${row.age === undefined ? '' : ` · ${duration(row.age)}`}</dd>`;
  const tokens = row.tokens === undefined
    ? ''
    : `<dt>${STRINGS.cardTokens}</dt><dd>${STRINGS.tokensLine(tokenCount(input(row.tokens)), tokenCount(row.tokens.output), tokenCount(row.tokens.cacheRead, true))}</dd>`;
  return `<aside class="cl-drawer" data-card-id="${esc(id)}" role="dialog" aria-modal="false" aria-label="${STRINGS.cardAria}${folder}" hidden>`
    + `<div class="row" style="justify-content:space-between">${badge(TONE[kind], word)}${btn('×', { v: 'neutral-outline', s: 'sm', attrs: `data-close aria-label="${STRINGS.closeCard}"` })}</div>`
    + (title === undefined ? '' : `<h2 style="margin-top:12px">${title}</h2>`)
    + `<p class="t2 sm" style="margin-top:2px">${folder} · ${STRINGS.provider}</p>${label}`
    + `<dl class="cl-dl" style="margin-top:14px">${started}${tokens}</dl>`
    + `<p class="t2 xs" style="margin-top:14px">${STRINGS.escCloses}</p></aside>`;
}

// The drawers of all the leaves of the map, each with the key of its leaf (decision Q-1 p.10): their own field of the frame and their own place
// on the page, never inside the card of the map, so that tokens and minutes never change the key of the map (D9).
export function renderSessionCards(snapshot: Snapshot): string {
  return [...leafKeys(snapshot)].map(([row, key]) => renderSessionCard(row, key)).join('');
}
