import { banner, esc } from '#kit';
import { STRINGS } from './strings.js';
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

export const renderPage = (snapshot: Snapshot): string =>
  `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Crewload</title></head>\n<body><div id="wf">${renderPanel(snapshot)}</div><script>${SCRIPT}</script></body>\n</html>\n`;
