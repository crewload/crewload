// The table of the DOM of the mock (the shot, e2e/dom-table.ts) against the table of the stand (S1d). The two tables are equal except in two
// places, each named here, each counted, each with a card that removes it. Nothing else is normalised: any other row that differs stays a red test.
//   1. moved   N4-23: the three inline styles of the mock's window (`margin-top:8px` on the list of lines, `font-weight:400` on the button of a line,
//              `margin-top:6px` on the closing line) are rules of the CSS of the module; the stand draws the same pixels without the attribute.
//   2. ids     N4-20: the mock builds the id of a leaf from the name of a folder with spaces (`m-4 more folders-0`); the module refuses such an id
//              (`bad-id`), the fixture carries it with hyphens. The pseudo-random delay of the orb of a leaf is seeded by that id, so when an id was
//              changed the delays of the orbs differ (they only set the phase of an animation that the shot freezes): they are masked in BOTH tables.
// A function of this file runs in node (the spec and the test), never in the page.

export interface NormalizedTables {
  mock: string[];
  stand: string[];
  // How many rows of each class were touched; the spec writes them to its annotations so a drift of the count is seen, and a class with
  // a count of zero where the scene has the thing (windows, the folder with spaces) fails the unit test of the normaliser.
  counts: { moved: number; ids: number; orbs: number };
}

const MOVED: readonly { pattern: RegExp; keep: string }[] = [
  { pattern: /^(ul class=cl-acts) style=margin-top:8px$/, keep: '$1' },
  { pattern: /^(button class=cl-lk data-card=\S+) style=font-weight:400$/, keep: '$1' },
  { pattern: /^(p class=cl-sub) style=margin-top:6px$/, keep: '$1' },
];

const SPACED_ID = /(\bdata-lf?=m-\d+) more folders-/g;
const ORB = /^(g class=orb style=animation-duration:[\d.]+s;animation-delay:)-?[\d.]+s$/;

export function normalizeTables(mockRows: readonly string[], standRows: readonly string[]): NormalizedTables {
  const counts = { moved: 0, ids: 0, orbs: 0 };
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
