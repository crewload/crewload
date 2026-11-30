// The CSS of the picture ("Bloom"): marks, threads, light and depth, the lit path, the tip and the window of a branch.
// Webappski tokens only (var(), opacity, color-mix): the picture has no colour of its own. The numbers of opacity and
// color-mix are the ones the contrast of the accepted mock was counted on, so they do not change without a new count.
// Dark is the accepted look; light is paper, ink and watercolour.
//
// The theme comes from the picture, not from the page: the two sets of variables sit on the root of the picture
// (.cl-artmap) and its own data-theme attribute chooses dark. The module reads no :root, no html and no
// prefers-color-scheme, so a page that holds the picture is not restyled and the option of the caller is the only
// thing that decides the look. The tokens of the design system (--background-primary and the rest) must reach the
// root of the picture the same way: a host defines the dark values for [data-theme="dark"] on any element.
// Comments inside the strings are in English: the strings go into the HTML.

// Variables of the light theme. They are the base: dark overrides some of them and defines no name of its own.
export const LIGHT = `
  --cl-stage-0: var(--background-tertiary);
  --cl-stage-1: color-mix(in srgb, var(--border-primary) 70%, var(--background-tertiary));
  --cl-stage-bd: var(--border-primary);
  --cl-vig: color-mix(in srgb, var(--link-color) 6%, transparent);
  --cl-thr: color-mix(in srgb, var(--text-primary) 90%, var(--background-secondary));
  --cl-root: color-mix(in srgb, var(--background-accent) 62%, var(--text-primary));
  --cl-twig: color-mix(in srgb, var(--text-primary) 90%, var(--background-secondary));
  --cl-tw-ok: color-mix(in srgb, var(--ok) 55%, var(--text-primary));
  --cl-tw-run: color-mix(in srgb, var(--run) 50%, var(--text-primary));
  --cl-tw-bad: color-mix(in srgb, var(--fail) 55%, var(--text-primary));
  --cl-tw-mute: color-mix(in srgb, var(--text-primary) 90%, var(--background-secondary));
  --cl-fk: var(--text-primary);
  --cl-key: var(--background-secondary);
  --cl-key-line: color-mix(in srgb, var(--text-primary) 92%, var(--background-secondary));
  --cl-key-w: 1;
  --cl-halo: var(--background-tertiary);
  --cl-glow-o: 0; --cl-flow: var(--background-accent); --cl-flow-o: .85;
  --cl-haze: var(--text-primary); --cl-z1: .03; --cl-z2: .01;
  --cl-q1: .1; --cl-q2: .05; --cl-qm: .6;
  --cl-t1: .2; --cl-t2: .1;
  --cl-d1: .12; --cl-d2: .05; --cl-shd-d: inline; --cl-ptl-d: inline;
  --cl-sun-s1: .44; --cl-sun-s2: .14; --cl-sun-s3: .19; --cl-sun-s4: .07;
  --cl-ok-fill: url(#cl-g-pearl);
  --cl-wait-fill: url(#cl-g-wpearl);
  --cl-okpearl: color-mix(in srgb, var(--ok) 42%, var(--background-secondary));
  --cl-warnpearl: color-mix(in srgb, var(--warn-fg) 45%, var(--background-secondary));
  --cl-run-fill: color-mix(in srgb, var(--run) 14%, var(--background-secondary));
  --cl-bad-fill: color-mix(in srgb, var(--fail) 11%, var(--background-secondary));
  --cl-idle-fill: var(--background-secondary); --cl-idle-line: var(--text-secondary);
  --cl-hub-fill: var(--background-secondary); --cl-hub-line: var(--text-primary);
  --cl-marks-filter: url(#cl-soft); --cl-soft-a: .3; --cl-thr-filter: url(#cl-ink); --cl-ink-a: .18;
  --cl-sun-rim: color-mix(in srgb, var(--background-accent) 55%, transparent);
  --cl-lit: var(--link-color); --cl-lit-g: .35; --cl-lit-in: color-mix(in srgb, var(--link-color) 50%, var(--text-primary));
  --cl-pop-shadow: var(--shadow-lift);
  --cl-fd: inline; --cl-fk-o: 1;`;

