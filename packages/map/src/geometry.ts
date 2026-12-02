// Where everything sits on the picture: the branches around the core, the forks and rings of leaves on every branch,
// the words with no box around them, the captions of live leaves, the frame and the count of what moves.
// This part only computes; the markup of the layers is drawn from its result by the next part of the module.
import type { NodeState, QueueNumbers, Shape, TierKind } from './types.js';
import { need } from './marks.js';
import { rng } from './svg.js';
import type { ListItem } from './list.js';
import type { BranchWin } from './window.js';

const D2R = Math.PI / 180;

// Four steps of thickness of a thread, the core end ×1.18; the hairline of a branch with fewer than five or nothing running.
export const WID: readonly number[] = [2, 4, 6.5, 9.5];
export const THIN = 1.6;
// The forks of a branch, in this order, one per state; a state with no leaf has no fork.
const FORK_ORDER: readonly NodeState[] = ['blocked', 'review', 'working', 'idle'];
// The states that pulse; the pulse counts against the budget of the motion.
export const PULSE: ReadonlySet<NodeState> = new Set<NodeState>(['review', 'waiting']);

// The step of the thread to which `open` belongs; -1 when nothing is open.
export const binOf = (open: number, bins: readonly (readonly [number, number])[]): number =>
  open > 0 ? bins.findIndex(([lo, hi]) => open >= lo && open <= hi) : -1;

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Anchor = 'start' | 'middle' | 'end';
type Line = readonly [text: string, fontPx: number, widthShare: number];

// What the caller gives for one leaf and one branch. Words are already the words to draw.
export interface DotIn {
  readonly id: string;
  readonly st: string;
  readonly shape?: Shape;
  readonly hl?: boolean;
  readonly dim?: boolean;
  readonly card?: boolean;
  // The two lines under a leaf that has its own live caption.
  readonly cap?: readonly [string, string];
  readonly subs?: readonly string[];
  readonly aria?: string;
  readonly tip?: readonly string[];
  readonly subTips?: readonly (readonly string[] | undefined)[];
  readonly subAria?: readonly (string | undefined)[];
  // The id each small leaf has in the model, by the place of the small leaf in `subs`; the picture writes it as `data-node-id`.
  readonly subIds?: readonly string[];
  // The numbers of the queue of the leaf, and of each small leaf by its place in `subs` (an entry may be missing): two attributes, no word.
  readonly queue?: QueueNumbers;
  readonly subQueues?: readonly (QueueNumbers | undefined)[];
  // What hangs on each small leaf (by its place in `subs`): the nodes of the fifth level and deeper. The key is there only when some small leaf has any.
  readonly subKids?: readonly (readonly DeepIn[] | undefined)[];
}

// A node below a small leaf: the same things a small leaf has, and its own children. Every level is drawn the way a small leaf is.
export interface DeepIn {
  readonly id: string;
  readonly st: string;
  readonly tip?: readonly string[];
  readonly aria?: string;
  readonly queue?: QueueNumbers;
  readonly kids?: readonly DeepIn[];
}

export interface BranchIn {
  readonly id: string;
  readonly name: string;
  readonly sub?: string;
  readonly open: number;
  readonly going?: boolean;
  readonly ring?: string;
  readonly thin?: boolean;
  readonly dots: readonly DotIn[];
  readonly win?: BranchWin;
  readonly aria?: string;
  readonly more?: number;
  readonly groupAria?: string;
  readonly hubAria?: string;
  readonly tipB?: readonly string[];
  // The numbers of the queue of the branch: its own, never the sum of its leaves.
  readonly queue?: QueueNumbers;
}

export interface LayoutHint {
  readonly angle?: number;
  readonly rr?: number;
  readonly bend?: number;
  readonly lbl?: 'in' | 'v';
  readonly fan?: 'fwd' | 'rev';
  readonly pop?: 'left' | 'right';
}

