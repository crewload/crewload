// The specimen of the screen kit: one page that draws every family of the two sheets, in two themes.
// It takes the markup helpers as an argument and imports nothing, so one markup can be built with any implementation of
// them. The words are placeholders of a test page, not copy of a screen.
const DOT = '<svg class="cl-ic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="currentColor"/></svg>';
const SELF = 'specimen.html';

export default function specimen({ aiHelp, badge, banner, btn, codeBlock, esc, siteHeader, tabs, themeSwitch }) {
  const header = siteHeader(
    `<a class="cl-wordmark" href="${SELF}" data-keep>crewload</a><span class="cl-where">specimen of the screen kit</span>`,
    `<a class="nav-link" href="${SELF}" data-keep aria-current="page">Kit</a><a class="nav-link" href="${SELF}" data-keep>Help</a>`,
  );

  const buttons = `<section class="portal-card stack"><h2>Buttons</h2>
<div class="row">${btn('Primary')}${btn('Primary small', { s: 'sm' })}${btn('Accent outline', { v: 'accent-outline' })}${btn('Neutral outline', { v: 'neutral-outline', s: 'sm' })}${btn('A link', { href: SELF })}</div>
<div class="row">${btn('Disabled', { attrs: 'disabled' })}${btn('Not available', { v: 'neutral-outline', s: 'sm', attrs: 'aria-disabled="true"' })}<button type="button" class="wa-btn wa-btn--neutral-outline wa-btn--sm wa-btn--icon" aria-label="Close"><span class="wa-btn__content">×</span></button><button type="button" class="app-danger-button">Delete</button><button type="button" class="app-danger-button" disabled>Delete</button></div></section>`;

  const banners = `<section class="stack">${banner('warning', 'A warning', 'The description of the warning.', btn('The one action', { s: 'sm' }))}
${banner('error', 'An error', '', '', { role: 'alert' })}${banner('success', 'A success')}${banner('info', 'A piece of information', 'The description of the information.')}</section>`;

  const badges = `<section class="portal-card stack"><h2>Badges and steps</h2>
<div class="row">${badge('neutral', 'neutral')}${badge('ok', `${DOT}ok`)}${badge('warn', 'warn')}${badge('fail', 'fail')}${badge('run', 'run')}<span class="nav-badge">3</span></div>
<div class="cl-sumline"><a class="tfu-badge" data-tone="neutral" href="${SELF}" data-keep aria-current="true">all 4</a><a class="tfu-badge" data-tone="neutral" href="${SELF}" data-keep>open 1</a></div>
<ol class="wizard__steps"><li class="is-done"><span class="dot">1</span>Done</li><li class="is-active" aria-current="step"><span class="dot">2</span>Current</li><li><span class="dot">3</span>Next</li></ol></section>`;

  const form = `<section class="portal-card stack"><h2>Form</h2>
<label class="cl-check"><input type="checkbox" class="cbox" checked><span>Checked</span></label>
<label class="cl-check"><input type="checkbox" class="cbox"><span>Not checked</span></label>
<label class="cl-check"><input type="checkbox" class="cbox" disabled><span>Disabled</span></label>
<div class="form-group"><label for="field-1">A field</label><input id="field-1" type="text" value="value" autocomplete="off"></div>
<div class="row"><button type="button" class="cl-switch" role="switch" aria-checked="true" aria-label="On"></button><button type="button" class="cl-switch" role="switch" aria-checked="false" aria-label="Off"></button>${themeSwitch()}</div></section>`;

  const code = `<section class="portal-card stack"><h2>Code</h2>
${codeBlock(esc('npx crewload --port 4317'), { id: 'code-1' })}
${codeBlock(esc('A long line of prose in a code block that must wrap on a narrow screen instead of making the page scroll sideways.'), { prose: true })}
${codeBlock('<span class="ctx">{</span><span class="add">"queue": "TODO.md"</span><span class="ctx">}</span>', { cls: 'cl-diff' })}
${aiHelp('Stuck? Ask your own AI', 'prompt-1', 'I see <an error> when I start "crewload". What do I check?')}</section>`;

  const status = `<section class="portal-card stack"><h2>Quiet status</h2>
<span class="cl-qw"><button type="button" class="cl-quiet" aria-describedby="tip-1">A quiet line</button><span role="tooltip" id="tip-1" class="cl-tip">The detail of the quiet line.</span></span>
<span class="cl-qw off"><button type="button" class="cl-quiet" aria-describedby="tip-2">A closed one</button><span role="tooltip" id="tip-2" class="cl-tip left">The detail that opens to the right.</span></span>
<div class="cl-meter" role="progressbar" aria-label="Done" aria-valuenow="80" aria-valuemin="0" aria-valuemax="100"><i style="width:80%"></i></div>
<div class="cl-meter run" role="progressbar" aria-label="Running" aria-valuenow="41" aria-valuemin="0" aria-valuemax="100"><i style="width:41%"></i></div>
<div class="cl-meter warn" role="progressbar" aria-label="Close to the limit" aria-valuenow="60" aria-valuemin="0" aria-valuemax="100"><i style="width:60%"></i></div>
<div class="cl-meter fail" role="progressbar" aria-label="Over the limit" aria-valuenow="95" aria-valuemin="0" aria-valuemax="100"><i style="width:95%"></i></div></section>`;

  const lists = `<section class="portal-card stack"><h3>Lists</h3>
<ul class="cl-list"><li><button type="button" class="cl-lk">A line that is a button</button></li><li><span class="t2 sm">A second, quieter line</span> <code>code</code></li></ul>
<ul class="cl-notdo"><li>${DOT}<span>A thing the product does not do.</span></li><li>${DOT}<span>Another one.</span></li></ul>
<div><div class="cl-sig"><div><span class="mono t2 sm">AB-1</span> <span>A signal</span></div><a href="${SELF}" data-keep>open</a></div><div class="cl-sig"><div><span class="mono t2 sm">AB-2</span> <span>A second signal</span></div><span class="t2 xs">2 days</span></div></div>
<dl class="cl-dl"><dt>Folder</dt><dd>shop/web</dd><dt>Model</dt><dd>one</dd></dl>
<div class="cl-tablew"><table class="cl-table"><thead><tr><th>Name</th><th>State</th></tr></thead><tbody><tr><td>first</td><td>${badge('ok', 'ok')}</td></tr><tr><td>second</td><td>${badge('warn', 'warn')}</td></tr></tbody></table></div>
<div class="cl-legend"><span>${DOT}working</span><span>${DOT}waiting</span></div>
<p>A paragraph with <a href="${SELF}" data-keep>a link</a>.<span class="sr"> Read by a screen reader only.</span></p></section>`;

  return `${header}
<div class="cl-tabsbar">${tabs([['Kit', SELF], ['Help', SELF]], 'Kit')}</div>
<main class="cl-shell wide-side">
<div class="stack"><h1>Specimen of the screen kit</h1>
${buttons}
${banners}
${badges}
${form}
${code}</div>
<aside class="cl-side first">
${status}
${lists}</aside>
</main>
<div class="cl-wrap"><div class="cl-grid2"><div class="portal-card portal-card--centered cl-dialog"><h2>A dialog</h2><p class="t2">Centred.</p></div><div class="portal-card"><h2>A card</h2><p class="t2">Not centred.</p></div></div></div>`;
}
