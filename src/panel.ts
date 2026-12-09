import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { badge, banner, btn, esc, page, siteHeader } from '#kit';
import { BASE_CSS, FONTS_CSS, RESET_CSS, THEME_JS, TOKENS_CSS } from '#kit/sheets';
import { bloomCore, icon, renderMap } from '#map';
import { NOTIFY_PATH, TOKEN_HEADER, TOKEN_META } from './server/guard.js';
import { STRINGS } from './strings.js';
import { CARD_CSS, renderSessionCards } from './session-card.js';
import { buildLegend, buildModel, KIND_STATE, kindOf, leafKeys, wordOf, type Kind } from './view.js';
import type { Snapshot } from './watch.js';

// The panel "Waiting for you" and the page around it (card N3, slice b). Both are drawn here from a snapshot, on the server: the
// first answer of `/` and `/waiting` and the `panel` field of every frame of `/events` carry the same markup, and the script of the page
// only puts the field in place of the old one. Every name of a folder goes through `esc`, and nothing else of the snapshot is written.

const ICON = '<span aria-hidden="true">●</span>';

const blocked = (): string =>
  banner(
    'warning',
    STRINGS.blockedTitle,
    `${STRINGS.blockedBody}<details><summary>${STRINGS.blockedHow}</summary><ol><li>${STRINGS.blockedMac}</li><li>${STRINGS.blockedLinux}</li><li>${STRINGS.blockedCheck}</li></ol></details>`,
  );

// The address of the issue form, read once from the package.json next to the code (`../package.json` from `src/` and from `dist/` alike): a copy of
// the package with another `bugs.url` links to its own. A plain link, without `data-keep`: the theme script rewrites only those (`theme.js`).
const BUGS_URL: string = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { bugs: { url: string } }).bugs.url;
const report = (): string => `<a href="${esc(BUGS_URL)}">${STRINGS.reportThis}</a>`;

// The place above the map (the mock `n1-agent-map--source-error-claude.html`): the banner of a source that failed, with the words of its reason and
// "Reload"; else, when a session is in a state Crewload does not know, the one link "Report this" (decision F1-A); else nothing.
export function renderSource(snapshot: Snapshot): string {
  if (snapshot.source !== undefined) {
    const body = STRINGS.sourceBody[snapshot.source] + (snapshot.source === 'bad-output' ? ` ${report()}` : '');
    return banner('error', STRINGS.sourceTitle, body, btn(STRINGS.reload, { v: 'neutral-outline', s: 'sm', attrs: 'data-reload' }));
  }
  return snapshot.sessions.some((row) => row.state === 'unknown') ? report() : '';
}

// The switch «Sound and notification» (card N3c): the line of the accepted mock N-2 (`npm.mjs:115`) byte for byte, the last of the section;
// checked unless the flag is off. A <button>, so Space and Enter work (WAI-ARIA APG Switch); the name is the visible word.
const toggle = (off: boolean): string =>
  `<div class="row" style="justify-content:space-between;border-top:1px solid var(--border-primary);padding-top:12px;margin-top:4px"><span class="sm">${STRINGS.notifySwitch}</span>`
  + `<button type="button" class="cl-switch" role="switch" aria-checked="${off ? 'false' : 'true'}" aria-label="${STRINGS.notifySwitch}"></button></div>`;

// No session at all: no panel (the page of the mock N-1 empty). Sessions and nobody waits: the one line of the mock.
export function renderPanel(snapshot: Snapshot): string {
  if (snapshot.sessions.length === 0) return '';
  // The button of the mock under the name (`npm.mjs:109`, without the line of the wait and the question: decision Q-1 p.1 of card N6a), with
  // the key of the leaf of the row, never the id of the session.
  const keys = leafKeys(snapshot);
  const open = (key: string | undefined): string =>
    key === undefined ? '' : `<div style="margin-top:8px">${btn(STRINGS.openCard, { v: 'neutral-outline', s: 'sm', attrs: `data-card="${key}"` })}</div>`;
  const rows =
    snapshot.waiting.length === 0
      ? `<li>${esc(STRINGS.panelNobody)}</li>`
      : snapshot.waiting.map((row) => `<li>${ICON}<b>${esc(row.project ?? STRINGS.unknownFolder)}</b>${open(keys.get(row))}</li>`).join('');
  const notice = snapshot.notifyError === undefined ? '' : blocked();
  return `<section aria-labelledby="wf-h"><h2 id="wf-h">${STRINGS.panelTitle}</h2><span class="nav-badge">${snapshot.waiting.length}</span>${notice}<ul>${rows}</ul>${toggle(snapshot.notifyOff === true)}</section>`;
}

