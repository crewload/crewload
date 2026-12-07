// S1, S1b, S1d, S8e (the part a unit test can hold): renderMap draws the tree of a fixture. Every expectation is read from the fixture
// (its nodes, its words), none is a literal of the picture; the bytes against the accepted page are checked by the script of the card.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ART_CSS } from '../src/art.js';
import { ART_JS, WINDOW_JS } from '../src/interact.js';
import { MAP_CSS } from '../src/map-css.js';
import { renderMap } from '../src/render.js';
import { joinTip } from '../src/tip.js';
import type { MapOptions, Theme, TreeModel, TreeNode } from '../src/types.js';
import { MAP_DIR } from './tsc-helper.js';

interface Fixture {
  readonly _source: { readonly file: string; readonly sha256: string; readonly call: string };
  readonly model: TreeModel;
  readonly options: Omit<MapOptions, 'theme'>;
}
const load = (name: string): Fixture => JSON.parse(readFileSync(join(MAP_DIR, 'fixtures', `${name}.json`), 'utf8')) as Fixture;
const THEMES: readonly Theme[] = ['dark', 'light'];
const NAMES = ['n1-default', 'many'] as const;

// The escape the page needs, written here on purpose: the test must not borrow it from the module it checks.
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const valuesOf = (html: string, attr: string): Set<string> => new Set([...html.matchAll(new RegExp(` ${attr}="([^"]*)"`, 'g'))].map((m) => m[1] ?? ''));
const childrenOf = (model: TreeModel, id: string): TreeNode[] => model.nodes.filter((n) => n.parent === id);
const rootOf = (model: TreeModel): TreeNode => {
  const root = model.nodes.find((n) => n.parent === undefined);
  if (root === undefined) throw new Error('the fixture has no root');
  return root;
};
const draw = (fx: Fixture, theme: Theme, model: TreeModel = fx.model) => renderMap(model, { ...fx.options, theme });

