// S7 and S3r (slice 5a(ii) of N4): the numbers of the queue of a node reach the picture as two attributes on the element that carries `data-node-id`,
// and nowhere else. The module draws no number, writes no caption, sums nothing (the sum over a department is the caller's work, N16), and a field about a
// person that a caller slips into a node or into `queue` (past the types, `as unknown`) is written nowhere.
// The model comes from the fixture (`n1-default`, `many`, `empty`), the numbers from `queueOf` below: no literal of the picture is copied here.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { layoutMap } from '../src/geometry.js';
import type { LayoutInput } from '../src/geometry.js';
import { drawMap } from '../src/layers.js';
import { renderMap } from '../src/render.js';
import type { MapOptions, QueueNumbers, Theme, TreeModel, TreeNode } from '../src/types.js';
import { MAP_DIR } from './tsc-helper.js';

interface Fixture {
  readonly model: TreeModel;
  readonly options: Omit<MapOptions, 'theme'>;
}
const load = (name: string): Fixture => JSON.parse(readFileSync(join(MAP_DIR, 'fixtures', `${name}.json`), 'utf8')) as Fixture;
const THEMES: readonly Theme[] = ['dark', 'light'];

// The levels of a node: 0 the root, 1 a branch, 2 a leaf, 3 a small leaf.
const levelOf = (model: TreeModel, node: TreeNode): number => {
  const byId = new Map(model.nodes.map((n) => [n.id, n]));
  let level = 0;
  for (let up = node.parent; up !== undefined; up = byId.get(up)?.parent) level++;
  return level;
};

// Every second node of a level gets numbers, the others none (a node without `queue` must show no attribute). A parent always holds its own
// numbers, never the sum of its children: the root 1/0 over children of thousands; a leaf 7319/4253 over small leaves of single digits.
const queueOf = (level: number, index: number): QueueNumbers | undefined => {
  if (index % 2 === 1) return undefined;
  if (level === 0) return { open: 1, unassigned: 0 };
  if (level === 1) return { open: 2 + index, unassigned: 0 };
  if (level === 2) return { open: 7319 + index, unassigned: 4253 + index };
  return { open: 5, unassigned: index === 0 ? 0 : 1 };
};
const withQueues = (model: TreeModel): TreeModel => {
  const seen = new Map<number, number>();
  return {
    ...model,
    nodes: model.nodes.map((n) => {
      const level = levelOf(model, n);
      const index = seen.get(level) ?? 0;
      seen.set(level, index + 1);
      const queue = queueOf(level, index);
      return queue === undefined ? n : { ...n, queue };
    }),
  };
};

// One drawing of the markup: the wide svg or the compact one; a core alone is one element.
const drawing = (html: string, kind: 'wide' | 'compact'): string => {
  const from = html.indexOf(`<svg class="cl-mapsvg cl-art ${kind}"`);
  if (from < 0) return html;
  return html.slice(from, html.indexOf('</svg>', from));
};
// The opening tag that carries the id of a node: every id is letters, digits, "-" and "_" (the validation of the model), so it goes into a pattern as it is.
const tagOf = (markup: string, id: string): string[] => [...markup.matchAll(new RegExp(`<[a-z]+ [^>]*data-node-id="${id}"[^>]*>`, 'g'))].map((m) => m[0]);
const queueTags = (markup: string): string[] => [...markup.matchAll(/<[a-z]+ [^>]*data-queue-[^>]*>/g)].map((m) => m[0]);
const ATTRS = (q: QueueNumbers): string => ` data-queue-open="${String(q.open)}" data-queue-unassigned="${String(q.unassigned)}"`;
// The markup without the two attributes of the queue, and its text: the numbers must be found in neither.
const withoutQueueAttrs = (markup: string): string => markup.replace(/ data-queue-open="[^"]*" data-queue-unassigned="[^"]*"/g, '');
const textOf = (markup: string): string => markup.replace(/<[^>]*>/g, ' ');
const loud = (model: TreeModel): number[] => [...new Set(model.nodes.flatMap((n) => (n.queue === undefined ? [] : [n.queue.open, n.queue.unassigned])).filter((n) => n >= 1000))];

