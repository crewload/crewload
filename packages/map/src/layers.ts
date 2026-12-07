// The markup of the picture, drawn from its layout: the light of the scene, the threads, the branches with their leaves,
// the words and the windows. The order of the layers is the order of drawing, so the order of the string is the picture.
// Colour is only a CSS class here (art.ts holds the values). Every text and every id goes through `esc`, the words of a window
// too (they go through `windowHtml`): the caller gives data, never markup.
import type { NodeState, Theme } from './types.js';
import { PULSE, qpt, qtan, subTree } from './geometry.js';
import type { Branch, Layout, LayoutInput, LabelSpot, Leaf, Pt, SubLeaf } from './geometry.js';
import { defs, glow, POOL, sun, tmark } from './marks.js';
import { esc, f1, nodeAttr, rng } from './svg.js';
import { joinTip } from './tip.js';
import { listHtml } from './list.js';
import { windowHtml } from './window.js';

export interface DrawInput extends Pick<LayoutInput, 'core' | 'aria' | 'stale' | 'list'> {
  // The theme goes on the root of the picture; the CSS of the picture is bound to that root.
  readonly theme: Theme;
  // The id of the branch whose window is drawn open (without `hidden`); the others stay closed. The adapter refuses an id that opens nothing.
  readonly open?: string;
  // The markup of the legend, ready (legend.ts): it stands last inside the root, after the stage, the list, the windows and the proxies.
  readonly legend?: string;
}

// A small leaf drawn as a leaf of its own: it has an id made from its parent. A node below a small leaf names the `data-lf` of its parent in `up`.
type Sub = SubLeaf & { readonly id: string; readonly up?: string };

interface Spot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly st: NodeState;
  readonly tip?: readonly string[] | undefined;
  readonly aria?: string | undefined;
}

const req = <T>(v: T | null | undefined, what: string): T => {
  if (v === undefined || v === null) throw new Error(`map: ${what} is missing in the layout`);
  return v;
};

const edgeOf = (from: Pt, to: Pt, r: number): Pt => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const L = Math.hypot(dx, dy) || 1;
  return { x: from.x + (dx / L) * r, y: from.y + (dy / L) * r };
};

// A curve between two points, bent to one side by `bend` (a share of the distance).
const curve = (a: Pt, c: Pt, bend: number, cls: string, attrs = ''): string => {
  const mx = (a.x + c.x) / 2;
  const my = (a.y + c.y) / 2;
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  return `<path class="${cls}"${attrs} d="M${f1(a.x)} ${f1(a.y)}Q${f1(mx - dy * bend * 0.25)} ${f1(my + dx * bend * 0.25)} ${f1(c.x)} ${f1(c.y)}"/>`;
};

// The twigs of what hangs on a node, level after level: from the node to each child, then from each child to its own. `from` is the node, `lf` its
// `data-lf`, `start` how far from its centre the twig starts. The end of a twig is the one of a small leaf (4); below a small leaf the start is 4 as well.
const twigsOf = (from: Pt, lf: string, list: readonly SubLeaf[], start: number): string =>
  list.map((q) => {
    const id = `${lf}-s${q.k}`;
    return curve(edgeOf(from, q, start), edgeOf(q, from, 4), 0, 'twg', ` data-l="${esc(id)}"`) + (q.kids === undefined ? '' : twigsOf(q, id, q.kids, 4));
  }).join('');

// The ring that runs round a leaf that moves; the seed makes the speed and the phase of that leaf its own.
const orbit = (x: number, y: number, r: number, seed: string): string => {
  const R2 = rng(`orbit-${seed}`);
  return `<g class="orb" style="animation-duration:${f1(3.6 + R2() * 2.6)}s;animation-delay:-${f1(R2() * 6)}s"><circle class="orb-c" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" pathLength="100"/></g>`;
};

const tipAttr = (p: { readonly tip?: readonly string[] | undefined }): string => (p.tip ? ` data-tip="${esc(joinTip(p.tip))}"` : '');

const label = (L: LabelSpot, name: string, sub: string | undefined): string =>
  `<text class="lb-n" x="${f1(L.x)}" y="${f1(L.y)}" text-anchor="${L.anchor}">${esc(name)}</text>`
  + (sub ? `<text class="lb-s" x="${f1(L.x)}" y="${f1(L.y + 17)}" text-anchor="${L.anchor}">${esc(sub)}</text>` : '');