describe.each(NAMES)('renderMap draws the tree of the fixture "%s"', (name) => {
  const fx = load(name);
  const root = rootOf(fx.model);
  const branches = childrenOf(fx.model, root.id);
  const leaves = branches.flatMap((b) => childrenOf(fx.model, b.id));
  const helpers = leaves.flatMap((l) => childrenOf(fx.model, l.id).map((_, k) => `${l.id}-s${k}`));

  it('has branches, leaves and, in the first one, helpers (the control: the checks below are not about nothing)', () => {
    expect(branches.length).toBeGreaterThanOrEqual(6);
    expect(leaves.length).toBeGreaterThanOrEqual(12);
    expect(fx._source.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  for (const theme of THEMES) {
    describe(`in the ${theme} theme`, () => {
      // Drawn inside the tests, so a refusal to draw fails the tests one by one and not the file.
      let drawn: string | undefined;
      const html = (): string => (drawn ??= draw(fx, theme).html);

      it('draws one group per branch, by the id of the node', () => {
        expect(valuesOf(html(), 'data-cl-branch')).toEqual(new Set(branches.map((b) => b.id)));
      });
      it('draws every leaf and every helper (the id of a helper is made from the id of its leaf)', () => {
        expect(valuesOf(html(), 'data-lf')).toEqual(new Set([...leaves.map((l) => l.id), ...helpers]));
      });
      it('writes the theme once, on the root of the picture', () => {
        expect(html().startsWith(`<div class="cl-map cl-artmap" data-theme="${theme}"`)).toBe(true);
        expect(html().match(/data-theme=/g)).toHaveLength(1);
      });
      it('writes the words of every branch: name, second line, the name read aloud, the tip', () => {
        for (const b of branches) {
          expect(html()).toContain(`>${esc(b.label)}</text>`);
          if (b.sub !== undefined) expect(html()).toContain(`>${esc(b.sub)}</text>`);
          if (b.groupAria !== undefined) expect(html()).toContain(`aria-label="${esc(b.groupAria)}"`);
          if (b.hubAria !== undefined) expect(html()).toContain(`aria-label="${esc(b.hubAria)}"`);
          if (b.tip !== undefined) expect(html()).toContain(`data-tip="${esc(joinTip(b.tip))}"`);
        }
      });
      it('writes the words of every leaf and helper: the name read aloud and the tip', () => {
        for (const n of [...leaves, ...leaves.flatMap((l) => childrenOf(fx.model, l.id))]) {
          if (n.aria !== undefined) expect(html()).toContain(`aria-label="${esc(n.aria)}"`);
          if (n.tip !== undefined) expect(html()).toContain(`data-tip="${esc(joinTip(n.tip))}"`);
        }
      });
      it('writes the number of the folded leaves of a branch as "+N", and only for such a branch', () => {
        const folded = branches.filter((b) => (b.more ?? 0) > 0);
        if (name === 'many') expect(folded.length).toBeGreaterThanOrEqual(1);
        else expect(folded).toHaveLength(0);
        for (const b of folded) expect(html()).toContain(`>+${b.more}</text>`);
        expect((html().match(/class="more"/g) ?? []).length).toBeGreaterThanOrEqual(folded.length);
        if (folded.length === 0) expect(html()).not.toContain('class="more"');
      });
      it('hands the page the CSS of the picture with the markup', () => {
        expect(draw(fx, theme).css).toBe(MAP_CSS + ART_CSS);
      });
      it('hands the page the two scripts of the behaviour, the window first and the picture second', () => {
        const { js } = draw(fx, theme);
        expect(Object.keys(js)).toEqual(['window', 'picture']);
        expect(js.window).toBe(WINDOW_JS);
        expect(js.picture).toBe(ART_JS);
      });
      it('draws the same picture twice from the same tree', () => {
        expect(draw(fx, theme).html).toBe(html());
      });
    });
  }

  it('does not read the names of the tiers: other ids and labels, the same picture', () => {
    const renamed: TreeModel = {
      tiers: fx.model.tiers.map((t, i) => ({ ...t, id: `level-${i}`, label: `Level ${i + 1}` })),
      nodes: fx.model.nodes.map((n) => ({ ...n, tier: `level-${fx.model.tiers.findIndex((t) => t.id === n.tier)}` })),
    };
    expect(draw(fx, 'dark', renamed).html).toBe(draw(fx, 'dark').html);
  });
});

describe('renderMap, the other doors', () => {
  const fx = load('n1-default');

  it('draws the core alone for a tree of one node (the empty fixture)', () => {
    const empty = load('empty');
    const out = renderMap(empty.model, { ...empty.options, theme: 'dark' });
    expect(out.html.startsWith('<div class="cl-artmap cl-artcore" data-theme="dark">')).toBe(true);
    expect(out.html).toContain(`>${esc(rootOf(empty.model).label)}</text>`);
  });

  it('reads the name of the core alone aloud from the `aria` of the root, not from its label (a tree of one node)', () => {
    const empty = load('empty');
    const root = rootOf(empty.model);
    const named: TreeModel = { ...empty.model, nodes: [{ ...root, aria: 'Nothing is running on this computer yet' }] };
    const out = renderMap(named, { theme: 'dark' }).html;
    expect(out).toContain('aria-label="Nothing is running on this computer yet"');
    expect(out).not.toContain(`aria-label="${root.label}"`);
  });

  it('lets the tier of the branches rule the layout: the kind "grouped" puts the leaves into forks by state', () => {
    // A grouped tree has three levels (Q-6 of N4): the same fixture without its small leaves is drawn both ways.
    const flat: TreeModel = { ...fx.model, nodes: fx.model.nodes.filter((n) => n.tier !== 'helper') };
    const grouped: TreeModel = { ...flat, tiers: flat.tiers.map((t, i) => (i === 1 ? { ...t, kind: 'grouped' as const } : t)) };
    const radial = draw(fx, 'dark', flat).html;
    const forks = draw(fx, 'dark', grouped).html;
    expect(forks).not.toBe(radial);
    expect(forks).toContain(' data-g="');
    expect(radial).not.toContain(' data-g="');
  });

  it('refuses a grouped tree that has a node below a leaf (the forks have no place for it): the error names the node', () => {
    const grouped: TreeModel = { ...fx.model, tiers: fx.model.tiers.map((t, i) => (i === 1 ? { ...t, kind: 'grouped' as const } : t)) };
    const helper = fx.model.nodes.find((n) => n.tier === 'helper');
    if (helper === undefined) throw new Error('the fixture has no helper');
    expect(() => draw(fx, 'dark', grouped)).toThrow(new RegExp(`"${helper.id}" is deeper`));
  });

  it('draws a radial tree below a small leaf: the node of the fifth level is a node of the picture, with the id the model gave it', () => {
    const helper = fx.model.nodes.find((n) => n.tier === 'helper');
    if (helper === undefined) throw new Error('the fixture has no helper');
    const deeper: TreeModel = { ...fx.model, nodes: [...fx.model.nodes, { id: 'is-deep', tier: 'helper', parent: helper.id, label: 'Deeper' }] };
    expect(valuesOf(draw(fx, 'dark', deeper).html, 'data-node-id').has('is-deep')).toBe(true);
    expect(valuesOf(draw(fx, 'dark').html, 'data-node-id').has('is-deep')).toBe(false);
  });

  // Q-6 of N4: a node below a small leaf is drawn the way a small leaf is. It has the id the model gave it, the leaf it belongs to, the `data-lf` of its parent in `data-up`
  // (the lit path walks that chain), the numbers of its queue as data and a twig of its own whose `data-l` is its `data-lf`. A tree of four levels has no `data-up` at all.
  it('a node below a small leaf carries its id, its leaf, its parent in data-up, its numbers of the queue and a twig of its own; a tree of four levels has no data-up', () => {
    const helper = fx.model.nodes.find((n) => n.tier === 'helper');
    if (helper?.parent === undefined) throw new Error('the fixture has no helper on a leaf');
    const leafId = helper.parent;
    const place = childrenOf(fx.model, leafId).findIndex((n) => n.id === helper.id);
    const helperLf = `${leafId}-s${place}`;
    const five: TreeNode = { id: 'is-deep', tier: 'helper', parent: helper.id, label: 'Deeper', state: 'working', aria: 'deeper aria', queue: { open: 3, unassigned: 1 } };
    const six: TreeNode = { id: 'is-deeper', tier: 'helper', parent: five.id, label: 'Deepest' };
    const html = draw(fx, 'dark', { ...fx.model, nodes: [...fx.model.nodes, five, six] }).html;
    const wide = html.slice(html.indexOf('cl-mapsvg cl-art wide'), html.indexOf('cl-mapsvg cl-art compact'));
    const head = (id: string): string => wide.match(new RegExp(`<g class="lf lf-sub"[^>]* data-node-id="${id}"[^>]*>`))?.[0] ?? '';
    expect(head('is-deep')).toContain(`data-lf="${helperLf}-s0"`);
    expect(head('is-deep')).toContain(`data-parent="${leafId}"`);
    expect(head('is-deep')).toContain(`data-up="${helperLf}"`);
    expect(head('is-deep')).toContain('data-queue-open="3" data-queue-unassigned="1"');
    expect(head('is-deep')).toContain('aria-label="deeper aria"');
    expect(head('is-deeper')).toContain(`data-lf="${helperLf}-s0-s0"`);
    expect(head('is-deeper')).toContain(`data-parent="${leafId}"`);
    expect(head('is-deeper')).toContain(`data-up="${helperLf}-s0"`);
    expect(head('is-deeper')).not.toContain('data-queue');
    expect(head('is-deeper')).toContain('aria-label="Deepest"');
    for (const lf of [`${helperLf}-s0`, `${helperLf}-s0-s0`]) expect(wide.split(`<path class="twg" data-l="${lf}"`)).toHaveLength(2);
    // The small leaf itself keeps what it had: no data-up, its twig as before.
    expect(wide.match(new RegExp(`<g class="lf lf-sub" data-lf="${helperLf}"[^>]*>`))?.[0]).not.toContain('data-up');
    expect(draw(fx, 'dark').html).not.toContain('data-up=');
  });

  it('refuses a model that is not a tree before it draws (the error names the node)', () => {
    const orphan: TreeModel = { ...fx.model, nodes: [...fx.model.nodes, { id: 'lost', tier: 'folder', parent: 'nobody', label: 'Lost' }] };
    expect(() => draw(fx, 'dark', orphan)).toThrow(/lost/);
  });

  it('draws every word of every node as text, never as markup (S8e)', () => {
    const evil = '<img src=x onerror=window.__x=1>';
    const poison = (n: TreeNode): TreeNode => ({
      ...n, label: evil, ...(n.sub === undefined ? {} : { sub: evil }), ...(n.aria === undefined ? {} : { aria: evil }),
      ...(n.groupAria === undefined ? {} : { groupAria: evil }), ...(n.hubAria === undefined ? {} : { hubAria: evil }),
      ...(n.tip === undefined ? {} : { tip: [evil, evil] }), ...(n.cap === undefined ? {} : { cap: [evil, evil] as const }),
    });
    const out = draw(fx, 'dark', { ...fx.model, nodes: fx.model.nodes.map(poison) }).html;
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;img src=x onerror=window.__x=1&gt;');
    // Every place that takes a word: the text of a label, an attribute that is read aloud, the tip, the caption.
    for (const where of ['class="lb-n"', 'aria-label="&lt;img', 'data-tip="&lt;img', 'class="lb-c1"']) expect(out).toContain(where);
  });
});

describe('renderMap, the open window (`options.open`, N4-22)', () => {
  // The tag of every window, whole: the page opens a window by `hidden = false` and by nothing else, so `hidden` in this tag is all there is to read.
  const popTags = (html: string): string[] => html.match(/<div class="cl-pop"[^>]*>/g) ?? [];
  const isOpen = (tag: string): boolean => !/ hidden[ >]/.test(tag);
  const fx = load('n1-default');
  const branches = childrenOf(fx.model, rootOf(fx.model).id);

  it('has six branches with a window (the control: the checks below are not about nothing)', () => {
    expect(branches).toHaveLength(6);
    expect(branches.every((b) => b.window !== undefined)).toBe(true);
  });
  for (const theme of THEMES) {
    it(`${theme}: every branch can be opened, and opens its own window alone — no other window, no go-between`, () => {
      for (const b of branches) {
        const html = renderMap(fx.model, { ...fx.options, theme, open: b.id }).html;
        const tags = popTags(html);
        expect(tags).toHaveLength(6);
        expect(tags.filter(isOpen)).toHaveLength(1);
        expect(tags.find(isOpen)).toContain(`data-pop="${b.id}"`);
        expect(html.match(/<span class="cl-proxy"[^>]*>/g)?.every((t) => / hidden>/.test(t))).toBe(true);
      }
    });
    it(`${theme}: with no \`open\` every window is closed`, () => {
      expect(popTags(draw(fx, theme).html).filter(isOpen)).toEqual([]);
    });
    it(`${theme}: the picture with a window open is the closed picture without one \`hidden\`, byte for byte, and the window still holds its words`, () => {
      const target = branches[1] as TreeNode;
      const closed = draw(fx, theme).html;
      const open = renderMap(fx.model, { ...fx.options, theme, open: target.id }).html;
      expect(open).not.toBe(closed);
      const tag = popTags(closed).find((t) => t.includes(`data-pop="${target.id}"`)) as string;
      expect(closed.replace(tag, tag.replace(' hidden', ''))).toBe(open);
      expect(target.window?.title).toBeDefined();
      expect(open).toContain(`<h3>${esc(target.window?.title ?? '')}</h3>`);
    });
  }
  it('the fixture `branch-window` is the model of `n1-default` with one window open: the model is the same and `options.open` names a branch with a window', () => {
    const bw = load('branch-window');
    expect(bw.model).toStrictEqual(fx.model);
    const open = bw.options.open;
    expect(open).toBeDefined();
    expect(branches.map((b) => b.id)).toContain(open);
    const tags = popTags(draw(bw, 'dark').html);
    expect(tags.filter(isOpen)).toHaveLength(1);
    expect(tags.find(isOpen)).toContain(`data-pop="${open}"`);
  });
  it('refuses a branch without a window, an id that is not in the model and the root, naming the node (a swallowed option is worse than a refused one)', () => {
    const many = load('many');
    const manyBranch = childrenOf(many.model, rootOf(many.model).id)[0] as TreeNode;
    expect(() => renderMap(many.model, { ...many.options, theme: 'dark', open: manyBranch.id })).toThrow(new RegExp(`open "${manyBranch.id}" is a branch without a window`));
    expect(() => renderMap(fx.model, { ...fx.options, theme: 'dark', open: 'ghost' })).toThrow(/open "ghost" is not a node of the model/);
    expect(() => renderMap(fx.model, { ...fx.options, theme: 'dark', open: rootOf(fx.model).id })).toThrow(/is not a branch/);
  });
  it('refuses an open window on the picture of the core alone: the option is not swallowed when nothing can open', () => {
    const empty = load('empty');
    expect(() => renderMap(empty.model, { ...empty.options, theme: 'dark', open: rootOf(empty.model).id })).toThrow(/open "[^"]+" is not a branch/);
  });
});

describe('renderMap, the words of a window are text, never markup (S8e, 2-i-b2)', () => {
  const fx = load('n1-default');
  type Path = readonly (string | number)[];
  const setAt = (value: unknown, path: Path, put: string): unknown => {
    const [head, ...rest] = path;
    if (head === undefined) return put;
    if (Array.isArray(value)) return value.map((v: unknown, i) => (i === head ? setAt(v, rest, put) : v));
    const record = value as Record<string, unknown>;
    return { ...record, [head]: setAt(record[head as string], rest, put) };
  };
  // Twelve texts of a window: the eleven of one with bars and the one of a window with a note (the sentence), and the `line` of a leaf.
  const COMMON: Path[] = [['title'], ['sub'], ['cells', 0, 'label'], ['cells', 0, 'value'], ['closing']];
  const BARS: Path[] = [...COMMON, ['chart', 'caption'], ['chart', 'nowLabel'], ['chart', 'nowValue'], ['chart', 'axis', 0], ['chart', 'axis', 1], ['chart', 'aria']];
  const NOTE: Path[] = [...COMMON, ['chart', 'text']];
  const branchWith = (kind: 'bars' | 'note'): TreeNode => {
    const found = fx.model.nodes.find((n) => n.window?.chart.kind === kind);
    if (found === undefined) throw new Error(`the fixture has no window with a chart of the kind ${kind}`);
    return found;
  };
  const hostile = (slot: string): string => `"><img src=x onerror=window.__${slot.replace(/\W/g, '_')}=1>`;
  const check = (model: TreeModel, payload: string): void => {
    const out = draw(fx, 'dark', model).html;
    expect(out).not.toContain('<img');
    expect(out).not.toContain(payload);
    expect(out).toContain(esc(payload));
  };

  for (const [kind, paths] of [['bars', BARS], ['note', NOTE]] as const) {
    for (const path of paths) {
      it(`${kind}: the text at window.${path.join('.')} is escaped`, () => {
        const branch = branchWith(kind);
        const payload = hostile(`${kind}_${path.join('_')}`);
        check({ ...fx.model, nodes: fx.model.nodes.map((n) => (n.id === branch.id ? { ...n, window: setAt(n.window, path, payload) as TreeNode['window'] } : n)) }, payload);
      });
    }
  }
  it('the `line` of a leaf is escaped', () => {
    const branch = branchWith('bars');
    const leaf = childrenOf(fx.model, branch.id)[0];
    if (leaf === undefined) throw new Error('the branch has no leaf');
    const payload = hostile('line');
    check({ ...fx.model, nodes: fx.model.nodes.map((n) => (n.id === leaf.id ? { ...n, line: payload } : n)) }, payload);
  });
  it('the id of a leaf cannot carry markup through a node: it is refused by its name (the id is a key, not a word)', () => {
    const branch = branchWith('bars');
    const leaf = childrenOf(fx.model, branch.id)[0];
    if (leaf === undefined) throw new Error('the branch has no leaf');
    const evilId = '"><img src=x onerror=window.__id=1>';
    const model: TreeModel = { ...fx.model, nodes: fx.model.nodes.map((n) => (n.id === leaf.id ? { ...n, id: evilId } : n.parent === leaf.id ? { ...n, parent: evilId } : n)) };
    expect(() => draw(fx, 'dark', model)).toThrow(/bad-id|outside letters/);
  });
});

// S8j: the list of links of a fixture. Every expectation is read from the fixture: its branches, their ids, their labels, their `list`.
describe('renderMap, the list of links of a fixture (S8j)', () => {
  for (const name of NAMES) {
    describe(`the fixture ${name}`, () => {
      const fx = load(name);
      const root = rootOf(fx.model);
      const branches = childrenOf(fx.model, root.id);
      for (const theme of THEMES) {
        const html = renderMap(fx.model, { ...fx.options, theme }).html;
        it(`${theme}: every branch has its words in the fixture, and the list has one item for each, in the order of the model, asking by the id`, () => {
          expect(branches.every((b) => b.list !== undefined)).toBe(true);
          const at = html.indexOf('<ul class="cl-blist">');
          expect(at).toBeGreaterThan(-1);
          const list = html.slice(at, html.indexOf('</ul>', at));
          expect([...list.matchAll(/data-branch="([^"]*)"/g)].map((m) => m[1])).toEqual(branches.map((b) => esc(b.id)));
          expect([...list.matchAll(/<span class="t2 sm">([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(branches.map((b) => esc(b.list?.text ?? '')));
          expect([...list.matchAll(/class="cl-lk" data-branch="[^"]*">([^<]*)<\/button>/g)].map((m) => m[1])).toEqual(branches.map((b) => esc(b.label)));
        });
      }
    });
  }
  it('a name with spaces asks by the id of the branch, not by the name: the fixture `many` has a branch whose label and id differ', () => {
    const fx = load('many');
    const odd = childrenOf(fx.model, rootOf(fx.model).id).filter((b) => b.label !== b.id);
    expect(odd.length).toBeGreaterThan(0);
    const html = renderMap(fx.model, { ...fx.options, theme: 'dark' }).html;
    for (const b of odd) expect(html).toContain(`class="cl-lk" data-branch="${esc(b.id)}">${esc(b.label)}</button>`);
  });
  it('a model with no list draws none (the fixture of a root alone, and `empty`)', () => {
    const fx = load('empty');
    expect(renderMap(fx.model, { ...fx.options, theme: 'dark' }).html).not.toContain('cl-blist');
  });
});
