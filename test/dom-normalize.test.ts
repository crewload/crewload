import { describe, expect, it } from 'vitest';
import { normalizeTables } from '../e2e/dom-normalize.js';

// S1d (test-design A, slice 3b): the table of the DOM of the mock is compared with the table of the stand after four named differences and
// no other. This file keeps the normaliser honest: each difference is removed where it is, counted, and a row that merely looks like one is left.

describe('the four named differences between the table of the mock and the table of the stand (S1d)', () => {
  it('leaves two equal tables equal, with every count at zero', () => {
    const rows = ['div class=cl-artmap', 'ul class=cl-acts', 'g class=orb style=animation-duration:5.3s;animation-delay:-0.1s'];
    const out = normalizeTables(rows, rows);
    expect(out.mock).toEqual(rows);
    expect(out.stand).toEqual(rows);
    expect(out.counts).toEqual({ moved: 0, ids: 0, orbs: 0, e5: 0, nodeId: { core: 0, branch: 0, leaf: 0, small: 0 } });
  });

  it('moved (N4-23): takes the three inline styles off the rows of the mock, counts them, and takes nothing else off those rows', () => {
    const mock = [
      'ul class=cl-acts style=margin-top:8px',
      'button class=cl-lk data-card=s1 style=font-weight:400',
      'p class=cl-sub style=margin-top:6px',
      'ul class=cl-acts style=margin-top:9px',
      'button class=cl-lk data-card=s2 style=font-weight:600',
      'p class=cl-sub style=color:red',
      'div class=other style=margin-top:8px',
    ];
    const out = normalizeTables(mock, []);
    expect(out.mock).toEqual([
      'ul class=cl-acts',
      'button class=cl-lk data-card=s1',
      'p class=cl-sub',
      'ul class=cl-acts style=margin-top:9px',
      'button class=cl-lk data-card=s2 style=font-weight:600',
      'p class=cl-sub style=color:red',
      'div class=other style=margin-top:8px',
    ]);
    expect(out.counts.moved).toBe(3);
  });

  it('moved: the stand is never touched, so a stand that still carries an inline style stays different', () => {
    const stand = ['ul class=cl-acts style=margin-top:8px'];
    expect(normalizeTables(['ul class=cl-acts'], stand).stand).toEqual(stand);
  });

  const WIDE = 'svg aria-label=Map of agent sessions on this machine: 12 sessions in 6 project folders. class=cl-mapsvg cl-art wide role=group';
  const COMPACT = 'svg aria-label=Map of agent sessions on this machine: 12 sessions in 6 project folders. class=cl-mapsvg cl-art compact role=group';

  it('e5 (Q-3): puts tabindex=-1 last on the row of each svg of a map with branches, on the side of the mock, and counts them', () => {
    const out = normalizeTables([WIDE, COMPACT], []);
    expect(out.mock).toEqual([`${WIDE} tabindex=-1`, `${COMPACT} tabindex=-1`]);
    expect(out.counts.e5).toBe(2);
  });

  it('e5: a row that is not the svg of a map with branches is left as it is', () => {
    const rows = [
      'svg aria-label=This machine class=cl-mapsvg cl-art role=img',
      'svg aria-hidden=true class=cl-defs',
      'svg aria-hidden=true class=cl-ic cl-mapsvg style=display:inline-block;width:16px;height:16px',
      'svg aria-label=Spend per day for web-app over 14 days, today about 8.00 dollars role=img',
      // an svg of the mock that already carries the attribute is not given a second one
      `${WIDE} tabindex=-1`,
      // the words in another place of a row are not the svg
      'div aria-label=class=cl-mapsvg cl-art wide role=group',
    ];
    const out = normalizeTables(rows, []);
    expect(out.mock).toEqual(rows);
    expect(out.counts.e5).toBe(0);
  });

  it('e5: the stand is never touched, so a stand without the attribute stays different from the mock and a stand with it is equal', () => {
    const withoutAttribute = normalizeTables([WIDE], [WIDE]);
    expect(withoutAttribute.stand).toEqual([WIDE]);
    expect(withoutAttribute.stand).not.toEqual(withoutAttribute.mock);
    const withAttribute = normalizeTables([WIDE], [`${WIDE} tabindex=-1`]);
    expect(withAttribute.stand).toEqual(withAttribute.mock);
  });

  it('ids (N4-20): writes the folder with spaces the way the fixture writes it, in the id attributes only, and counts the rows', () => {
    const mock = [
      'path class=twg twg-s data-l=m-4 more folders-3',
      'g aria-label=Codex session in 4 more folders: Done, 3 min since last action class=lf data-lf=m-4 more folders-2 data-sw=done q data-tip=Codex|Done|~/work/4 more folders|3 min since last action role=button tabindex=-1',
      'g class=more data-card=m-4 more folders-0',
    ];
    const out = normalizeTables(mock, []);
    expect(out.mock[0]).toBe('path class=twg twg-s data-l=m-4-more-folders-3');
    expect(out.mock[1]).toBe(
      'g aria-label=Codex session in 4 more folders: Done, 3 min since last action class=lf data-lf=m-4-more-folders-2 data-sw=done q data-tip=Codex|Done|~/work/4 more folders|3 min since last action role=button tabindex=-1',
    );
    // another attribute that happens to hold the words is not an id: it is left as it is.
    expect(out.mock[2]).toBe('g class=more data-card=m-4 more folders-0');
    expect(out.counts.ids).toBe(2);
  });

  it('orbs: the delays are masked on both sides, and only when an id was changed', () => {
    const orb = (delay: string): string => `g class=orb style=animation-duration:5.3s;animation-delay:${delay}`;
    const changed = normalizeTables(['path class=twg data-l=m-4 more folders-0', orb('-5.5s'), orb('-0.1s')], [orb('-4.9s'), orb('-4.3s')]);
    expect(changed.mock.slice(1)).toEqual([orb('<seeded>'), orb('<seeded>')]);
    expect(changed.stand).toEqual([orb('<seeded>'), orb('<seeded>')]);
    expect(changed.counts.orbs).toBe(2);
    // No id changed: the delays are compared as they are.
    const same = normalizeTables([orb('-5.5s')], [orb('-4.9s')]);
    expect(same.mock).toEqual([orb('-5.5s')]);
    expect(same.stand).toEqual([orb('-4.9s')]);
    expect(same.counts.orbs).toBe(0);
    // The duration is not masked: only the delay follows the seed.
    const other = normalizeTables(['path class=twg data-l=m-4 more folders-0', 'g class=orb style=animation-duration:5.3s;animation-delay:-1s'], ['g class=orb style=animation-duration:6.1s;animation-delay:-1s']);
    expect(other.mock[1]).not.toBe(other.stand[0]);
  });

  it('a stand that has an extra or a missing row is still different after the normalising (nothing is swallowed on its side)', () => {
    const mock = ['div class=cl-artmap', 'ul class=cl-blist'];
    const missing = normalizeTables(mock, ['div class=cl-artmap']);
    const extra = normalizeTables(mock, [...mock, 'p class=cl-sub']);
    expect(missing.stand).not.toEqual(missing.mock);
    expect(extra.stand).not.toEqual(extra.mock);
  });
});