// The path of the thread of a branch, from the core to its end: the one a lit path and a mask follow.
const centre = (b: Branch): string => `M${f1(b.p0.x)} ${f1(b.p0.y)}Q${f1(b.c.x)} ${f1(b.c.y)} ${f1(b.th.end.x)} ${f1(b.th.end.y)}`;

// The thread: a body that thins towards the branch, or a string of beads when nothing moved on that branch.
const thread = (b: Branch): string => {
  const { wAt, end } = b.th;
  const id = esc(b.id);
  if (!b.going) {
    const len = Math.hypot(end.x - b.p0.x, end.y - b.p0.y) * 1.02;
    let s = '';
    for (let L = 4; L < len - 3; L += 8.5) {
      const t = L / len;
      const p = qpt(b.p0, b.c, end, t);
      s += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(Math.max(1.1, wAt(t) / 2))}"/>`;
    }
    return `<g class="thr bead" data-b="${id}" style="fill:url(#cl-th-${id})">${s}</g>`;
  }
  const Lft: string[] = [];
  const Rgt: string[] = [];
  const N = 44;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const p = qpt(b.p0, b.c, end, t);
    const g = qtan(b.p0, b.c, end, t);
    const w = wAt(t) / 2;
    Lft.push(`${f1(p.x - g.y * w)} ${f1(p.y + g.x * w)}`);
    Rgt.push(`${f1(p.x + g.y * w)} ${f1(p.y - g.x * w)}`);
  }
  const d = `M${Lft.join('L')}L${Rgt.reverse().join('L')}Z`;
  return `<g class="glows" data-b="${id}"><path class="thr-gl" style="fill:url(#cl-th-${id})" d="${d}"/></g><path class="thr" style="fill:url(#cl-th-${id})" d="${d}"/>`;
};

// The flow: a glint creeps along the thread from the core to the branch; the thread is its mask, only transform and opacity move.
const glint = (b: Branch, i: number): string => {
  const v = [0, 0.25, 0.5, 0.75, 1]
    .map((t, k) => {
      const p = qpt(b.p0, b.c, b.th.end, t);
      return `--x${k}:${f1(p.x)}px;--y${k}:${f1(p.y)}px`;
    })
    .join(';');
  const id = esc(b.id);
  return `<g class="flow-w" data-b="${id}" mask="url(#cl-mk-${id})"><circle class="glint" cx="0" cy="0" r="15" style="${v};animation-delay:-${f1((i * 1.37) % 4.6)}s"/></g>`;
};

// A leaf is an object of its own: an invisible disc that takes the hit, the mark, and the light or the ring that moves.
const leaf = (DR: number, p: Leaf, inner: string, { card = false, sub }: { card?: boolean; sub?: Sub } = {}): string => {
  const s: Spot = sub ?? p;
  return `<g class="lf${sub ? ' lf-sub' : ''}" data-lf="${esc(s.id)}"${nodeAttr(sub ? sub.nid : p.id, sub ? sub.queue : p.queue)}${p.g && !sub ? ` data-g="${p.g}"` : ''}${card ? ` data-card="${esc(p.id)}"` : ''}${sub ? ` data-parent="${esc(p.id)}"` : ''}${sub?.up === undefined ? '' : ` data-up="${esc(sub.up)}"`}`
    + `${tipAttr(s)} data-sw="${s.st} ${sub ? 'c' : p.shape === 'q' ? 'q' : 'c'}" tabindex="-1" role="button" aria-label="${esc(s.aria || s.tip?.join(', ') || '')}">`
    + `<circle class="lhit" cx="${f1(s.x)}" cy="${f1(s.y)}" r="${f1(sub ? 7 : DR + 4)}"/>${inner}</g>`;
};

