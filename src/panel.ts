import { banner, esc, page, siteHeader } from '#kit';
import { BASE_CSS, FONTS_CSS, RESET_CSS, THEME_JS, TOKENS_CSS } from '#kit/sheets';
import { renderMap } from '#map';
import { STRINGS } from './strings.js';
import { buildModel } from './view.js';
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

// No session at all: no panel (the page of the mock N-1 empty). Sessions and nobody waits: the one line of the mock.
export function renderPanel(snapshot: Snapshot): string {
  if (snapshot.sessions.length === 0) return '';
  const rows =
    snapshot.waiting.length === 0
      ? `<li>${esc(STRINGS.panelNobody)}</li>`
      : snapshot.waiting.map((row) => `<li>${ICON}<b>${esc(row.project ?? STRINGS.unknownFolder)}</b></li>`).join('');
  const notice = snapshot.notifyError === undefined ? '' : blocked();
  return `<section aria-labelledby="wf-h"><h2 id="wf-h">${STRINGS.panelTitle}</h2><span class="nav-badge">${snapshot.waiting.length}</span>${notice}<ul>${rows}</ul></section>`;
}

// The same script on every page, with no data in it. A frame replaces the panel unless it is the one the page already shows, and a
// `<details>` the person opened stays open through the redraw. The stream reconnects by itself; the first frame after it tells the truth.
const SCRIPT = `(() => {
  const target = document.getElementById('wf');
  let shown;
  new EventSource('/events').onmessage = (event) => {
    const html = JSON.parse(event.data).panel;
    if (typeof html !== 'string' || html === shown) return;
    const opened = target.querySelector('details')?.open === true;
    target.innerHTML = html;
    shown = html;
    const details = target.querySelector('details');
    if (opened && details) details.open = true;
  };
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
export function renderPage(snapshot: Snapshot, port: number): string {
  const map = renderMap(buildModel(snapshot), { theme: 'light' });
  const body = `${header(port)}<main class="cl-shell"><div>${map.html}</div><div class="cl-side first"><div id="wf">${renderPanel(snapshot)}</div></div></main>`
    + `<script>${map.js.window}</script><script>${map.js.picture}</script><script>${SCRIPT}</script>`;
  return page({ title: 'Crewload', body, styles: [FONTS_CSS, TOKENS_CSS, RESET_CSS, BASE_CSS, map.css].join('\n'), themeScript: THEME_JS });
}