export interface LayoutInput {
  // The tier of the branches: it rules how their children are laid out.
  readonly kind: TierKind;
  readonly W?: number;
  readonly cx?: number;
  readonly cy?: number;
  readonly rx: number;
  readonly ry: number;
  readonly start?: number;
  readonly layout?: Readonly<Record<string, LayoutHint>>;
  readonly bins: readonly (readonly [number, number])[];
  // `id` is the id of the root in the model; the picture writes it as `data-node-id` on its svg.
  readonly core: { readonly t: string; readonly s?: string; readonly id?: string; readonly queue?: QueueNumbers };
  readonly branches: readonly BranchIn[];
  // The list of links, one item for each branch in the order of the model; the layout does not read it, the picture draws it.
  readonly list?: readonly ListItem[];
  readonly stale?: boolean;
  readonly aria?: string;
  readonly dotR?: number;
  // The least step between leaves, in units of the picture; with it the jitter is smaller so the step holds.
  readonly minPitch?: number;
  readonly subR?: number;
  readonly subGap?: number;
  readonly aspect?: readonly [number, number];
  readonly motionCap?: number;
}

// A small leaf on a ring around its parent leaf.
export interface SubLeaf {
  st: NodeState;
  x: number;
  y: number;
  k: number;
  tip: readonly string[] | undefined;
  aria: string | undefined;
  // The id of the small leaf in the model. Its `data-lf` stays `<leaf>-s<k>`: the twigs and the lit path find it by that.
  nid: string | undefined;
  // The numbers of the queue of the small leaf; the key is missing when it has none.
  queue?: QueueNumbers;
  orb?: boolean;
  // What hangs on this node (the fifth level and deeper); the key is missing when nothing does. `k` is the place among its brothers.
  kids?: SubLeaf[];
}

// Everything that hangs on the leaf below the leaf, level after level: the small leaves, then, after each of them, what hangs on it. For a tree
// of four levels this is the small leaves of the leaf, in their order. No random number is drawn here: the layout reads it, it does not place.
export const subTree = (p: { readonly sp?: readonly SubLeaf[] | undefined }): SubLeaf[] => {
  const out: SubLeaf[] = [];
  const walk = (list: readonly SubLeaf[]): void => {
    for (const q of list) {
      out.push(q);
      if (q.kids) walk(q.kids);
    }
  };
  walk(p.sp ?? []);
  return out;
};

export interface Leaf {
  id: string;
  st: NodeState;
  k: number;
  x: number;
  y: number;
  shape?: Shape;
  hl?: boolean;
  dim?: boolean;
  card?: boolean;
  cap?: readonly [string, string];
  subs?: readonly string[];
  aria?: string;
  tip?: readonly string[];
  subTips?: readonly (readonly string[] | undefined)[];
  subAria?: readonly (string | undefined)[];
  subIds?: readonly string[];
  queue?: QueueNumbers;
  subQueues?: readonly (QueueNumbers | undefined)[];
  subKids?: readonly (readonly DeepIn[] | undefined)[];
  // The fork the leaf is in (a grouped tier only).
  g?: NodeState | null;
  bend?: number;
  ang?: number;
  sp?: SubLeaf[];
  orb?: boolean;
}

export interface Burst {
  pts: { R: number; a: number }[];
  ext: number;
}

export interface Group {
  st: NodeState | null;
  items: Leaf[];
  B: Burst;
  L: number;
  half: number;
  tip: Pt;
  dir: Pt;
  pts: Leaf[];
  single?: boolean;
  rd?: number;
  fbend?: number;
  from?: Pt;
}

export interface Thread {
  w0: number;
  w1: number;
  end: Pt;
  wAt: (t: number) => number;
}

export interface LabelSpot {
  x: number;
  y: number;
  anchor: Anchor;
  bx: Box;
  forced?: boolean;
}

export interface Branch {
  id: string;
  name: string;
  sub?: string;
  open: number;
  going?: boolean;
  ring?: string;
  thin?: boolean;
  dots: readonly DotIn[];
  win?: BranchWin;
  aria?: string;
  more?: number;
  groupAria?: string;
  hubAria?: string;
  tipB?: readonly string[];
  queue?: QueueNumbers;
  angle: number;
  rr: number;
  bend: number;
  lblPref: 'in' | 'v' | undefined;
  fanOrder: 'fwd' | 'rev' | undefined;
  popSide: 'left' | 'right' | undefined;
  hub: Pt;
  u: Pt;
  p0: Pt;
  c: Pt;
  out: Pt;
  hubR: number;
  groups: Group[];
  pts: Leaf[];
  moreAt?: Pt;
  lc: Pt;
  ext: number;
  th: Thread;
  L: LabelSpot;
  flow: boolean;
}

export interface Caption {
  p: Leaf;
  lines: readonly Line[];
  x: number;
  y: number;
  anchor: Anchor;
  bx: Box;
}

export interface Motion {
  cap: number;
  core: number;
  flows: number;
  pulses: number;
  orbits: number;
  total: number;
}