// What the page needs to open a branch: its node, the end of its thread, the step between its leaves and the boxes of its marks.
const geomAttrs = (L: Layout, b: Branch, compact: boolean): string => {
  const { DR, caps } = L;
  const lv: readonly Pt[] = [...b.pts, ...b.pts.flatMap(subTree)];
  let md = 999;
  lv.forEach((a, i) => {
    for (const c of lv.slice(i + 1)) md = Math.min(md, Math.hypot(a.x - c.x, a.y - c.y));
  });
  let x0 = b.hub.x - 16;
  let y0 = b.hub.y - 16;
  let x1 = b.hub.x + 16;
  let y1 = b.hub.y + 16;
  for (const p of lv) {
    const r = DR + 7;
    x0 = Math.min(x0, p.x - r);
    y0 = Math.min(y0, p.y - r);
    x1 = Math.max(x1, p.x + r);
    y1 = Math.max(y1, p.y + r);
  }
  if (b.moreAt) {
    x0 = Math.min(x0, b.moreAt.x - 15);
    y0 = Math.min(y0, b.moreAt.y - 15);
    x1 = Math.max(x1, b.moreAt.x + 15);
    y1 = Math.max(y1, b.moreAt.y + 15);
  }
  const bm = [x0, y0, x1, y1];
  let c0 = b.hub.x;
  let c1 = b.hub.y;
  let c2 = b.hub.x;
  let c3 = b.hub.y;
  for (const p of lv) {
    c0 = Math.min(c0, p.x);
    c1 = Math.min(c1, p.y);
    c2 = Math.max(c2, p.x);
    c3 = Math.max(c3, p.y);
  }
  if (!compact) {
    const q = b.L.bx;
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x + q.w);
    y1 = Math.max(y1, q.y + q.h);
  }
  for (const c of caps) {
    if (!compact && b.pts.includes(c.p)) {
      const q = c.bx;
      x0 = Math.min(x0, q.x);
      y0 = Math.min(y0, q.y);
      x1 = Math.max(x1, q.x + q.w);
      y1 = Math.max(y1, q.y + q.h);
    }
  }
  return ` data-hx="${f1(b.hub.x)}" data-hy="${f1(b.hub.y)}" data-te="${f1(b.th.end.x)} ${f1(b.th.end.y)}" data-md="${f1(md)}" data-bb="${[x0, y0, x1, y1].map(f1).join(' ')}" data-bm="${bm.map(f1).join(' ')}" data-bc="${[c0, c1, c2, c3].map(f1).join(' ')}"`;
};