// The same script on every page, with no data in it. A frame replaces the panel and the place above the map, each unless it is the one the page
// already shows (each on its own: when the source fails the panel stays the same and the banner comes), and a `<details>` the person opened
// stays open through the redraw. "Reload" is caught once, on the place that holds it. The stream reconnects by itself; the first frame after
// it tells the truth.
// The switch of the sound (card N3c, decision Q-1): one listener on the panel, in the capture phase, stops the click before the
// switch of the kit (theme.js) flips the button, and does the whole work of the click: the write with the token of the <meta>, and the state
// only from the body of a 200 (or from a frame), never from the click itself. A frame that replaces the panel while the focus sits on the switch
// puts the focus on the new switch. A 403 means the page is not the one this server knows (Crewload was started again while the page stayed
// open, and the token of the old launch is refused): the page loads again, with the token of this launch, and the next click is a click of that page.
// The card of the map is put in place only when the frame brings another key than the one it shows (D9): the first frame of a page drawn from
// the same data leaves the map alone. The new map takes the theme of <html> before it is shown, then the scripts of the map start on it (E8).
// The session cards (card N6a, decision Q-2 D5, WAI-ARIA APG Dialog and Button): one listener on the document, so a leaf or a button drawn by a
// later frame opens its card too. A click on a leaf with `data-card` (the map lets it through; a first touch the map keeps for its tip), Enter or
// Space on such a leaf, a click on the button of a row of the panel open the drawer of that key and put the focus on its "×"; Esc and "×" close
// it. The focus goes back only when it was in the drawer: to the element that opened it, else to the element of the same key in the same place
// (a redrawn leaf, a redrawn button), else to the first stop of the map. The drawers come in their own field of the frame, after the map; a
// frame keeps the open card open and its focus on "×", and a card whose session left the frame closes.
const SCRIPT = `(() => {
  const parts = [['wf', 'panel'], ['src', 'banner']].map(([id, field]) => ({ target: document.getElementById(id), field, shown: undefined }));
  const card = document.getElementById('card');
  let cardKey = card.dataset.key;
  const wf = document.getElementById('wf');
  const SWITCH = '.cl-switch[role=switch]';
  wf.addEventListener('click', (event) => {
    if (!event.target.closest(SWITCH)) return;
    event.stopPropagation();
    const on = event.target.closest(SWITCH).getAttribute('aria-checked') !== 'true';
    const token = document.querySelector('meta[name="${TOKEN_META}"]')?.content ?? '';
    fetch('${NOTIFY_PATH}', { method: 'POST', headers: { 'content-type': 'application/json', '${TOKEN_HEADER}': token }, body: JSON.stringify({ on }) })
      .then((answer) => {
        if (answer.status === 403) return void location.reload();
        return answer.status === 200 ? answer.json() : undefined;
      })
      .then((body) => {
        const now = wf.querySelector(SWITCH);
        if (now && typeof body?.on === 'boolean') now.setAttribute('aria-checked', String(body.on));
      })
      .catch(() => {});
  }, true);
  document.getElementById('src').addEventListener('click', (event) => {
    if (event.target.closest('[data-reload]')) location.reload();
  });
  const cards = document.getElementById('cards');
  let cardsShown;
  let opened;
  const drawerOf = (id) => [...cards.querySelectorAll('.cl-drawer')].find((drawer) => drawer.getAttribute('data-card-id') === id);
  const seen = (el) => el.getClientRects().length > 0;
  const openCard = (el) => {
    const id = el.getAttribute('data-card');
    const drawer = drawerOf(id);
    if (!drawer) return;
    cards.querySelectorAll('.cl-drawer').forEach((other) => { other.hidden = other !== drawer; });
    opened = { id, opener: el, place: wf.contains(el) ? wf : card };
    drawer.querySelector('[data-close]').focus({ preventScroll: true });
  };
  const close = (inside) => {
    cards.querySelectorAll('.cl-drawer').forEach((drawer) => { drawer.hidden = true; });
    const was = opened;
    opened = undefined;
    if (!was || !inside) return;
    const back = (was.opener.isConnected ? was.opener : undefined)
      ?? [...was.place.querySelectorAll('[data-card]')].find((el) => el.getAttribute('data-card') === was.id && seen(el))
      ?? [...card.querySelectorAll('[tabindex="0"]')].find(seen);
    back?.focus();
  };
  document.addEventListener('click', (event) => {
    if (event.target.closest('.cl-drawer [data-close]')) return close(true);
    const el = event.target.closest('#card .lf[data-card], #wf [data-card]');
    if (el) openCard(el);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return opened ? close(cards.contains(document.activeElement)) : undefined;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const el = event.target.closest('#card .lf[data-card]');
    if (!el) return;
    event.preventDefault();
    openCard(el);
  });
  new EventSource('/events').onmessage = (event) => {
    const data = JSON.parse(event.data);
    for (const part of parts) {
      const html = data[part.field];
      if (typeof html !== 'string' || html === part.shown) continue;
      const opened = part.target.querySelector('details')?.open === true;
      const focused = part.target.contains(document.activeElement) && document.activeElement.matches(SWITCH);
      part.target.innerHTML = html;
      part.shown = html;
      const details = part.target.querySelector('details');
      if (opened && details) details.open = true;
      if (focused) part.target.querySelector(SWITCH)?.focus();
    }
    if (typeof data.card === 'string' && data.cardKey !== cardKey) {
      cardKey = data.cardKey;
      card.innerHTML = data.card;
      const theme = document.documentElement.getAttribute('data-theme');
      card.querySelectorAll('.cl-artmap').forEach((map) => map.setAttribute('data-theme', theme));
      window.crewloadMap.window(card);
      window.crewloadMap.picture(card);
    }
    if (typeof data.cards !== 'string' || data.cards === cardsShown) return;
    const inside = cards.contains(document.activeElement);
    cards.innerHTML = data.cards;
    cardsShown = data.cards;
    if (!opened) return;
    const drawer = drawerOf(opened.id);
    if (!drawer) return close(inside);
    drawer.hidden = false;
    if (inside) drawer.querySelector('[data-close]').focus({ preventScroll: true });
  };
})();`;

