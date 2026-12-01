import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from './fixtures.js';
import { FIXTURES_DIR, MOCK_PROVENANCE_FILE, MOCK_SHOTS, SELECTORS, mockShotName, type MockProvenance } from './map-contract.js';

// S7 (test-design A, slice 5a(ii), part B): the numbers of the queue of a node reach the picture as two attributes, `data-queue-open` and `data-queue-unassigned`,
// on the element that carries the id of the node, and nowhere else. The page `queue` draws the fixture `queue`, a copy of `n1-default` in which every second node of
// each of the four levels carries `queue` and the others none. So the page is held against the page `default` of the same size and theme in three ways:
//  - the markup: the root of the picture of `queue`, with the two attributes taken off every element that has them, is the root of the picture of `default` character
//    for character, and so are the two texts. Nothing but the two attributes differs, so no number is in another attribute, in a text, in a title or in a class;
//  - the carriers: the elements that have the attributes are the nodes the fixture gives numbers, each with `String(n)` of its own numbers (a parent has its own, never
//    the sum of its children), and a node without `queue` has neither attribute;
//  - the pixels: the two screenshots are the same bytes, with no tolerance. A control puts a rule on the attribute and must see the picture change, so equal bytes
//    are not the answer of a comparison that cannot see.
// The size and the width of the shot are the ones S1 uses for `default` (the box of the mock), so the page is the picture the stand holds against the mock.
// S3r (a field about a person that a caller slips in past the types is written nowhere) is held by packages/map/test/queue-attrs.test.ts on the markup: the repository
// guard of the invariants reads packages/map/fixtures, so no fixture carries a field about a person, and the stand has no page to put it on.
interface QueueNumbers {
  open: number;
  unassigned: number;
}
interface QueueFixture {
  model: { nodes: { id: string; parent?: string; queue?: QueueNumbers }[] };
}
const fixture = JSON.parse(readFileSync(resolve(FIXTURES_DIR, 'queue.json'), 'utf8')) as QueueFixture;
const nodes = fixture.model.nodes;
const byId = new Map(nodes.map((n) => [n.id, n]));
const levelOf = (node: { parent?: string }): number => {
  let level = 0;
  for (let up = node.parent; up !== undefined; up = byId.get(up)?.parent) level += 1;
  return level;
};
const WITH_QUEUE = nodes.filter((n) => n.queue !== undefined) as { id: string; parent?: string; queue: QueueNumbers }[];
// The numbers of four digits and more: a small number is a token of coordinates and ids too, so only these can be searched for as a number.
const BIG = [...new Set(WITH_QUEUE.flatMap((n) => [n.queue.open, n.queue.unassigned]).filter((n) => n >= 1000))].map(String);
const hasToken = (text: string, token: string): boolean => new RegExp(`(?<![0-9.])${token}(?![0-9])`).test(text);

const provenance = JSON.parse(readFileSync(resolve(MOCK_PROVENANCE_FILE), 'utf8')) as MockProvenance;
const SHOTS = MOCK_SHOTS.filter((shot) => shot.scene === 'default');
const PICTURE = { animations: 'disabled', scale: 'css' } as const;
const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex').slice(0, 12);

function firstDifference(a: string, b: string): string {
  if (a === b) return '';
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return `lengths ${a.length} and ${b.length}; first difference at ${i}: «${a.slice(Math.max(0, i - 60), i + 60)}» against «${b.slice(Math.max(0, i - 60), i + 60)}»`;
}