// The two drawings of the picture: `wide` with the words, `compact` without them and cropped to what is drawn.
const svgFor = (L: Layout, o: DrawInput, compact: boolean): string => {
  const { kind, cx, cy, SR, DR, T, coreL, caps, VB } = L;
  const grouped = kind === 'grouped';
  let vb = `${f1(VB.x)} ${f1(VB.y)} ${f1(VB.w)} ${f1(VB.h)}`;
  if (compact) {
    let a0 = Infinity;
    let b0 = Infinity;
    let a1 = -Infinity;
    let b1 = -Infinity;
    const g2 = (x: number, y: number): void => {
      a0 = Math.min(a0, x);
      b0 = Math.min(b0, y);
      a1 = Math.max(a1, x);
      b1 = Math.max(b1, y);
    };
    for (const b of T) {
      for (const p of b.pts) {
        g2(p.x - DR - 5, p.y - DR - 5);
        g2(p.x + DR + 5, p.y + DR + 5);
      }
      g2(b.hub.x - 16, b.hub.y - 16);
      g2(b.hub.x + 16, b.hub.y + 16);
      if (b.moreAt) {
        g2(b.moreAt.x - 16, b.moreAt.y - 16);
        g2(b.moreAt.x + 16, b.moreAt.y + 16);
      }
    }
    g2(cx - 40, cy - 40);
    g2(cx + 40, cy + 40);
    vb = `${f1(a0 - 10)} ${f1(b0 - 10)} ${f1(a1 - a0 + 20)} ${f1(b1 - b0 + 20)}`;
  }
  let s = `<svg class="cl-mapsvg cl-art ${compact ? 'compact' : 'wide'}" viewBox="${vb}"${nodeAttr(o.core.id, o.core.queue)} role="group" aria-label="${esc(o.aria || '')}">`;
  s += `<g aria-hidden="true">`;
  // 1 - the light of the scene: the halo of the core, the haze, the pools of the forks. The lift of the shadow under a cluster
  // and the petals of colour behind the tips of the forks belong to the light theme only (the dark one hides them).
  s += sun(cx, cy, SR, { xl: grouped ? 340 : 280, mid: 70 });
  for (const b of T) s += `<ellipse class="shd" data-b="${esc(b.id)}" cx="${f1(b.lc.x)}" cy="${f1(b.lc.y + b.ext * 0.24)}" rx="${f1(b.ext * 1.15)}" ry="${f1(b.ext * 0.9)}"/>`;
  for (const b of T) s += `<circle class="haze" data-b="${esc(b.id)}" cx="${f1(b.lc.x)}" cy="${f1(b.lc.y)}" r="${f1(b.ext * (1.7 + Math.min(0.5, b.pts.length / 40)))}"/>`;
  for (const b of T) {
    for (const g of b.groups) {
      const pts = g.pts.filter((p) => !p.dim);
      if (!pts.length) continue;
      const id = esc(b.id);
      if (grouped) {
        const gp = POOL[req(g.st, 'the state of a fork')];
        // A watercolour fill under the whole fork, a little outward; a fork with nothing moving has none (paper is quiet).
        if (gp !== 'mute') {
          const Rp = g.single ? DR + 22 : g.B.ext + DR + 30;
          const d = g.single ? 4 : g.B.ext * 0.3;
          s += `<circle class="ptl ptl-${gp}" data-b="${id}" cx="${f1(g.tip.x + g.dir.x * d)}" cy="${f1(g.tip.y + g.dir.y * d)}" r="${f1(Rp)}"/>`;
        }
        s += `<circle class="pool pool-${gp}" data-b="${id}" cx="${f1(g.tip.x)}" cy="${f1(g.tip.y)}" r="${f1(g.single ? DR + 13 : g.B.ext + DR + 12)}"/>`;
      } else {
        for (const p of pts) {
          const pp = POOL[p.st];
          if (pp !== 'mute') {
            const Rp = DR + (p.sp ? 34 : 26);
            const dd = 5;
            const ux = Math.cos(p.ang ?? 0);
            const uy = Math.sin(p.ang ?? 0);
            s += `<circle class="ptl ptl-${pp}" data-b="${id}" cx="${f1(p.x + ux * dd)}" cy="${f1(p.y + uy * dd)}" r="${f1(Rp)}"/>`;
          }
          s += `<circle class="pool pool-${pp}" data-b="${id}" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(DR + (p.sp ? 22 : 15))}"/>`;
        }
      }
    }
  }
  // 2 - the threads, the lit path (the thread up to the core) and the flow.
  for (const b of T) s += thread(b);
  for (const b of T) s += `<path class="lit-thr-g" data-b="${esc(b.id)}" d="${centre(b)}"/><path class="lit-thr" data-b="${esc(b.id)}" d="${centre(b)}"/>`;
  T.filter((b) => b.flow).forEach((b, i) => {
    s += glint(b, i);
  });
  s += `</g>`;
  if (!compact) s += `<g class="lb" aria-hidden="true"><text class="lb-core" x="${f1(coreL.x)}" y="${f1(coreL.y)}">${esc(o.core.t)}</text>${o.core.s ? `<text class="lb-cores" x="${f1(coreL.x)}" y="${f1(coreL.y + 17)}">${esc(o.core.s)}</text>` : ''}</g>`;
  // 3 - the branches: a group each; the one Tab stop is the node (.hubb); the leaves are targets of their own (tabindex -1, arrows);
  // the window opens with Enter and with a click on the branch.
  for (const b of T) {
    s += `<g class="br" data-cl-branch="${esc(b.id)}"${nodeAttr(b.id, b.queue)} role="group" aria-label="${esc(b.groupAria || b.name)}"${b.tipB ? ` data-tip="${esc(joinTip(b.tipB))}"` : ''}${geomAttrs(L, b, compact)}>`;
    s += `<circle class="hit" cx="${f1(b.lc.x)}" cy="${f1(b.lc.y)}" r="${f1(Math.max(24, b.ext * 0.92))}"/>`;
    let tw = '';
    for (const g of b.groups) {
      if (grouped) {
        const tc = ` t-${POOL[req(g.st, 'the state of a fork')]}`;
        const from = req(g.from, 'the start of a fork');
        tw += curve(from, g.single ? edgeOf(g.tip, from, DR + 1) : g.tip, req(g.fbend, 'the bend of a fork'), `ftw${tc}${g.pts.every((p) => p.dim) ? ' dim' : ''}`, ` data-g="${g.st}"`);
        if (!g.single) for (const p of g.pts) tw += curve(edgeOf(g.tip, p, 2.6), edgeOf(p, g.tip, DR + 1), p.bend || 0, `twg${tc}${p.dim ? ' dim' : ''}`, ` data-l="${esc(p.id)}"`);
        if (!g.single) {
          const fd = POOL[req(g.st, 'the state of a fork')];
          tw += `<circle class="fd fd-${fd}" cx="${f1(g.tip.x)}" cy="${f1(g.tip.y)}" r="${f1(req(g.rd, 'the radius of a fork'))}"/><circle class="fk" cx="${f1(g.tip.x)}" cy="${f1(g.tip.y)}" r="2.6"/>`;
        }
      } else {
        for (const p of g.pts) {
          tw += curve(edgeOf(b.hub, p, b.hubR + 1), edgeOf(p, b.hub, DR + 2), p.bend || 0, 'twg twg-s', ` data-l="${esc(p.id)}"`);
          tw += twigsOf(p, p.id, p.sp ?? [], DR + 2);
        }
        if (b.moreAt) tw += curve(edgeOf(b.hub, b.moreAt, b.hubR + 1), edgeOf(b.moreAt, b.hub, 14), 0, 'twg twg-s');
      }
    }
    s += `<g class="twigs">${tw}</g>`;
    const lit = b.pts.filter((p) => !p.dim);
    s += `<g class="glows">${lit.map((p) => glow(p.x, p.y, p.st, DR, p.hl ? 3.6 : 3.1) + subTree(p).map((q) => glow(q.x, q.y, q.st, 3.4, 2.6)).join('')).join('')}<circle class="gl gl-hub" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="17"/></g>`;
    // The node of a branch is the button of the branch (one Tab stop per cluster).
    s += `<g class="hubb" tabindex="0" role="button" aria-label="${esc(b.hubAria || b.aria || b.name)}"><circle class="hhit" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="14"/>`;
    if (b.ring) s += `<circle class="qr-key" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="12.5"/><circle class="qring-g q-${esc(b.ring)}" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="12.5"/><circle class="qr q-${esc(b.ring)}" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="12.5"/>`;
    s += `<circle class="hb" cx="${f1(b.hub.x)}" cy="${f1(b.hub.y)}" r="5.6"/></g>`;
    const markOf = (p: Leaf): string =>
      (p.hl ? `<circle class="m-key" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(DR + 7.2)}"/><circle class="m-hl" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(DR + 5)}"/>` : '')
      + tmark(p.x, p.y, p.st, p.shape, DR)
      + (PULSE.has(p.st) && !p.dim ? `<circle class="pulse${p.st === 'waiting' ? ' pulse-w' : ''}" cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(DR + 3.4)}"/>` : '')
      + (p.orb ? orbit(p.x, p.y, DR + (p.hl ? 7.4 : 3.6), p.id) : '');
    // A small leaf, then what hangs on it, level after level; a node below a small leaf is drawn the way a small leaf is and points at its parent.
    const subsOf = (p: Leaf): string => {
      const mark = (q: SubLeaf, id: string, orbitId: string, up?: string): string =>
        leaf(DR, p, tmark(q.x, q.y, q.st, 'c', 3.4) + (q.orb ? orbit(q.x, q.y, 6, orbitId) : ''), { sub: { ...q, id, ...(up === undefined ? {} : { up }) } })
        + (q.kids ?? []).map((c) => mark(c, `${id}-s${c.k}`, `${id}-${c.k}`, id)).join('');
      return (p.sp ?? []).map((q) => mark(q, `${p.id}-s${q.k}`, p.id + q.k)).join('');
    };
    const L1 = b.pts.filter((p) => !p.dim);
    const L0 = b.pts.filter((p) => p.dim);
    s += `<g class="marks">${L1.map((p) => leaf(DR, p, markOf(p), { card: !!p.card }) + subsOf(p)).join('')}</g>`;
    if (L0.length) s += `<g class="marks dim">${L0.map((p) => leaf(DR, p, markOf(p), { card: !!p.card }) + subsOf(p)).join('')}</g>`;
    if (b.moreAt) s += `<g class="more"><circle cx="${f1(b.moreAt.x)}" cy="${f1(b.moreAt.y)}" r="13"/><text x="${f1(b.moreAt.x)}" y="${f1(b.moreAt.y + 0.5)}">+${b.more}</text></g>`;
    if (!compact) s += `<g class="lb">${label(b.L, b.name, b.sub)}</g>`;
    if (!compact) {
      for (const c of caps.filter((k) => b.pts.includes(k.p))) {
        const p = c.p;
        const bx = c.bx;
        const ex = Math.max(bx.x, Math.min(p.x, bx.x + bx.w));
        const ey = Math.max(bx.y, Math.min(p.y, bx.y + bx.h));
        const e0 = edgeOf(p, { x: ex, y: ey }, DR + (p.st === 'waiting' ? 5.5 : 2.5));
        const [first, second] = c.lines;
        s += `<g class="cap"${p.card ? ` data-card="${esc(p.id)}"` : ''} aria-hidden="true"><path class="lead" d="M${f1(e0.x)} ${f1(e0.y)}L${f1(ex)} ${f1(ey)}"/>`
          + `<text class="lb-c1" x="${f1(c.x)}" y="${f1(c.y)}" text-anchor="${c.anchor}">${esc(req(first, 'the first line of a caption')[0])}</text><text class="lb-c2" x="${f1(c.x)}" y="${f1(c.y + 14.5)}" text-anchor="${c.anchor}">${esc(req(second, 'the second line of a caption')[0])}</text></g>`;
      }
    }
    s += `</g>`;
  }
  return `${s}</svg>`;
};