export interface Layout {
  readonly kind: TierKind;
  readonly cx: number;
  readonly cy: number;
  readonly SR: number;
  readonly DR: number;
  readonly T: Branch[];
  readonly coreL: LabelSpot;
  readonly caps: Caption[];
  readonly VB: Box;
  readonly motion: Motion;
  // How many words had no free place and sit where the first candidate was.
  readonly forced: number;
  readonly capsWanted: number;
  // The least distance between the centres of two leaves.
  readonly minD: number;
}

const at = <T>(a: readonly T[], i: number): T => {
  const v = a[i];
  if (v === undefined) throw new Error('map: index out of range in the geometry');
  return v;
};

// A quadratic curve and its tangent.
export const qpt = (p0: Pt, c: Pt, p1: Pt, t: number): Pt => ({
  x: (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x,
  y: (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y,
});
export const qtan = (p0: Pt, c: Pt, p1: Pt, t: number): Pt => {
  const x = 2 * (1 - t) * (c.x - p0.x) + 2 * t * (p1.x - c.x);
  const y = 2 * (1 - t) * (c.y - p0.y) + 2 * t * (p1.y - c.y);
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const rot = (u: Pt, a: number): Pt => ({ x: u.x * Math.cos(a) - u.y * Math.sin(a), y: u.x * Math.sin(a) + u.y * Math.cos(a) });

export interface BurstOptions {
  maxSpr?: number;
  r0?: number;
  step?: number;
  pitch?: number;
  base?: number;
  per?: number;
  strict?: boolean;
}

// A dandelion: n points on rings around a tip, opened forward; the rings share the points by capacity (an even density).
export function burst(n: number, opts: BurstOptions = {}): Burst {
  const { maxSpr = 300, r0 = 15, step = 13, pitch = 14.5, base = 110, per = 20, strict = false } = opts;
  const spr = Math.min(maxSpr, base + per * n) * D2R;
  const rings: { R: number; cap: number }[] = [];
  let tot = 0;
  // Strict: a ring holds no more points than fit with the step `pitch` along its arc (loose, it holds one more and the step can halve).
  for (let k = 0; tot < n; k++) {
    const R = r0 + step * k;
    const cap = Math.max(1, Math.floor((R * spr) / pitch) + (strict ? 0 : 1));
    rings.push({ R, cap });
    tot += cap;
  }
  let rest = n;
  const cnt = rings.map((r, i) => {
    const v = i === rings.length - 1 ? rest : Math.min(r.cap, Math.round((n * r.cap) / tot));
    rest -= v;
    return v;
  });
  for (let i = cnt.length - 1; i > 0; i--) {
    const over = at(cnt, i) - at(rings, i).cap;
    if (over > 0) {
      cnt[i - 1] = at(cnt, i - 1) + over;
      cnt[i] = at(rings, i).cap;
    }
  }
  const pts: { R: number; a: number }[] = [];
  rings.forEach((r, k) => {
    const m = at(cnt, k);
    for (let j = 0; j < m; j++) {
      const f = m > 1 ? (j + 0.5 + (k % 2 ? 0.22 : -0.22)) / m : 0.5;
      pts.push({ R: r.R, a: (f - 0.5) * spr });
    }
  });
  pts.sort((p, q) => p.a - q.a);
  return { pts, ext: n ? at(rings, rings.length - 1).R : 0 };
}

// The mean width of a character of the face, as a share of its size, with a margin.
const CH = { n: 0.64, s: 0.6, c1: 0.6, c2: 0.58 } as const;

// The box of a block of lines; `y` is the baseline of the first line.
export function textBox(x: number, y: number, lines: readonly Line[], anchor: Anchor): Box {
  const w = Math.max(...lines.map(([t, fs, k]) => t.length * fs * k));
  const h = lines.reduce((a, [, fs], i) => a + (i ? fs + 4.5 : fs), 0);
  const x0 = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { x: x0 - 3, y: y - at(lines, 0)[1] * 0.82 - 2, w: w + 6, h: h + 5 };
}

interface Circle extends Pt {
  r: number;
}

const boxHitsCircle = (b: Box, c: Circle): boolean => {
  const nx = Math.max(b.x, Math.min(c.x, b.x + b.w));
  const ny = Math.max(b.y, Math.min(c.y, b.y + b.h));
  return Math.hypot(nx - c.x, ny - c.y) < c.r;
};
const boxHitsBox = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const NO_POINT: Pt = { x: 0, y: 0 };
const NO_BOX: Box = { x: 0, y: 0, w: 0, h: 0 };

export function layoutMap(o: LayoutInput): Layout {
  const grouped = o.kind === 'grouped';
  const W = o.W ?? 1000;
  const cx = o.cx ?? W / 2;
  const cy = o.cy ?? 330;
  const RX = o.rx;
  const RY = o.ry;
  const SR = 19;
  const DR = o.dotR || (grouped ? 6 : 8);
  const bins = o.bins;
  const n = o.branches.length;
  const start = o.start ?? -90;
  const MP = o.minPitch || 0;
  // With a least step the jitter is smaller, so the step holds.
  const JA = MP ? 0.015 : 0.05;
  const JR = MP ? 1.2 : 3.5;
  // Circles: everything a word must not lie on.
  const obstacles: Circle[] = [];

  const T: Branch[] = o.branches.map((b0, i) => {
    const L0 = (o.layout ?? {})[b0.id] ?? {};
    const angle = L0.angle ?? start + (i * 360) / n;
    const rr = L0.rr ?? 1;
    const bendHint = L0.bend ?? 0.12;
    const R = rng('bloom-' + b0.id);
    const a = angle * D2R;
    const hub: Pt = { x: cx + RX * rr * Math.cos(a), y: cy + RY * rr * Math.sin(a) };
    const d = Math.hypot(hub.x - cx, hub.y - cy);
    const u: Pt = { x: (hub.x - cx) / d, y: (hub.y - cy) / d };
    const p0: Pt = { x: cx + u.x * (SR - 2), y: cy + u.y * (SR - 2) };
    const bend = bendHint * d;
    const c: Pt = { x: (p0.x + hub.x) / 2 - u.y * bend, y: (p0.y + hub.y) / 2 + u.x * bend };
    const out = qtan(p0, c, hub, 1);
    const hubR = b0.ring ? 14 : 8;
    // Tier two: forks (states) on a grouped tier, the leaves themselves on a radial one.
    const items: Leaf[] = b0.dots.map((x, k) => ({ ...x, st: need(x.st), k, x: 0, y: 0 }));
    const groups: Group[] = [];
    const blank = (st: NodeState | null, its: Leaf[]): Group => ({ st, items: its, B: { pts: [], ext: 0 }, L: 0, half: 0, tip: NO_POINT, dir: NO_POINT, pts: [] });
    if (grouped) {
      for (const st of FORK_ORDER) {
        const its = items.filter((x) => x.st === st);
        if (its.length) groups.push(blank(st, its));
      }
    } else groups.push(blank(null, items));
    for (const g of groups) {
      const m = g.items.length + (!grouped && b0.more ? 1 : 0);
      if (grouped) {
        g.single = m === 1;
        g.B = g.single ? { pts: [{ R: 0, a: 0 }], ext: 0 } : burst(m, { maxSpr: 300, r0: Math.max(2 * DR + 9, MP), step: Math.max(2 * DR + 6.5, MP - 0.5), pitch: Math.max(2 * DR + 7.5, MP), strict: !!MP });
        // The pastel node of a fork (light theme).
        g.rd = g.single ? 0 : Math.min(Math.max(2 * DR + 9, MP) - DR - 3.5, 5 + 1.4 * Math.sqrt(m));
        g.L = g.single ? hubR + 26 : hubR + 24 + g.B.ext;
        g.half = Math.asin(Math.min(0.98, (g.B.ext + DR + 4) / g.L));
      } else {
        g.B = burst(m, { maxSpr: 250, r0: hubR + 22, step: 30, pitch: 34, base: 70, per: 40 });
        g.L = 0;
        g.half = 0;
      }
    }
    let moreAt: Pt | undefined;
    if (grouped) {
      // A fan of forks round the end of the thread; of the two orders (straight and reverse) the one where the cluster is lower wins:
      // the field is wider than it is high.
      const gap = 7 * D2R;
      const total = groups.reduce((s2, g) => s2 + 2 * g.half, 0) + gap * (groups.length - 1);
      const fan = (ord: readonly Group[]) => {
        const Rf = rng('bloom-fan-' + b0.id);
        const swing = (Rf() - 0.5) * 0.18;
        let acc = -total / 2;
        const res: { g: Group; dir: Pt; tip: Pt; pts: Leaf[]; fbend: number }[] = [];
        for (const g of ord) {
          const ang = acc + g.half;
          acc += 2 * g.half + gap;
          const dir = rot(out, ang + swing);
          const tip: Pt = { x: hub.x + dir.x * g.L, y: hub.y + dir.y * g.L };
          const pts = g.B.pts.map((p, j): Leaf => {
            const it = at(g.items, j);
            if (g.single) return { ...it, x: tip.x, y: tip.y };
            const dd = rot(dir, p.a + (Rf() - 0.5) * JA);
            const rr2 = p.R + (Rf() - 0.5) * JR;
            return { ...it, x: tip.x + dd.x * rr2, y: tip.y + dd.y * rr2, bend: (Rf() - 0.5) * 0.5 };
          });
          res.push({ g, dir, tip, pts, fbend: (Rf() - 0.5) * 0.35 });
        }
        const ys = res.flatMap((r) => r.pts.map((p) => p.y));
        return { res, h: Math.max(...ys) - Math.min(...ys) };
      };
      const A = fan(groups);
      const Bf = fan([...groups].reverse());
      const best = L0.fan === 'rev' ? Bf : L0.fan === 'fwd' ? A : Bf.h < A.h - 1 ? Bf : A;
      for (const r of best.res) Object.assign(r.g, { dir: r.dir, tip: r.tip, pts: r.pts, fbend: r.fbend, from: { x: hub.x + r.dir.x * (hubR + 0.5), y: hub.y + r.dir.y * (hubR + 0.5) } });
      for (const r of best.res) for (const p of r.pts) p.g = r.g.st;
    } else {
      const g = at(groups, 0);
      g.tip = hub;
      g.dir = out;
      const rank = (x: Leaf): number => ({ waiting: 0, burning: 1, failed: 2, working: 3, done: 4 } as Partial<Record<NodeState, number>>)[x.st] ?? 5;
      const its = [...g.items].sort((p, q) => rank(p) - rank(q) || p.k - q.k);
      // The most important sits on the axis of the branch.
      const slots = g.B.pts.map((p) => ({ ...p })).sort((p, q) => Math.abs(p.a) - Math.abs(q.a));
      g.pts = its.map((it, j): Leaf => {
        const p = at(slots, j);
        const dd = rot(g.dir, p.a);
        const rr2 = p.R + (R() - 0.5) * 4;
        return { ...it, x: hub.x + dd.x * rr2, y: hub.y + dd.y * rr2, bend: (R() - 0.5) * 0.4, ang: Math.atan2(dd.y, dd.x) };
      });
      if (b0.more) {
        const p = at(slots, its.length);
        const dd = rot(g.dir, p.a);
        moreAt = { x: hub.x + dd.x * p.R, y: hub.y + dd.y * p.R };
      }
      for (const p of g.pts) {
        const subs = p.subs;
        if (!subs) continue;
        const r = DR + (o.subR ?? 11);
        const da = o.subGap ? o.subGap / r : 0.62;
        // What hangs on a node lies on the same arc as the small leaves round a leaf: the same radius and step, the middle of the arc on the
        // line from the parent of the node to the node itself, so the arc looks outward. No radius shrinks: the targets must stay 24 px apart.
        const hang = (x: number, y: number, ang: number, kids: readonly DeepIn[]): SubLeaf[] =>
          kids.map((c, k): SubLeaf => {
            const ta = ang + (k - (kids.length - 1) / 2) * da;
            const cx = x + r * Math.cos(ta);
            const cy = y + r * Math.sin(ta);
            return { st: need(c.st), x: cx, y: cy, k, tip: c.tip, aria: c.aria, nid: c.id, ...(c.queue === undefined ? {} : { queue: c.queue }), ...(c.kids === undefined || c.kids.length === 0 ? {} : { kids: hang(cx, cy, ta, c.kids) }) };
          });
        p.sp = subs.map((s, k): SubLeaf => {
          const ta = (p.ang ?? 0) + (k - (subs.length - 1) / 2) * da;
          const sx = p.x + r * Math.cos(ta);
          const sy = p.y + r * Math.sin(ta);
          const below = p.subKids?.[k];
          return { st: need(s), x: sx, y: sy, k, tip: p.subTips?.[k], aria: p.subAria?.[k], nid: p.subIds?.[k], ...(p.subQueues?.[k] === undefined ? {} : { queue: p.subQueues[k] }), ...(below === undefined || below.length === 0 ? {} : { kids: hang(sx, sy, ta, below) }) };
        });
      }
    }
    const pts = groups.flatMap((g) => g.pts);
    const all: Pt[] = [...pts, ...pts.flatMap(subTree), ...(moreAt ? [moreAt] : [])];
    const lc: Pt = all.length ? { x: (all.reduce((s, p) => s + p.x, 0) + hub.x) / (all.length + 1), y: (all.reduce((s, p) => s + p.y, 0) + hub.y) / (all.length + 1) } : hub;
    const ext = all.length ? Math.max(...all.map((p) => Math.hypot(p.x - lc.x, p.y - lc.y))) + DR + 2 : 16;
    return {
      ...b0, angle, rr, bend: bendHint, lblPref: L0.lbl, fanOrder: L0.fan, popSide: L0.pop,
      hub, u, p0, c, out, hubR, groups, pts, ...(moreAt ? { moreAt } : {}), lc, ext,
      th: { w0: 0, w1: 0, end: NO_POINT, wAt: () => 0 }, L: { x: 0, y: 0, anchor: 'middle', bx: NO_BOX }, flow: false,
    };
  });

  // Threads: a filled outline between two shifted curves; thick at the core, a hair at the node.
  const threadGeom = (b: Branch): Thread => {
    const bin = b.thin ? -1 : binOf(b.open, bins);
    const w0 = bin < 0 ? THIN : at(WID, bin) * 1.18;
    const w1 = bin < 0 ? THIN : 1.35;
    const end: Pt = { x: b.hub.x - b.out.x * 7, y: b.hub.y - b.out.y * 7 };
    const wAt = (t: number): number => w1 + (w0 - w1) * Math.pow(1 - t, 1.35);
    return { w0, w1, end, wAt };
  };
  for (const b of T) {
    b.th = threadGeom(b);
    for (let i = 2; i <= 30; i++) {
      const t = i / 30;
      const p = qpt(b.p0, b.c, b.th.end, t);
      obstacles.push({ x: p.x, y: p.y, r: b.th.wAt(t) / 2 + 6 });
    }
    obstacles.push({ x: b.hub.x, y: b.hub.y, r: b.hubR + 4 });
    for (const g of b.groups) {
      if (g.from) for (let i = 0; i <= 6; i++) { const t = i / 6; obstacles.push({ x: g.from.x + (g.tip.x - g.from.x) * t, y: g.from.y + (g.tip.y - g.from.y) * t, r: 4.5 }); }
      for (const p of g.pts) {
        obstacles.push({ x: p.x, y: p.y, r: DR + (p.st === 'waiting' ? 3.4 : 0) + 4 });
        const ox = g.tip.x;
        const oy = g.tip.y;
        for (let i = 1; i <= 4; i++) { const t = i / 5; obstacles.push({ x: ox + (p.x - ox) * t, y: oy + (p.y - oy) * t, r: 3.5 }); }
        for (const q of subTree(p)) obstacles.push({ x: q.x, y: q.y, r: 7 });
      }
    }
    if (b.moreAt) obstacles.push({ x: b.moreAt.x, y: b.moreAt.y, r: 17 });
  }
  obstacles.push({ x: cx, y: cy, r: SR + 10 });

  // Words: the core, the branches, the live captions of leaves.
  const boxes: Box[] = [];
  const free = (bx: Box): boolean => bx.x >= 4 && bx.x + bx.w <= W - 4 && !obstacles.some((c) => boxHitsCircle(bx, c)) && !boxes.some((q) => boxHitsBox(bx, q));
  const coreLines: Line[] = [[o.core.t, 15, CH.n], ...(o.core.s ? ([[o.core.s, 12.5, CH.s]] as Line[]) : [])];
  let coreL: LabelSpot | null = null;
  for (const dy of [SR + 34, SR + 42, -(SR + 40), SR + 52, -(SR + 50), SR + 64]) {
    const y = dy > 0 ? cy + dy : cy + dy - (o.core.s ? 17 : 0);
    const bx = textBox(cx, y, coreLines, 'middle');
    if (free(bx)) { coreL = { x: cx, y, anchor: 'middle', bx }; break; }
  }
  if (!coreL) {
    const y = cy + SR + 34;
    coreL = { x: cx, y, anchor: 'middle', bx: textBox(cx, y, coreLines, 'middle'), forced: true };
  }
  boxes.push(coreL.bx);

  for (const b of T) {
    const lines: Line[] = [[b.name, 15, CH.n], ...(b.sub ? ([[b.sub, 12.5, CH.s]] as Line[]) : [])];
    const oa = Math.atan2(b.lc.y - cy, b.lc.x - cx);
    const cand: { x: number; y: number; anchor: Anchor }[] = [];
    let bx0 = b.hub.x - b.hubR - 2;
    let by0 = b.hub.y - b.hubR - 2;
    let bx1 = b.hub.x + b.hubR + 2;
    let by1 = b.hub.y + b.hubR + 2;
    for (const p of [...b.pts, ...b.pts.flatMap(subTree)]) {
      bx0 = Math.min(bx0, p.x - DR - 2); by0 = Math.min(by0, p.y - DR - 2);
      bx1 = Math.max(bx1, p.x + DR + 2); by1 = Math.max(by1, p.y + DR + 2);
    }
    if (b.moreAt) {
      bx0 = Math.min(bx0, b.moreAt.x - 15); bx1 = Math.max(bx1, b.moreAt.x + 15);
      by0 = Math.min(by0, b.moreAt.y - 15); by1 = Math.max(by1, b.moreAt.y + 15);
    }
    const ym = (by0 + by1) / 2;
    const xm = (bx0 + bx1) / 2;
    const lat = Math.abs(Math.cos(oa)) > 0.55;
    const outS = b.lc.x < cx ? -1 : 1;
    const sideC = (sg: number) => [ym, by0 + 12, by1 - 22, ym - 26, ym + 26].map((yc) => ({ x: sg > 0 ? bx1 + 12 : bx0 - 12, y: yc - (b.sub ? 4 : -5), anchor: (sg > 0 ? 'start' : 'end') as Anchor }));
    const above = [xm, xm - (bx1 - bx0) / 4, xm + (bx1 - bx0) / 4].map((x) => ({ x, y: by0 - 12 - (b.sub ? 17 : 0), anchor: 'middle' as Anchor }));
    const below = [xm, xm - (bx1 - bx0) / 4, xm + (bx1 - bx0) / 4].map((x) => ({ x, y: by1 + 22, anchor: 'middle' as Anchor }));
    const vert = Math.sin(oa) < 0 ? [...above, ...below] : [...below, ...above];
    const order = b.lblPref === 'in' || (b.lblPref == null && lat) ? [...sideC(-outS), ...sideC(outS), ...vert] : b.lblPref === 'v' ? [...vert, ...sideC(outS), ...sideC(-outS)] : [...sideC(outS), ...sideC(-outS), ...vert];
    cand.push(...order);
    const dirs = [0, 20, -20, 40, -40, 60, -60, 80, -80, 100, -100, 125, -125, 150, -150, 180].map((d) => oa + d * D2R);
    for (const extra of [8, 18, 30, 44]) {
      for (const t of dirs) {
        const ux = Math.cos(t);
        const uy = Math.sin(t);
        const r = b.ext + extra;
        const px = b.lc.x + ux * r;
        const py = b.lc.y + uy * r;
        let anchor: Anchor;
        let y: number;
        if (ux > 0.38) { anchor = 'start'; y = py - (b.sub ? 4 : -5); }
        else if (ux < -0.38) { anchor = 'end'; y = py - (b.sub ? 4 : -5); }
        else { anchor = 'middle'; y = uy < 0 ? py - (b.sub ? 22 : 6) : py + 13; }
        cand.push({ x: px, y, anchor });
      }
    }
    const found = cand.find((c) => free(textBox(c.x, c.y, lines, c.anchor)));
    const spot = found ?? { ...at(cand, 0) };
    b.L = { ...spot, ...(found ? {} : { forced: true }), bx: textBox(spot.x, spot.y, lines, spot.anchor) };
    boxes.push(b.L.bx);
  }

  const caps: Caption[] = [];
  for (const b of T) {
    for (const p of b.pts) {
      if (!p.cap) continue;
      const lines: Line[] = [[p.cap[0], 12, CH.c1], [p.cap[1], 11, CH.c2]];
      const oa = Math.atan2(p.y - b.hub.y, p.x - b.hub.x);
      let got: { x: number; y: number; anchor: Anchor; bx: Box } | null = null;
      for (const dd of [14, 24, 36, 50]) {
        for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
          const t = oa + da;
          const ux = Math.cos(t);
          const uy = Math.sin(t);
          const anchor: Anchor = ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle';
          const x = p.x + ux * (DR + dd);
          const y = anchor === 'middle' ? (uy < 0 ? p.y - DR - dd - 14 : p.y + DR + dd + 10) : p.y + uy * (DR + dd) - 2;
          const bx = textBox(x, y, lines, anchor);
          if (free(bx)) { got = { x, y, anchor, bx }; break; }
        }
        if (got) break;
      }
      if (!got) continue;
      boxes.push(got.bx);
      caps.push({ p, lines, ...got });
    }
  }

  // The frame of the wide picture: by the content, with a margin; the ratio 1.7…2.3 (the field is wider than high, the map does not grow down).
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (x: number, y: number): void => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const b of T) {
    for (const p of b.pts) { grow(p.x - DR - 6, p.y - DR - 6); grow(p.x + DR + 6, p.y + DR + 6); }
    grow(b.hub.x - 18, b.hub.y - 18); grow(b.hub.x + 18, b.hub.y + 18);
    if (b.moreAt) { grow(b.moreAt.x - 18, b.moreAt.y - 18); grow(b.moreAt.x + 18, b.moreAt.y + 18); }
  }
  for (const bx of boxes) { grow(bx.x, bx.y); grow(bx.x + bx.w, bx.y + bx.h); }
  grow(cx - SR - 12, cy - SR - 12); grow(cx + SR + 12, cy + SR + 12);
  const pad = 18;
  const VB: Box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  const AMIN = o.aspect?.[0] ?? 1.7;
  const AMAX = o.aspect?.[1] ?? 2.3;
  if (VB.w / VB.h < AMIN) { const w = VB.h * AMIN; VB.x -= (w - VB.w) / 2; VB.w = w; }
  if (VB.w / VB.h > AMAX) { const h = VB.w / AMAX; VB.y -= (h - VB.h) / 2; VB.h = h; }

  // Motion: a ceiling on the nodes that move at once on one picture. The core (1), the flow along the threads of the branches that
  // have something working, the pulse of "waits for review / waits for you", and the orbits round some of the working leaves.
  const CAP = o.motionCap ?? 24;
  for (const b of T) b.flow = Boolean(!o.stale && b.going && (!grouped || b.pts.some((p) => p.st === 'working' && !p.dim)));
  const pulses = T.reduce((a, b) => a + b.pts.filter((p) => PULSE.has(p.st) && !p.dim).length, 0);
  const flows = T.filter((b) => b.flow).length;
  let budget = Math.max(0, CAP - 1 - flows - pulses);
  const cands: (Leaf | SubLeaf)[][] = T.map((b) => b.flow
    ? [...b.pts.filter((p) => p.st === 'working' && !p.dim && (!T.some((q) => q.pts.some((x) => x.hl)) || p.hl)), ...b.pts.flatMap((p) => subTree(p).filter((q) => q.st === 'working'))]
    : []);
  for (let round = 0; budget > 0 && cands.some((c) => c.length); round++) {
    for (const c of cands) {
      if (!budget) break;
      const RR = rng('orb-' + round);
      const i = c.length ? Math.floor(RR() * c.length) % c.length : -1;
      if (i < 0) continue;
      const [hit] = c.splice(i, 1);
      if (hit) hit.orb = true;
      budget--;
    }
  }
  const orbits = T.reduce((a, b) => a + b.pts.filter((p) => p.orb).length + b.pts.flatMap(subTree).filter((q) => q.orb).length, 0);
  const motion: Motion = { cap: CAP, core: 1, flows, pulses, orbits, total: 1 + flows + pulses + orbits };

  const forced = [coreL, ...T.map((b) => b.L)].filter((l) => l.forced).length;
  const capsWanted = T.reduce((a, b) => a + b.pts.filter((p) => p.cap).length, 0);
  // The least distance between the centres of two leaves, for the audit of the size of the targets (WCAG 2.5.8).
  const lp: Pt[] = T.flatMap((b) => [...b.pts, ...b.pts.flatMap(subTree)]);
  let minD = Infinity;
  for (let i = 0; i < lp.length; i++) for (let j = i + 1; j < lp.length; j++) minD = Math.min(minD, Math.hypot(at(lp, i).x - at(lp, j).x, at(lp, i).y - at(lp, j).y));

  return { kind: o.kind, cx, cy, SR, DR, T, coreL, caps, VB, motion, forced, capsWanted, minD };
}
