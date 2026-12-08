#!/usr/bin/env node
// The bin of the package, and the first file that runs. It has no static import on purpose: an ES module loads the whole graph of its
// imports before its first line, and the program uses syntax an old Node cannot parse, so a static import would end in a stack trace
// where one line of text belongs. The check comes first, the program is loaded only when it passes.
// No top-level await either (an old Node cannot parse that, too), and nothing but the two values below is read of the running program.
import('./preflight.js').then((preflight) => {
  const check = preflight.checkRuntime(process.versions.node, process.platform);
  if (check.ok) return import('./cli.js');
  process.stderr.write(`${check.text}\n`);
  process.exitCode = 1;
});
