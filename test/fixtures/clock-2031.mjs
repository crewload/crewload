// Preload (`node --import`): the clock of the process stands at 2031-02-03 12:00 UTC. In a zone east of UTC+12 that
// instant is already the 4th, so a script that reads the local day instead of the UTC day gives itself away.
const FIXED = Date.parse('2031-02-03T12:00:00Z');
const RealDate = Date;
class FixedDate extends RealDate {
  constructor(...args) {
    if (args.length === 0) super(FIXED);
    else super(...args);
  }
  static now() {
    return FIXED;
  }
}
globalThis.Date = FixedDate;