// The picture: the root carries the theme, the one place the CSS of the picture hangs on. `stale` dims the picture of a map that
// has no fresh data.
export function drawMap(L: Layout, o: DrawInput): string {
  const { cx, cy, T, VB } = L;
  const gradDefs = T.map((b) => {
    const id = esc(b.id);
    return `<linearGradient id="cl-th-${id}" gradientUnits="userSpaceOnUse" x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(b.hub.x)}" y2="${f1(b.hub.y)}"><stop offset="0" class="st-root"/><stop offset="0.38" class="st-thr"/><stop offset="1" class="st-thr"/></linearGradient>`
      + (b.flow ? `<mask id="cl-mk-${id}" class="mk" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="7000" height="7000"><path class="mk-p" d="${centre(b)}"/></mask>` : '');
  }).join('');
  // The window of a branch is opened by the page; the picture asks for it through a hidden go-between with `data-branch`, a hover does not touch it.
  const pops = T.filter((b) => b.win).map((b) => {
    const p = b.lc;
    const left = ((p.x - VB.x) / VB.w) * 100;
    const top = ((p.y - VB.y) / VB.h) * 100;
    const right = b.popSide ? b.popSide === 'left' : p.x > cx;
    const tf = `translate(${right ? `calc(-100% - ${f1(b.ext * 0.55)}px)` : `${f1(b.ext * 0.55)}px`}, ${p.y > cy ? '-78%' : '-16%'})`;
    return `<div class="cl-pop" data-pop="${esc(b.id)}" role="group" aria-label="${esc(b.name)}"${b.id === o.open ? '' : ' hidden'} style="left:${f1(left)}%;top:${f1(top)}%;transform:${tf}">${b.win ? windowHtml(b.win.window, b.win.lines) : ''}</div>`;
  }).join('');
  const proxies = T.filter((b) => b.win).map((b) => `<span class="cl-proxy" data-branch="${esc(b.id)}" hidden></span>`).join('');
  return `<div class="cl-map cl-artmap${o.stale ? ' stale' : ''}" data-theme="${o.theme}" data-minleaf="${f1(L.minD)}">${defs(gradDefs)}<div class="cl-stage">${svgFor(L, o, false)}${svgFor(L, o, true)}</div>${listHtml(o.list ?? [])}${pops}${proxies}${o.legend ?? ''}</div>`;
}
