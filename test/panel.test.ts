import { describe, expect, it } from 'vitest';
import { renderPage, renderPanel } from '../src/panel.js';
import { STRINGS } from '../src/strings.js';
import type { Row, Snapshot } from '../src/watch.js';

// The panel "Waiting for you" drawn from a snapshot (card N3, slice b, fifth part). The pages themselves are looked at by
// e2e/waiting-first.spec.ts; here the markup is read as text, where the browser cannot tell a lie from the truth.
const row = (project: string | undefined, state: Row['state'] = 'waiting'): Row => ({ id: project ?? 'x', ...(project === undefined ? {} : { project }), state });
const snap = (sessions: Row[], extra: Partial<Snapshot> = {}): Snapshot => ({ sessions, waiting: sessions.filter((r) => r.state === 'waiting'), ...extra });

describe('the panel (N3)', () => {
  it('has no panel when there is no session at all', () => {
    expect(renderPanel(snap([]))).toBe('');
  });
  it('says the one line of the mock when sessions run and nobody waits, counter 0', () => {
    const html = renderPanel(snap([row('a', 'working')]));
    expect(html).toContain('<span class="nav-badge">0</span>');
    expect(html).toContain(`<li>${STRINGS.panelNobody}</li>`);
    expect(STRINGS.panelNobody).toBe('Nobody is waiting. You’ll hear a chime when an agent asks something.');
  });
  it('draws one row per waiting session with the name of its folder, and `unknown folder` without one', () => {
    const html = renderPanel(snap([row('api'), row(undefined), row('calm', 'working')]));
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).toContain('<b>api</b>');
    expect(html).toContain('<b>unknown folder</b>');
    expect(html).toContain('<span class="nav-badge">2</span>');
  });
  it('writes a name of a folder as text, never as markup', () => {
    const html = renderPanel(snap([row('<img src=x onerror=1>"&')]));
    expect(html).toContain('<b>&lt;img src=x onerror=1&gt;&quot;&amp;</b>');
    expect(html).not.toContain('<img');
  });
  it('shows the banner of a refused notification with the steps for macOS and Linux, closed, and none for Windows', () => {
    const html = renderPanel(snap([row('api')], { notifyError: 'failed: notify-send is not installed' }));
    expect(html).toContain('portal-banner--warning');
    expect(html).toContain(`<details><summary>${STRINGS.blockedHow}</summary>`);
    expect(html).not.toContain('<details open');
    expect(html).toContain('macOS: System Settings');
    expect(html).toContain('Linux: make sure a notification daemon');
    expect(html).toContain('npx crewload --test-notification');
    expect(html).not.toMatch(/Windows/);
    expect(html).not.toContain('notify-send is not installed');
    expect(renderPanel(snap([row('api')]))).not.toContain('portal-banner');
  });
  it('is the same panel inside the page, which has one script and no address of another site', () => {
    const page = renderPage(snap([row('api')]), 4760);
    expect(page).toContain(`<div id="wf">${renderPanel(snap([row('api')]))}</div>`);
    // Five scripts: the theme (head), the theme of the map (L5), the two of the map (the window, then the picture), and the panel.
    expect(page.match(/<script>/g)).toHaveLength(5);
    // The one address in the text is the namespace of the SVG, which the script of the map hands to `createElementNS`: a name the browser
    // knows, not a request of the page. Any other address fails the line below.
    expect(page).toContain("createElementNS('http://www.w3.org/2000/svg'");
    expect(page.replaceAll("'http://www.w3.org/2000/svg'", '')).not.toMatch(/https?:\/\//);
  });
});
