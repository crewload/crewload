// The table of the DOM of the mock (the shot, e2e/dom-table.ts) against the table of the stand (S1d). The two tables are equal except in three
// places, each named here, each counted, each with a card that removes it. Nothing else is normalised: any other row that differs stays a red test.
//   1. moved   N4-23: the three inline styles of the mock's window (`margin-top:8px` on the list of lines, `font-weight:400` on the button of a line,
//              `margin-top:6px` on the closing line) are rules of the CSS of the module; the stand draws the same pixels without the attribute.
//   2. ids     N4-20: the mock builds the id of a leaf from the name of a folder with spaces (`m-4 more folders-0`); the module refuses such an id
//              (`bad-id`), the fixture carries it with hyphens. The pseudo-random delay of the orb of a leaf is seeded by that id, so when an id was
//              changed the delays of the orbs differ (they only set the phase of an animation that the shot freezes): they are masked in BOTH tables.
//   3. e5      Q-3 of N4: the picture of the module takes its svg out of the order of Tab (E5 of src/interact.ts: `tabindex=-1` on every svg.cl-art of a map with branches); the
//              mock does not, so its table lacks the attribute. The row of the svg of the mock gets it here, on the mock side; the stand is never touched, so the stand that
//              loses E5 (or keeps the attribute on only one of the two pictures) is a red S1d. The attribute comes last in a row (the attributes of a row are sorted).
// A function of this file runs in node (the spec and the test), never in the page.

export interface NormalizedTables {
  mock: string[];
  stand: string[];
  // How many rows of each class were touched; the spec writes them to its annotations so a drift of the count is seen, and a class with
  // a count of zero where the scene has the thing (windows, the folder with spaces) fails the unit test of the normaliser.
  counts: { moved: number; ids: number; orbs: number; e5: number };
}

const MOVED: readonly { pattern: RegExp; keep: string }[] = [
  { pattern: /^(ul class=cl-acts) style=margin-top:8px$/, keep: '$1' },
  { pattern: /^(button class=cl-lk data-card=\S+) style=font-weight:400$/, keep: '$1' },
  { pattern: /^(p class=cl-sub) style=margin-top:6px$/, keep: '$1' },
];

// The svg of a map with branches, wide or compact: the empty map (`role=img`) has no branches, the script of the picture leaves it as it is, and the rows of the icons and of the sparklines are not it.
const PICTURE_SVG = /^(svg .*class=cl-mapsvg cl-art (?:wide|compact) role=group)$/;

const SPACED_ID = /(\bdata-lf?=m-\d+) more folders-/g;
const ORB = /^(g class=orb style=animation-duration:[\d.]+s;animation-delay:)-?[\d.]+s$/;

export function normalizeTables(mockRows: readonly string[], standRows: readonly string[]): NormalizedTables {
  const counts = { moved: 0, ids: 0, orbs: 0, e5: 0 };
  const mock: string[] = [];
  for (let i = 0; i < mockRows.length; i += 1) {
    let row = mockRows[i] ?? '';
    for (const { pattern, keep } of MOVED) {
      if (pattern.test(row)) {
        row = row.replace(pattern, keep);
        counts.moved += 1;
        break;
      }
    }
    if (PICTURE_SVG.test(row)) {
      row = `${row} tabindex=-1`;
      counts.e5 += 1;
    }
    const slugged = row.replace(SPACED_ID, '$1-more-folders-');
    if (slugged !== row) counts.ids += 1;
    mock.push(slugged);
  }
  // The delays of the orbs follow the seed: masked on both sides only when an id was changed on the mock side.
  const maskOrbs = counts.ids > 0;
  const mask = (rows: readonly string[], count: boolean): string[] =>
    rows.map((row) => {
      if (!maskOrbs || !ORB.test(row)) return row;
      if (count) counts.orbs += 1;
      return row.replace(ORB, '$1<seeded>');
    });
  return { mock: mask(mock, true), stand: mask(standRows, false), counts };
}
