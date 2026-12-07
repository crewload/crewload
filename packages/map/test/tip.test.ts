// The format of `data-tip` (Q-5 of N3): parts joined by `|`, each part percent-encoded for `%` and `|` only. A part that holds the separator
// comes back whole, and a part with neither sign is written as it was, so the tips of the accepted mock keep their bytes.
import { describe, expect, it } from 'vitest';
import { joinTip, splitTip } from '../src/tip.js';

// The same set runs through the copy of the reader in the script of the picture (E9 in interact.test.ts).
const ROUND_TRIP: readonly (readonly string[])[] = [['a|Working|zzz'], ['x%7Cy', '%257C', '%', '|', ''], ['a', '', 'b']];

describe('the parts of a tip come back as they went in (Q-5)', () => {
  it.each(ROUND_TRIP.map((parts) => [JSON.stringify(parts), parts] as const))('%s', (_name, parts) => {
    expect(splitTip(joinTip(parts))).toEqual(parts);
  });

  it('writes a part with no % and no | as it is, so the markup of the mock keeps its bytes', () => {
    expect(joinTip(['Claude Code', 'Working', 'web-app'])).toBe('Claude Code|Working|web-app');
  });

  it('writes no part and one empty part both as the empty string, as before', () => {
    expect(joinTip([])).toBe('');
    expect(joinTip([''])).toBe('');
  });
});