describe.each(['n1-default', 'many'] as const)('the queue numbers on the picture of "%s"', (name) => {
  const fx = load(name);
  const model = withQueues(fx.model);
  const withNumbers = model.nodes.filter((n) => n.queue !== undefined);

  it('the control: the model has numbers on every level and nodes without them', () => {
    expect(new Set(withNumbers.map((n) => levelOf(model, n))).size, 'levels with numbers').toBeGreaterThanOrEqual(3);
    expect(withNumbers.length, 'nodes with numbers').toBeLessThan(model.nodes.length);
    expect(loud(model).length, 'numbers of 1000 and more to look for').toBeGreaterThan(0);
  });

  describe.each(THEMES)('in the %s theme', (theme) => {
    const html = renderMap(model, { ...fx.options, theme }).html;

    it.each(['wide', 'compact'] as const)('the %s drawing writes the two numbers on the element of each node that has them, and on no other', (kind) => {
      const markup = drawing(html, kind);
      for (const node of model.nodes) {
        const tags = tagOf(markup, node.id);
        expect(tags, `the element of ${node.id}`).toHaveLength(1);
        if (node.queue === undefined) expect(tags[0], `${node.id} has no queue`).not.toContain('data-queue-');
        else expect(tags[0], `${node.id} has a queue`).toContain(ATTRS(node.queue));
      }
      expect(queueTags(markup), 'the elements with numbers are the nodes with numbers').toHaveLength(withNumbers.length);
      for (const tag of queueTags(markup)) expect(tag, 'a number sits on an element that names its node').toContain(' data-node-id="');
    });

    it('a parent shows its own numbers, never the sum of its children (the sum is the work of the caller)', () => {
      const markup = drawing(html, 'wide');
      const root = model.nodes.find((n) => n.parent === undefined);
      expect(root?.queue, 'the control: the root has numbers').toEqual({ open: 1, unassigned: 0 });
      expect(tagOf(markup, root?.id ?? '')[0]).toContain(ATTRS({ open: 1, unassigned: 0 }));
      const leaf = withNumbers.find((n) => levelOf(model, n) === 2);
      expect(leaf, 'the control: a leaf has numbers').toBeDefined();
      expect(tagOf(markup, leaf?.id ?? '')[0]).toContain(ATTRS(leaf?.queue ?? { open: -1, unassigned: -1 }));
    });

    it('the picture with the numbers is the picture without them plus the two attributes, byte for byte (no number in a text, an aria, a tip or a place)', () => {
      expect(withoutQueueAttrs(html)).toBe(renderMap(fx.model, { ...fx.options, theme }).html);
    });

    it('the numbers are in no other attribute, in no aria and in no text of the picture', () => {
      const markup = withoutQueueAttrs(html);
      const numbers = loud(model);
      expect(numbers.length).toBeGreaterThan(0);
      for (const n of numbers) {
        const found = new RegExp(`(?<![\\w.#-])${String(n)}(?![\\w.])`);
        expect(found.test(html), `the control: ${String(n)} is in the markup with the attributes`).toBe(true);
        expect(found.test(markup), `${String(n)} outside the two attributes`).toBe(false);
        expect(found.test(textOf(html)), `${String(n)} in the text of the picture`).toBe(false);
      }
      expect(markup, 'no word of the queue outside the two attributes').not.toMatch(/data-queue-(?!open=|unassigned=)/);
    });
  });
});

describe('a model with no numbers draws no attribute of the queue', () => {
  it.each(['n1-default', 'many', 'busy', 'branch-window', 'empty'] as const)('"%s"', (name) => {
    const fx = load(name);
    expect(renderMap(fx.model, { ...fx.options, theme: 'dark' }).html).not.toContain('data-queue');
  });
});

describe('the root alone (a map with no data yet)', () => {
  it('writes its numbers on its own svg, and the zero stays', () => {
    const fx = load('empty');
    const root = fx.model.nodes[0];
    expect(fx.model.nodes, 'the control: the fixture is the root alone').toHaveLength(1);
    const model: TreeModel = { ...fx.model, nodes: [{ ...(root as TreeNode), queue: { open: 3, unassigned: 0 } }] };
    const html = renderMap(model, { ...fx.options, theme: 'dark' }).html;
    const tag = tagOf(html, root?.id ?? '')[0] ?? '';
    expect(tag).toContain(' data-node-id="');
    expect(tag).toContain(ATTRS({ open: 3, unassigned: 0 }));
    expect(queueTags(html)).toHaveLength(1);
  });
});