// The theme of the map (D8): the theme script of the kit sets `data-theme` on <html> only (from the system, from `?theme=`, from the switch of the
// header), and the map draws its colours from its own `data-theme`. This script copies the value to every `.cl-artmap` at once and at each change
// of it. It stands first after the markup of the map, before the two scripts of the map, so the map takes the theme before it is first shown.
const MAP_THEME = `(() => {
  const root = document.documentElement;
  const sync = () => document.querySelectorAll('.cl-artmap').forEach((map) => map.setAttribute('data-theme', root.getAttribute('data-theme')));
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();`;

// The header: the name, the address this machine answers on (the port the server was bound to, which is not always the first of the range), and
// the quiet line that says what the product does not do, with its tip. The port is a number the server gives; no other text is put in here.
const header = (port: number): string =>
  siteHeader(
    `<span class="cl-wordmark">Crewload</span><span class="cl-where">${STRINGS.headerWhere} · 127.0.0.1:${port}</span>`,
    `<span class="cl-qw"><button type="button" class="cl-quiet" aria-describedby="tip-local">${STRINGS.headerQuiet}</button><span role="tooltip" id="tip-local" class="cl-tip">${STRINGS.headerTip}</span></span>`,
  );

// The page: the shell of the kit around the map and the panel. The sheets stand in the order of the stand that passed the mock (D8): fonts,
// tokens, reset, base, then the CSS of the map; the reset holds the one `:focus-visible` rule and must come before the map's own. The map and
// its two scripts (the window first, then the picture) come as the module hands them out; the script of the panel stays the one it was.
// The line of sums over the map (the mock's `sumline()`, F2-A: no spend): all the sessions, then each of these states when a session is in it.
// The mark of a state is the module's, in the classes of the map; a map with no session has no line, as the empty page of the mock. A stuck
// session (card N6a) is counted under its label, not under "working" (the mock: 4 working and 1 spending of 12).
const SUMS: readonly (readonly [Kind, 'ok' | 'warn' | 'fail'])[] = [['working', 'ok'], ['waiting', 'warn'], ['stuck', 'fail'], ['failed', 'fail']];

