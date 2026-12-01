import { describe, expect, it } from 'vitest';
import { normalizeTables } from '../e2e/dom-normalize.js';

// S1d (test-design A, slice 3b): the table of the DOM of the mock is compared with the table of the stand after three named differences and
// no other. This file keeps the normaliser honest: each difference is removed where it is, counted, and a row that merely looks like one is left.
const ZOOM = ['button class=wa-btn wa-btn--neutral-outline wa-btn--sm cl-zoomout style=display: none;', 'span class=wa-btn__content', 'span: Whole map'];
const TOOLTIP = ['div aria-hidden=true class=cl-ltip hidden=', 'div class=hd'];

describe('the three named differences between the table of the mock and the table of the stand (S1d)', () => {
  it('leaves two equal tables equal, with every count at zero', () => {
    const rows = ['div class=cl-artmap', 'ul class=cl-acts', 'g class=orb style=animation-duration:5.3s;animation-delay:-0.1s'];
    const out = normalizeTables(rows, rows);
    expect(out.mock).toEqual(rows);
    expect(out.stand).toEqual(rows);
    expect(out.counts).toEqual({ moved: 0, ids: 0, orbs: 0, runtime: 0 });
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

  it('runtime: drops the button "Whole map" as the three rows it is and the tooltip box and its head as the last two rows of the table, and counts them', () => {
    const mock = ['div class=cl-artmap', ...ZOOM, 'ul class=cl-blist', ...TOOLTIP];
    const out = normalizeTables(mock, []);
    expect(out.mock).toEqual(['div class=cl-artmap', 'ul class=cl-blist']);
    expect(out.counts.runtime).toBe(5);
  });

  it('runtime: a row that only looks like a runtime row stays (not the three in this order, not the last two)', () => {
    const lone = ['div class=cl-artmap', ZOOM[0] ?? '', 'ul class=cl-blist'];
    expect(normalizeTables(lone, []).mock).toEqual(lone);
    const broken = ['div class=cl-artmap', ZOOM[0] ?? '', 'span: Whole map', 'ul class=cl-blist'];
    expect(normalizeTables(broken, []).mock).toEqual(broken);
    const early = ['div aria-hidden=true class=cl-ltip hidden=', 'div class=hd', 'ul class=cl-blist', 'p class=cl-sub'];
    expect(normalizeTables(early, []).mock).toEqual(early);
    expect(normalizeTables(early, []).counts.runtime).toBe(0);
  });

  it('a stand that has an extra or a missing row is still different after the normalising (nothing is swallowed on its side)', () => {
    const mock = ['div class=cl-artmap', 'ul class=cl-blist'];
    const missing = normalizeTables(mock, ['div class=cl-artmap']);
    const extra = normalizeTables(mock, [...mock, 'p class=cl-sub']);
    expect(missing.stand).not.toEqual(missing.mock);
    expect(extra.stand).not.toEqual(extra.mock);
  });
});