describe('a dimmed leaf, drawn directly (`renderMap` never makes one: the adapter does not set `dim`)', () => {
  it('keeps its numbers like any leaf', () => {
    const input: LayoutInput = {
      kind: 'radial', W: 1000, cy: 330, rx: 262, ry: 158, start: -62, bins: [[1, 1], [2, 2], [3, 4], [5, 99]], dotR: 9,
      core: { t: 'Core', id: 'core' },
      aria: 'The picture',
      branches: [{ id: 'one', name: 'One', open: 1, going: true, dots: [{ id: 'one-0', st: 'working' }, { id: 'one-1', st: 'waiting', dim: true, queue: { open: 9, unassigned: 0 } }] }],
    };
    const html = drawMap(layoutMap(input), { theme: 'dark', core: input.core, aria: 'The picture' });
    const dim = html.match(/<g class="marks dim">[\s\S]*?<\/g><\/g>/)?.[0] ?? '';
    expect(dim, 'the dimmed leaf names itself').toContain('data-lf="one-1" data-node-id="one-1"');
    expect(dim).toContain(ATTRS({ open: 9, unassigned: 0 }));
  });
});

// S3r: the types keep a field about a person out of a node and out of `queue`; here a caller that gets past the types (`as unknown`) still
// finds it nowhere in the picture. On the HEAD of the slice this is green by design (the module copies no field it does not name); a writer that copies the
// fields of a node, or the keys of `queue`, into attributes turns it red (mutant P3).
// A value that is not a number (a caller past the types) goes through `esc` like every text: it cannot break out of the attribute and open a new one.
describe('a value that is not a number cannot break out of its attribute', () => {
  it('writes the quote as an entity, and no attribute of the caller\'s making', () => {
    const fx = load('n1-default');
    const leaf = fx.model.nodes.find((n) => levelOf(fx.model, n) === 2);
    const hostile = { ...fx.model, nodes: fx.model.nodes.map((n) => (n.id === leaf?.id ? ({ ...n, queue: { open: '1" data-x="y', unassigned: '<b>' } } as unknown as TreeNode) : n)) } as TreeModel;
    const html = renderMap(hostile, { ...fx.options, theme: 'dark' }).html;
    expect(leaf, 'the control: the fixture has a leaf').toBeDefined();
    expect(html).not.toContain('data-x="y"');
    expect(html).toContain(' data-queue-open="1&quot; data-x=&quot;y" data-queue-unassigned="&lt;b&gt;"');
  });
});

describe('S3r: a field about a person, slipped in past the types, is written nowhere', () => {
  const fx = load('n1-default');
  const leaf = fx.model.nodes.find((n) => levelOf(fx.model, n) === 2);
  const hostile = {
    ...fx.model,
    nodes: fx.model.nodes.map((n) => (n.id === leaf?.id
      ? ({ ...n, person: 'Alice Example', queue: { open: 4, unassigned: 1, person: 'Alice Example', assignee: 'Alice Example' } } as unknown as TreeNode)
      : n)),
  } as TreeModel;
  it.each(THEMES)('in the %s theme neither the text, nor an attribute, nor an attribute name of the picture has it', (theme) => {
    expect(leaf, 'the control: the fixture has a leaf').toBeDefined();
    const html = renderMap(hostile, { ...fx.options, theme }).html;
    expect(html).not.toContain('Alice Example');
    expect(html).not.toMatch(/data-(queue-)?(person|assignee|owner)/);
  });
  it('the control: the two numbers of that leaf are written, the rest of its `queue` is not', () => {
    const tag = tagOf(renderMap(hostile, { ...fx.options, theme: 'dark' }).html.slice(0), leaf?.id ?? '')[0] ?? '';
    expect(tag).toContain(ATTRS({ open: 4, unassigned: 1 }));
  });
});