export function renderSummary(snapshot: Snapshot): string {
  const rows = snapshot.sessions;
  if (rows.length === 0) return '';
  const items = [badge('neutral', `${rows.length} ${rows.length === 1 ? STRINGS.session : STRINGS.sessions}`)];
  for (const [kind, tone] of SUMS) {
    const n = rows.filter((r) => kindOf(r) === kind).length;
    if (n > 0) items.push(badge(tone, `${icon(KIND_STATE[kind])}${n} ${wordOf(kind).toLowerCase()}`));
  }
  return `<div class="cl-sumline" aria-label="${STRINGS.summaryAria}">${items.join('')}</div>`;
}

const mapOf = (snapshot: Snapshot): ReturnType<typeof renderMap> => renderMap(buildModel(snapshot), { theme: 'light', legend: buildLegend(snapshot) });

// The card of the mock, the whole section with its attributes (decision Q-4): the map with its line of sums and its legend;
// the machine with no session (the core and the words of the mock `n1-agent-map--empty.html`); the page before the first poll ended (the breathing
// core of `--loading.html`, busy). The `style` attributes are the mock's markup byte for byte, no rule of CSS. The banner of the source stands above
// the card. The key is made from the markup: the page writes it on the place of the card and every frame of `/events` carries it, so the page puts
// the card in place only when it changed, and a card that leaves takes its `aria-busy` with it.
const CENTERED = `<section class="portal-card portal-card--centered" aria-label="${STRINGS.mapAria}"`;
const CHEVRON = '<svg class="ai-help__chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function cardOf(snapshot: Snapshot, map: ReturnType<typeof renderMap>): string {
  if (snapshot.loading) {
    return `${CENTERED} aria-busy="true" style="padding:32px 20px">${bloomCore({ t: STRINGS.loadingTitle, s: '', breathe: true, aria: STRINGS.loadingTitle, theme: 'light' })}`
      + `<ul class="cl-list" style="max-width:420px;margin:8px auto 0;text-align:left"><li class="row">${icon('idle')}<span>${STRINGS.loadingClaude}</span></li></ul></section>`;
  }
  if (snapshot.sessions.length === 0) {
    return `${CENTERED} style="padding:32px 20px">${map.html}<h2 style="margin-top:8px">${STRINGS.emptyTitle}</h2><p class="t2" style="margin:6px auto 14px;max-width:460px">${STRINGS.emptyLine}</p>`
      + `<details class="ai-help__box" style="max-width:560px;margin:0 auto"><summary class="ai-help__summary"><span class="ai-help__heads"><span class="ai-help__title">${STRINGS.emptyHow}</span></span>${CHEVRON}</summary>`
      + `<div class="ai-help__body"><ul class="sm" style="padding-left:18px;margin:0"><li>${STRINGS.emptyHowClaude}</li></ul></div></details></section>`;
  }
  return `<section class="portal-card" aria-label="${STRINGS.mapAria}">${renderSummary(snapshot)}${map.html}</section>`;
}

export function renderCard(snapshot: Snapshot, map = mapOf(snapshot)): { html: string; key: string } {
  const html = cardOf(snapshot, map);
  return { html, key: createHash('sha256').update(html).digest('hex').slice(0, 16) };
}

// `token`: the launch token of the server (card N3b), in a <meta> of the <head> for the page's own writes.
export function renderPage(snapshot: Snapshot, port: number, token?: string): string {
  const map = mapOf(snapshot);
  const card = renderCard(snapshot, map);
  const body = `${header(port)}<main class="cl-shell"><div><div id="src">${renderSource(snapshot)}</div><div id="card" data-key="${card.key}">${card.html}</div></div><div class="cl-side first"><div id="wf">${renderPanel(snapshot)}</div></div></main><div id="cards">${renderSessionCards(snapshot)}</div>`
    + `<script>${MAP_THEME}</script><script>${map.js.window}</script><script>${map.js.picture}</script><script>${SCRIPT}</script>`;
  return page({ title: 'Crewload', body, styles: [FONTS_CSS, TOKENS_CSS, RESET_CSS, BASE_CSS, map.css, CARD_CSS].join('\n'), themeScript: THEME_JS, head: token === undefined ? '' : `<meta name="${TOKEN_META}" content="${token}">` });
}
