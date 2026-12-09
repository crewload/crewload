// Stand-in for `notify-send` (and `osascript`) in the e2e specs of the notification (card N3, slice b): a real process the
// product starts through PATH. It records its argv as one JSON line and then behaves as NOTIFY_MODE says:
// ok (default) exits 0, fail exits 1, hang stays until it is killed.
import fs from 'node:fs';

fs.appendFileSync(process.env.NOTIFY_LOG, `${JSON.stringify(process.argv.slice(2))}\n`);
// Its whole environment too, one JSON line per call in a file of its own (the log above is a list of argument lists, read as such): the launch token
// is looked for there (N3b-1).
fs.appendFileSync(`${process.env.NOTIFY_LOG}.env`, `${JSON.stringify(process.env)}\n`);
const mode = process.env.NOTIFY_MODE ?? 'ok';
if (mode === 'hang') setTimeout(() => {}, 120_000);
else process.exit(mode === 'fail' ? 1 : 0);