test.describe('the numbers of the queue of a node', () => {
  test('the queue scene is what the test says: numbers on a node of every level and none on another node of each level below the root, a parent with its own numbers (the control of S7)', () => {
    expect(WITH_QUEUE.length, 'the nodes that carry numbers').toBeGreaterThan(0);
    for (const level of [0, 1, 2, 3]) {
      const atLevel = nodes.filter((n) => levelOf(n) === level);
      expect(atLevel.filter((n) => n.queue !== undefined).length, `level ${level}: nodes with numbers`).toBeGreaterThan(0);
      // The root is the one node of its level, so it cannot be both; a root without numbers is held by queue-attrs.test.ts (and the `default` page).
      if (level > 0) expect(atLevel.filter((n) => n.queue === undefined).length, `level ${level}: nodes without numbers`).toBeGreaterThan(0);
    }
    const root = WITH_QUEUE.find((n) => levelOf(n) === 0);
    expect(root?.queue, 'the root keeps its own numbers').toEqual({ open: 1, unassigned: 0 });
    const parentNotASum = WITH_QUEUE.filter((n) => {
      const below = WITH_QUEUE.filter((c) => c.parent === n.id);
      return below.length > 0 && below.reduce((sum, c) => sum + c.queue.open, 0) !== n.queue.open;
    });
    expect(parentNotASum.length, 'a parent whose numbers are not the sum of the numbers of its children').toBeGreaterThan(0);
    expect(BIG.length, 'numbers of four digits that a search can tell from a coordinate').toBeGreaterThan(0);
  });

  for (const shot of SHOTS) {
    const name = mockShotName(shot);
    const taken = provenance.shots.find((s) => s.name === name);
    test(`the queue page in the ${shot.theme} theme at ${shot.viewport.width} px is the default page with two attributes more on the nodes that have numbers, and nothing else (S7) @path:map-queue-numbers`, async ({ page }) => {
      if (!taken) throw new Error(`${name}: the provenance of the mock has no such shot`);
      await page.setViewportSize(shot.viewport);
      const open = async (scene: string): Promise<void> => {
        await page.goto(`/${scene}-${shot.theme}.html?w=${taken.box.width}`);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.locator(SELECTORS.root)).toHaveCount(1);
      };
      const root = page.locator(SELECTORS.root);

      await open('default');
      const plain = await root.evaluate((el) => ({ html: el.outerHTML, text: el.textContent ?? '', carriers: el.querySelectorAll('[data-queue-open], [data-queue-unassigned]').length }));
      const plainPixels = await root.screenshot(PICTURE);
      expect(plain.carriers, 'the default page has no numbers of a queue').toBe(0);
      for (const token of BIG) expect(hasToken(plain.html, token), `the default page has no ${token} (the control of the search)`).toBe(false);

      await open('queue');
      const queued = await root.evaluate((el) => {
        const carriers = [...el.querySelectorAll('[data-queue-open], [data-queue-unassigned]')].map((c) => ({
          id: c.getAttribute('data-node-id'),
          open: c.getAttribute('data-queue-open'),
          unassigned: c.getAttribute('data-queue-unassigned'),
          drawing: c.closest('svg.cl-art')?.classList.contains('compact') ? 'compact' : 'wide',
        }));
        const copy = el.cloneNode(true) as Element;
        for (const c of [copy, ...copy.querySelectorAll('*')]) {
          c.removeAttribute('data-queue-open');
          c.removeAttribute('data-queue-unassigned');
        }
        return { html: copy.outerHTML, text: el.textContent ?? '', carriers };
      });
      const queuedPixels = await root.screenshot(PICTURE);

      // The markup: nothing but the two attributes differs.
      expect(firstDifference(queued.html, plain.html), 'the picture of the queue page, minus the two attributes, against the picture of the default page').toBe('');
      expect(firstDifference(queued.text, plain.text), 'the text of the queue page against the text of the default page').toBe('');

      // The carriers: the nodes the fixture gives numbers, each with String(n) of its own two numbers; a drawing that repeats a node (the compact one) repeats its numbers.
      const want = new Map(WITH_QUEUE.map((n) => [n.id, { open: String(n.queue.open), unassigned: String(n.queue.unassigned) }]));
      const wide = queued.carriers.filter((c) => c.drawing === 'wide');
      expect(queued.carriers.every((c) => c.id !== null && c.open !== null && c.unassigned !== null), 'every carrier has the id and both attributes').toBe(true);
      expect(wide.map((c) => c.id).sort(), 'the carriers of the wide drawing against the nodes that have numbers in the fixture').toEqual([...want.keys()].sort());
      for (const c of queued.carriers) expect({ open: c.open, unassigned: c.unassigned }, `the numbers of ${c.id} in the ${c.drawing} drawing`).toEqual(want.get(c.id ?? ''));
      const carried = queued.carriers.flatMap((c) => [c.open, c.unassigned]);
      for (const token of BIG) expect(carried, `${token} is found in the attributes (the control of the search)`).toContain(token);

      // The pixels: the same bytes, no tolerance.
      expect({ bytes: queuedPixels.length, hash: sha(queuedPixels) }, 'the screenshot of the queue page against the screenshot of the default page').toEqual({ bytes: plainPixels.length, hash: sha(plainPixels) });

      // The control: a rule keyed on the attribute moves the picture, so equal bytes above are the answer of a comparison that can see.
      await page.addStyleTag({ content: '[data-queue-open] { opacity: 0.4; }' });
      const marked = await root.screenshot(PICTURE);
      expect(sha(marked), 'a rule on data-queue-open changes the pixels (the control of the comparison)').not.toBe(sha(plainPixels));
    });
  }
});