// Variables of dark: the accepted values, plus the switches that turn off what only light has.
export const DARK = `
  --cl-stage-0: color-mix(in srgb, var(--background-tertiary) 52%, var(--background-primary));
  --cl-stage-1: var(--background-primary);
  --cl-thr: color-mix(in srgb, var(--text-primary) 82%, var(--background-primary));
  --cl-root: var(--text-accent);
  --cl-twig: color-mix(in srgb, var(--text-primary) 94%, var(--background-primary));
  --cl-fk: var(--text-primary);
  --cl-key: var(--background-primary);
  --cl-halo: color-mix(in srgb, var(--background-tertiary) 30%, var(--background-primary));
  --cl-glow-o: 1; --cl-flow: var(--text-primary); --cl-flow-o: .5;
  --cl-haze: var(--text-primary); --cl-z1: .24; --cl-z2: .07;
  --cl-q1: .22; --cl-q2: .1; --cl-qm: .55;
  --cl-sun-s1: .6; --cl-sun-s2: .17; --cl-sun-s3: .13; --cl-sun-s4: .04;
  --cl-ok-fill: url(#cl-g-dot);
  --cl-wait-fill: url(#cl-g-wdot);
  --cl-run-fill: color-mix(in srgb, var(--run) 24%, var(--background-primary));
  --cl-bad-fill: color-mix(in srgb, var(--fail) 22%, var(--background-primary));
  --cl-idle-fill: color-mix(in srgb, var(--text-secondary) 12%, var(--background-primary)); --cl-idle-line: color-mix(in srgb, var(--text-secondary) 84%, var(--background-primary));
  --cl-hub-fill: var(--text-primary); --cl-hub-line: transparent;
  --cl-marks-filter: none; --cl-soft-a: 0; --cl-thr-filter: none; --cl-ink-a: 0;
  --cl-sun-rim: transparent;
  --cl-pop-shadow: 0 18px 44px color-mix(in srgb, var(--background-primary) 75%, transparent);
  --cl-fd: none; --cl-fk-o: 1;
  --cl-vig: transparent; --cl-key-line: transparent; --cl-key-w: 0;
  --cl-tw-ok: color-mix(in srgb, var(--text-primary) 94%, var(--background-primary));
  --cl-tw-run: color-mix(in srgb, var(--text-primary) 94%, var(--background-primary));
  --cl-tw-bad: color-mix(in srgb, var(--text-primary) 94%, var(--background-primary));
  --cl-tw-mute: color-mix(in srgb, var(--text-primary) 94%, var(--background-primary));
  --cl-t1: 0; --cl-t2: 0; --cl-d1: 0; --cl-d2: 0; --cl-shd-d: none; --cl-ptl-d: none;
  --cl-okpearl: var(--ok); --cl-warnpearl: var(--warn-fg);
  --cl-lit: var(--link-color); --cl-lit-g: .5; --cl-lit-in: var(--text-primary);`;

export const THEME_CSS = `.cl-artmap{${LIGHT}\n}\n.cl-artmap[data-theme="dark"]{${DARK}\n}\n`;