describe('nodeId (slice 5a): the id of a node is put on the rows of the mock from the row itself or the fixture, never from the stand (S1d)', () => {
  const ids = { root: 'r', small: { 'l1-s0': 'helper-a', 'l1-s1': 'helper-b' } };
  const mock = [
    'svg aria-label=Map class=cl-mapsvg cl-art wide role=group',
    'g aria-label=Folder b1 class=br data-bb=1 2 3 4 data-cl-branch=b1 data-hx=5 data-md=9 data-te=7 8 role=group',
    'g aria-label=Session in b1: Idle. class=lf data-card=l1 data-lf=l1 data-sw=idle c role=button tabindex=-1',
    'g aria-label=Sub-agent: Idle. class=lf lf-sub data-lf=l1-s0 data-parent=l1 data-sw=idle c role=button tabindex=-1',
    'g aria-label=Sub-agent: Idle. class=lf lf-sub data-lf=l1-s1 data-parent=l1 data-sw=idle c role=button tabindex=-1',
  ];
  const want = [
    'svg aria-label=Map class=cl-mapsvg cl-art wide data-node-id=r role=group tabindex=-1',
    'g aria-label=Folder b1 class=br data-bb=1 2 3 4 data-cl-branch=b1 data-hx=5 data-md=9 data-node-id=b1 data-te=7 8 role=group',
    'g aria-label=Session in b1: Idle. class=lf data-card=l1 data-lf=l1 data-node-id=l1 data-sw=idle c role=button tabindex=-1',
    'g aria-label=Sub-agent: Idle. class=lf lf-sub data-lf=l1-s0 data-node-id=helper-a data-parent=l1 data-sw=idle c role=button tabindex=-1',
    'g aria-label=Sub-agent: Idle. class=lf lf-sub data-lf=l1-s1 data-node-id=helper-b data-parent=l1 data-sw=idle c role=button tabindex=-1',
  ];

  it('works the id out for the core, a branch, a leaf and each small leaf, in the place its attribute sorts to, and counts each class', () => {
    const out = normalizeTables(mock, want, ids);
    expect(out.mock).toEqual(want);
    expect(out.counts.nodeId).toEqual({ core: 1, branch: 1, leaf: 1, small: 2 });
  });
  it('the stand is never touched: a stand with another id, or none, on a node stays different from the mock', () => {
    const other = want.map((row, i) => (i === 3 ? row.replace('data-node-id=helper-a', 'data-node-id=l1-s0') : row));
    expect(normalizeTables(mock, other, ids).stand).not.toEqual(normalizeTables(mock, other, ids).mock);
    const none = want.map((row) => row.replace(/ data-node-id=\S+/, ''));
    expect(normalizeTables(mock, none, ids).stand).not.toEqual(normalizeTables(mock, none, ids).mock);
  });
  it('without ids nothing is added, and a small leaf the fixture does not know is refused by name', () => {
    // The svg still gets its tabindex (the class e5 does not depend on the ids); no row gets a data-node-id.
    expect(normalizeTables(mock, mock).mock.some((row) => row.includes('data-node-id'))).toBe(false);
    expect(() => normalizeTables(mock, [], { root: 'r', small: {} })).toThrow(/small leaf l1-s0/);
  });
});
