// The base rules of the map: what the page of the mock keeps in its base sheet and the picture needs next to its own CSS (art.ts) —
// the container of the picture, the list that takes its place on a narrow screen, the window of a branch, the buttons and marks they use.
// Carried from the base sheet of the accepted mock by a script, line for line; the stamp below says which lines and from which file.
// The page puts MAP_CSS before ART_CSS, the order of the mock's page (base sheet, then the sheet of the picture).
//
// Every selector begins with a class of the module or with the root of the picture, so the page that holds the picture is not restyled:
// the rules the mock keeps on the whole page (the pointer of the click targets, two utility classes) sit behind :where(.cl-artmap),
// which weighs the same as the bare selector. The base resets (headings, paragraphs, lists, buttons) are the host's, like the tokens.
// The last three rules are not lines of the mock: they are the three inline styles of the mock's window markup (N4-23), written as rules
// under .cl-pop .cl-acts so that the markup of the window carries no style of its own. The stamp names them in `moved`.
// Comments inside the strings are in English: the strings go into the HTML.

// Which sheet the rules come from and which of its lines were carried or left behind (the numbers are lines of lib.mjs of the mock).
export const MAP_CSS_STAMP = {
  source: 'BASE_CSS of the accepted mock, file lib.mjs',
  sha256: '10fdcb7c5725b3b450d0d47b67ed1090c0d7dde4f9501e5036a71953db5398e8',
  carried: '97,295-296,299-305,318-320,322-323,325,328-333,335,338-344,353-355,360-363',
  left: '97 .xs (not drawn); 306-317 wheel of the first map (ray hub qring bdg lbl core: the module draws none of these classes); 321 324 326-327 334 336 first-map marks (s-run dash hl twig, the focus of a hub, a dimmed group: none emitted); 337 stale (no option reaches the markup); 345-351 sparkline and the closing rule of the first map (the window draws bars or one sentence); 359 drawer; 382 .pulse (the rule of the picture overrides its only property)',
  moved: 'N4-23: the three inline styles of the window markup of the mock (ul.cl-acts margin-top:8px, the button of a line font-weight:400, the closing p.cl-sub margin-top:6px) are rules under .cl-pop .cl-acts, not lines of lib.mjs; the check against the mock strips exactly those three from its markup and counts them',
} as const;

export const MAP_CSS = `:where(.cl-artmap) .t2{color:var(--text-secondary)}
:where(.cl-artmap) .sm{font-size:var(--font-size-s)}
/* buttons and marks the picture, its window and its list use */
.cl-lk{background:none;border:0;padding:0;font:inherit;font-weight:600;color:var(--link-color);text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1.5px;cursor:pointer;min-height:24px;text-align:left}
.cl-ic{display:inline-block;vertical-align:-2px}
.cl-map{position:relative;container-type:inline-size}
.cl-mapsvg{width:100%;height:auto;display:block;overflow:visible}
.cl-mapsvg.compact{display:none}
.cl-blist{display:none;margin:12px 0 0;padding:0;list-style:none}
@container (max-width:720px){.cl-mapsvg.wide{display:none}.cl-mapsvg.compact{display:block}.cl-blist{display:block}.cl-pop{position:static!important;transform:none!important;width:auto!important;margin-top:12px}}
.cl-mapsvg text{font-family:var(--font-sans);fill:var(--text-primary)}
.cl-mapsvg .t2{fill:var(--text-secondary)}
.cl-mapsvg .f-ok{fill:var(--ok)} .cl-mapsvg .f-wait{fill:var(--warn-fg)} .cl-mapsvg .f-t2{fill:var(--text-secondary)}
.cl-mapsvg .s-wait{fill:none;stroke:var(--warn-fg);stroke-width:1.6}
.cl-mapsvg .s-t2{fill:var(--background-secondary);stroke:var(--text-secondary);stroke-width:1.6}
.cl-mapsvg .s-bad{fill:var(--background-secondary);stroke:var(--fail);stroke-width:1.8}
.cl-mapsvg .x-bad{stroke:var(--fail);stroke-width:1.8;stroke-linecap:round}
.cl-mapsvg .glyph{font-size:9.5px;font-weight:700;text-anchor:middle;dominant-baseline:central;fill:var(--fail)!important}
.cl-mapsvg .cap rect{fill:var(--background-secondary);stroke:var(--text-secondary);stroke-width:1}
.cl-mapsvg .cap .l1{font-size:12px} .cl-mapsvg .cap .l2{font-size:11px;fill:var(--text-secondary)}
.cl-mapsvg .lead{stroke:var(--text-secondary);stroke-width:1}
.cl-mapsvg .more circle{fill:var(--background-tertiary);stroke:var(--text-secondary);stroke-width:1.2} .cl-mapsvg .more text{font-size:11px;font-weight:600;text-anchor:middle;dominant-baseline:central}
.cl-mapsvg .hit{fill:transparent}
:where(.cl-artmap) [data-branch],:where(.cl-artmap) [data-card],:where(.cl-artmap) [data-task]{cursor:pointer;outline:none}
:where(.cl-artmap) [data-card]:focus-visible .hit,:where(.cl-artmap) [data-task]:focus-visible .hit{stroke:var(--link-color);stroke-width:2}
/* branch window */
.cl-pop{position:absolute;z-index:20;width:300px;background:var(--background-secondary);border:1px solid var(--border-primary);border-radius:var(--radius-l);padding:12px 16px;box-shadow:var(--shadow-card);font-size:var(--font-size-s)}
.cl-pop h3{font-size:var(--font-size-s)} .cl-pop .cl-sub{color:var(--text-secondary);font-size:var(--font-size-xs);margin-top:2px}
.cl-cells{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}
.cl-cells div{background:var(--background-tertiary);border-radius:8px;padding:6px 8px}
.cl-cells i{display:block;font-style:normal;font-size:11.5px;color:var(--text-secondary)}
.cl-cells b{font-size:var(--font-size-m);font-weight:600;color:var(--heading-color)}
/* the list of the branches that takes the place of the picture on a narrow screen */
.cl-bl{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--border-primary)}
.cl-bl:first-child{border-top:0}
.cl-bx{flex:1;min-width:0}
/* the lines of the leaves inside the window of a branch */
.cl-acts{list-style:none;padding:0;margin:6px 0 0}
.cl-acts li{display:flex;gap:10px;padding:5px 0;border-top:1px solid var(--border-primary);font-size:var(--font-size-s)}
.cl-acts li:first-child{border-top:0}
.cl-acts .m{flex:none;min-width:70px;color:var(--text-secondary)}
/* the three inline styles of the mock window markup, as rules inside the window (N4-23) */
.cl-pop .cl-acts{margin-top:8px}
.cl-pop .cl-acts .cl-lk{font-weight:400}
.cl-pop .cl-acts + .cl-sub{margin-top:6px}
`;