// Every rule of the picture; reads the variables above and the tokens of the host.
export const ART_RULES = `.cl-defs{position:absolute;width:0;height:0;overflow:hidden}
/* stage: the picture gets its own field inside the card (paper in light, night in dark); light adds a cool rim so the warm core reads as light */
.cl-stage{position:relative;border-radius:14px;border:1px solid var(--cl-stage-bd);overflow:hidden;
  background:radial-gradient(ellipse 92% 88% at 50% 46%, transparent 58%, var(--cl-vig) 100%), radial-gradient(ellipse 72% 70% at 50% 50%, var(--cl-stage-0) 0%, var(--cl-stage-1) 100%)}
.cl-artcore .cl-stage{max-width:600px;margin:0 auto}
.cl-art{overflow:visible}
.cl-defs .st-ok{stop-color:var(--ok)} .cl-defs .st-run{stop-color:var(--run)} .cl-defs .st-bad{stop-color:var(--fail)}
.cl-defs .st-warn{stop-color:var(--warn-fg)} .cl-defs .st-ink{stop-color:var(--text-primary)}
.cl-defs .st-a1{stop-opacity:.5} .cl-defs .st-a2{stop-opacity:.13} .cl-defs .st-a0{stop-opacity:0} .cl-defs .st-h1{stop-opacity:.32}
.cl-defs .st-okhot{stop-color:color-mix(in srgb, var(--ok) 42%, var(--text-primary))}
.cl-defs .st-warnhot{stop-color:color-mix(in srgb, var(--warn-fg) 45%, var(--text-primary))}
.cl-defs .st-okpearl{stop-color:var(--cl-okpearl)} .cl-defs .st-warnpearl{stop-color:var(--cl-warnpearl)}
.cl-defs .st-sun{stop-color:var(--background-accent)} .cl-defs .st-sunhot{stop-color:color-mix(in srgb, var(--background-accent) 52%, var(--text-on-accent))}
.cl-defs .st-s1{stop-opacity:var(--cl-sun-s1)} .cl-defs .st-s2{stop-opacity:var(--cl-sun-s2)} .cl-defs .st-s3{stop-opacity:var(--cl-sun-s3)} .cl-defs .st-s4{stop-opacity:var(--cl-sun-s4)}
.cl-defs .st-haze{stop-color:var(--cl-haze)} .cl-defs .st-z1{stop-opacity:var(--cl-z1)} .cl-defs .st-z2{stop-opacity:var(--cl-z2)}
.cl-defs .st-pok{stop-color:var(--ok)} .cl-defs .st-prun{stop-color:var(--run)} .cl-defs .st-pbad{stop-color:var(--fail)}
.cl-defs .st-pwarn{stop-color:var(--warn-fg)} .cl-defs .st-pmute{stop-color:var(--text-secondary)}
.cl-defs .st-q1{stop-opacity:var(--cl-q1)} .cl-defs .st-q2{stop-opacity:var(--cl-q2)}
.cl-defs .st-t1{stop-opacity:var(--cl-t1)} .cl-defs .st-t2{stop-opacity:var(--cl-t2)}
.cl-defs .st-d1{stop-opacity:var(--cl-d1)} .cl-defs .st-d2{stop-opacity:var(--cl-d2)}
.cl-defs .st-flow{stop-color:var(--cl-flow)} .cl-defs .st-g1{stop-opacity:.95} .cl-defs .st-g2{stop-opacity:.4}
.cl-defs .st-root{stop-color:var(--cl-root)} .cl-defs .st-thr{stop-color:var(--cl-thr)}
.cl-defs .fl-soft{flood-color:var(--text-primary);flood-opacity:var(--cl-soft-a)}
.cl-defs .fl-ink{flood-color:var(--text-primary);flood-opacity:var(--cl-ink-a)}
.cl-defs .mk{mask-type:alpha} .cl-defs .mk-p{fill:none;stroke:var(--text-primary);stroke-width:5;stroke-linecap:round}
/* light and depth: sun, haze, state-tinted pools per fork (nebula in dark, watercolour in light); light only: lift shadow and colour petals */
.cl-art .haze{fill:url(#cl-g-haze)}
.cl-art .pool-ok{fill:url(#cl-g-pok)} .cl-art .pool-run{fill:url(#cl-g-prun)} .cl-art .pool-bad{fill:url(#cl-g-pbad)}
.cl-art .pool-warn{fill:url(#cl-g-pwarn)} .cl-art .pool-mute{fill:url(#cl-g-pmute);opacity:var(--cl-qm)}
.cl-art .ptl{display:var(--cl-ptl-d)} .cl-art .ptl-ok{fill:url(#cl-g-tok)} .cl-art .ptl-run{fill:url(#cl-g-trun)} .cl-art .ptl-bad{fill:url(#cl-g-tbad)}
.cl-art .ptl-warn{fill:url(#cl-g-twarn)} .cl-art .ptl-mute{fill:url(#cl-g-tmute);opacity:var(--cl-qm)}
.cl-art .shd{display:var(--cl-shd-d);fill:url(#cl-g-shd)}
.cl-art .sun-x{fill:url(#cl-g-sunx)} .cl-art .sun-h{fill:url(#cl-g-sunh)} .cl-art .sun-d{fill:url(#cl-g-sun)}
.cl-art .sun-rim{fill:none;stroke:var(--cl-sun-rim);stroke-width:1}
.cl-art .glows{opacity:var(--cl-glow-o);mix-blend-mode:screen}
.cl-art .gl-ok{fill:url(#cl-g-ok)} .cl-art .gl-run{fill:url(#cl-g-run)} .cl-art .gl-bad{fill:url(#cl-g-bad)} .cl-art .gl-warn{fill:url(#cl-g-warn)} .cl-art .gl-hub{fill:url(#cl-g-hub)}
/* threads (team / folder), fork twigs, twigs; light: twigs touched by their state colour */
.cl-art .thr{stroke:none;filter:var(--cl-thr-filter)} .cl-art .thr-leg{fill:var(--cl-thr);filter:none}
.cl-art .thr-gl{filter:url(#cl-blur);opacity:.55}
.cl-art .ftw{fill:none;stroke:var(--cl-thr);stroke-width:1.5;stroke-linecap:round}
.cl-art .twg{fill:none;stroke:var(--cl-twig);stroke-width:1.1;stroke-linecap:round}
.cl-art .ftw.t-ok,.cl-art .twg.t-ok{stroke:var(--cl-tw-ok)} .cl-art .ftw.t-run,.cl-art .twg.t-run{stroke:var(--cl-tw-run)}
.cl-art .ftw.t-bad,.cl-art .twg.t-bad{stroke:var(--cl-tw-bad)} .cl-art .ftw.t-mute,.cl-art .twg.t-mute{stroke:var(--cl-tw-mute)}
.cl-art .twg-s{stroke-width:1.35}
.cl-art .fk{fill:var(--cl-fk);opacity:var(--cl-fk-o)}
/* light theme: the fork node is a pastel disc in its state colour around an ink dot (Polinode hubs); decorative — the marks carry the state */
.cl-art .fd{display:var(--cl-fd);stroke:none}
.cl-art .fd-ok{fill:color-mix(in srgb, var(--ok) 20%, var(--background-secondary))}
.cl-art .fd-run{fill:color-mix(in srgb, var(--run) 20%, var(--background-secondary))}
.cl-art .fd-bad{fill:color-mix(in srgb, var(--fail) 18%, var(--background-secondary))}
.cl-art .fd-mute{fill:color-mix(in srgb, var(--text-secondary) 12%, var(--background-secondary))}
/* team node and queue ring (teams of 5+) */
.cl-art .hb{fill:var(--cl-hub-fill);stroke:var(--cl-hub-line);stroke-width:1.6}
.cl-art .qr{fill:none;stroke-width:2.2}
.cl-art .qr-key{fill:none;stroke:var(--cl-stage-1);stroke-width:5.5}
.cl-art .qring-g{fill:none;stroke-width:7;stroke-opacity:.2;opacity:var(--cl-glow-o)}
.cl-art .q-ok{stroke:var(--ok)} .cl-art .q-wait{stroke:var(--warn-fg)} .cl-art .q-bad{stroke:var(--fail)}
/* marks: colour is state only; shape is who works on it; the key disc keeps every mark against the stage colour.
   light: the key is a paper chip with a fine ink rim, so watercolour may lie under the cluster */
.cl-art .marks{filter:var(--cl-marks-filter)}
.cl-art .m-key{fill:var(--cl-key);stroke:var(--cl-key-line);stroke-width:var(--cl-key-w)}
.cl-art .m-ok{fill:var(--cl-ok-fill)}
.cl-art .m-run{fill:var(--cl-run-fill);stroke:var(--run);stroke-width:2}
.cl-art .m-bad{fill:var(--cl-bad-fill);stroke:var(--fail);stroke-width:1.7}
.cl-art .m-x{fill:none;stroke:var(--fail);stroke-width:1.6;stroke-linecap:round}
.cl-art .m-idle{fill:var(--cl-idle-fill);stroke:var(--cl-idle-line);stroke-width:1.5;stroke-dasharray:2.4 2}
.cl-art .m-done{fill:var(--cl-idle-fill);stroke:var(--cl-idle-line);stroke-width:1.6}
.cl-art .m-wait{fill:var(--cl-wait-fill)}
.cl-art .m-wring{fill:none;stroke:var(--warn-fg);stroke-width:1.6}
.cl-art .m-glyph{fill:var(--fail);font-weight:700;text-anchor:middle;dominant-baseline:central;font-family:var(--font-sans)}
.cl-art .m-hl{fill:none;stroke:var(--link-color);stroke-width:2.2}
.cl-art .pulse{fill:none;stroke:var(--run);stroke-width:1;opacity:calc(.4 * var(--cl-glow-o))}
.cl-art .pulse-w{stroke:var(--warn-fg)}
.cl-art .more circle{fill:var(--cl-key);stroke:var(--text-secondary);stroke-width:1.3}
.cl-art .more text{font-size:11px;font-weight:600;fill:var(--text-primary);text-anchor:middle;dominant-baseline:central}
/* a card in focus: the rest of the map is context, dimmed and unlit */
.cl-art .dim{opacity:.3}
/* stale data (Jira busy): the picture keeps full contrast but loses its light and motion */
.cl-map.cl-artmap.stale .cl-mapsvg{opacity:1}
.cl-artmap.stale .glows,.cl-artmap.stale .haze,.cl-artmap.stale .pool,.cl-artmap.stale .ptl,.cl-artmap.stale .shd,.cl-artmap.stale .flow-w,.cl-artmap.stale .pulse,.cl-artmap.stale .orb,.cl-artmap.stale .qring-g,.cl-artmap.stale .sun-x{display:none}
.cl-artmap.stale .sun-h{opacity:.35}
/* labels without boxes; a thin underlay in the stage colour only for legibility */
.cl-art .lb-n,.cl-art .lb-s,.cl-art .lb-core,.cl-art .lb-cores,.cl-art .lb-c1,.cl-art .lb-c2{paint-order:stroke;stroke:var(--cl-halo);stroke-width:4.5px;stroke-linejoin:round;font-family:var(--font-sans)}
.cl-art .lb-n{font-size:15px;font-weight:600;fill:var(--text-primary);letter-spacing:-.005em}
.cl-art .lb-s{font-size:12.5px;fill:var(--text-secondary)}
.cl-art .lb-core{font-size:15px;font-weight:600;fill:var(--text-primary);text-anchor:middle}
.cl-art .lb-cores{font-size:12.5px;fill:var(--text-secondary);text-anchor:middle}
.cl-art .lb-c1{font-size:12px;fill:var(--text-primary)} .cl-art .lb-c2{font-size:11px;fill:var(--text-secondary)}
.cl-art .lead{stroke:var(--cl-twig);stroke-width:1;fill:none}
/* ── v5 behaviour: every leaf is its own target (invisible 24 px pad), one Tab stop per cluster (the hub), lit path to the core ── */
.cl-art .hit,.cl-art .lhit,.cl-art .hhit{fill:transparent;stroke:none}
.cl-art .lf,.cl-art .hubb{cursor:pointer;outline:none}
.cl-art .lhit,.cl-art .hhit{vector-effect:non-scaling-stroke}
.cl-art .lf.on .lhit{stroke:var(--cl-lit-in);stroke-width:1.6}
.cl-art .lf:focus-visible .lhit,.cl-art .hubb:focus-visible .hhit{stroke:var(--cl-lit-in);stroke-width:2.4}
.cl-art .hubb:hover .hhit,.cl-art .br.act.hubon .hhit{stroke:var(--cl-lit-in);stroke-width:1.6}
.cl-art .br.act .lb-n{text-decoration:underline;text-underline-offset:3px}
.cl-art .twg.on,.cl-art .ftw.on{stroke:var(--cl-lit-in);stroke-width:2}
.cl-art .lit-thr{fill:none;stroke:var(--cl-lit);stroke-width:2.4;stroke-linecap:round;opacity:0;pointer-events:none}
.cl-art .lit-thr-g{fill:none;stroke:var(--cl-lit);stroke-width:9;stroke-linecap:round;filter:url(#cl-blur);opacity:0;pointer-events:none}
.cl-art .lit-thr.act{opacity:1} .cl-art .lit-thr-g.act{opacity:var(--cl-lit-g)}
.cl-art .bridge{fill:none;stroke:var(--cl-lit);stroke-width:2.4;stroke-linecap:round;pointer-events:none}
/* the other clusters go quiet: their light layers switch off (opacity only on light, never on marks or lines, so contrast holds) */
.cl-art.act-on .haze:not(.act),.cl-art.act-on .pool:not(.act),.cl-art.act-on .ptl:not(.act),.cl-art.act-on .shd:not(.act){opacity:.2}
.cl-art.act-on .glows[data-b]:not(.act),.cl-art.act-on .br:not(.act) .glows,.cl-art.act-on .br:not(.act) .orb{opacity:0}
.cl-art.act-on .flow-w:not(.act),.cl-art.act-on .br:not(.act) .pulse{visibility:hidden}
/* compact picture (phone, half columns): a tap opens the cluster at full size; until then the cluster is the target */
.cl-art.compact:not(.zoomed) .lf,.cl-art.compact:not(.zoomed) .hubb{pointer-events:none}
.cl-zoomout{position:absolute;top:8px;left:8px;z-index:6}
/* leaf and branch tip: hoverable, the Escape key dismisses it without moving focus (WCAG 1.4.13) */
.cl-ltip{position:absolute;z-index:30;max-width:248px;background:var(--background-secondary);border:1px solid var(--border-primary);border-radius:12px;
  padding:8px 12px 9px;box-shadow:var(--cl-pop-shadow);font-size:var(--font-size-xs);line-height:1.4;color:var(--text-secondary);font-family:var(--font-sans)}
.cl-ltip .hd{display:flex;align-items:center;gap:8px}
.cl-ltip b{color:var(--text-primary);font-weight:600;font-size:var(--font-size-s)}
.cl-ltip .l2{display:block;color:var(--text-primary);margin-top:2px}
.cl-ltip .ln{display:block}
.cl-ltip .sw{width:11px;height:11px;flex:none;border-radius:50%;box-sizing:border-box}
.cl-ltip .sw.q{border-radius:3px} .cl-ltip .sw.none{display:none}
.cl-ltip .sw.working{background:var(--ok)} .cl-ltip .sw.waiting{background:var(--warn-fg)}
.cl-ltip .sw.review{border:2px solid var(--run)} .cl-ltip .sw.blocked,.cl-ltip .sw.failed,.cl-ltip .sw.burning{border:2px solid var(--fail)}
.cl-ltip .sw.idle{border:1.5px dashed var(--text-secondary)} .cl-ltip .sw.done{border:1.5px solid var(--text-secondary)}
/* legend icons */
.cl-leg{display:inline-block;flex:none;overflow:visible}
.cl-leg .thr.bead circle{fill:var(--cl-thr)}
.cl-leg .m-key{stroke:none}
/* motion only when allowed and only transform / opacity; the still frame is the product shot.
   Working leaves: an orbit arc, each with its own phase and speed; flow: a glint runs from the core along threads to clusters with work in progress */
.cl-art .orb,.cl-art .glint{display:none}
.cl-art .orb-c{fill:none;stroke:var(--ok);stroke-width:1.5;stroke-dasharray:24 76;stroke-linecap:round}
.cl-art .glint{fill:url(#cl-g-glint)}
@media (prefers-reduced-motion: no-preference){
  .cl-art .sun-x{animation:cl-breathe 7s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
  .cl-art.breathe .sun-h{animation:cl-breathe 2.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
  .cl-art .pulse{animation:cl-pulse 2.8s ease-out infinite;transform-box:fill-box;transform-origin:center}
  .cl-art .orb{display:inline;animation:cl-orbit 4.4s linear infinite;transform-box:fill-box;transform-origin:center}
  .cl-art .glint{display:inline;animation:cl-glint 4.6s cubic-bezier(.45,0,.55,1) infinite}
  .cl-art .haze,.cl-art .pool,.cl-art .ptl,.cl-art .shd,.cl-art .glows,.cl-art .orb,.cl-art .lit-thr,.cl-art .lit-thr-g{transition:opacity .28s ease}
  .cl-ltip{transition:opacity .14s ease}
}
@keyframes cl-breathe{50%{transform:scale(1.07);opacity:.82}}
@keyframes cl-pulse{0%{transform:scale(.85);opacity:.7}100%{transform:scale(2);opacity:0}}
@keyframes cl-orbit{to{transform:rotate(360deg)}}
@keyframes cl-glint{0%{transform:translate(var(--x0),var(--y0));opacity:0}9%{opacity:var(--cl-flow-o)}22%{transform:translate(var(--x1),var(--y1))}38%{transform:translate(var(--x2),var(--y2))}54%{transform:translate(var(--x3),var(--y3))}66%{transform:translate(var(--x4),var(--y4));opacity:var(--cl-flow-o)}74%,100%{transform:translate(var(--x4),var(--y4));opacity:0}}
/* branch window: the same .portal-card look, softer shadow, a neat bar chart; v5: the direction line (board key + leaves by state) */
.cl-artmap .cl-pop{width:320px;border-radius:16px;padding:16px 18px;box-shadow:var(--cl-pop-shadow)}
.cl-artmap .cl-pop h3{font-size:var(--font-size-m)}
.cl-pop .cl-dir{font-size:var(--font-size-xs);color:var(--text-primary);margin:3px 0 2px}
.cl-bars{margin-top:2px}
.cl-bars .sh{display:flex;justify-content:space-between;gap:8px;font-size:var(--font-size-xs);color:var(--text-secondary)}
.cl-bars .sh b{color:var(--text-primary);font-weight:600}
.cl-bars svg{display:block;width:100%;height:46px;margin-top:6px}
.cl-bars .bar{fill:var(--text-secondary)} .cl-bars .bar.now{fill:var(--link-color)}
.cl-bars .base{stroke:var(--border-primary);stroke-width:1}
.cl-bars .ax{display:flex;justify-content:space-between;font-size:11px;color:var(--text-secondary);margin-top:3px}
`;

export const ART_CSS = `/* ── Crewload v5 picture "Bloom" (local extension cl-art). Webappski tokens only: var(), opacity, color-mix. No new hex.
   Dark theme = v4 values; v5 adds behaviour only. Light theme = paper, ink and watercolour. ── */
${THEME_CSS}${ART_RULES}`;
