// The one reader of .github/workflows/ci.yml for the local matrix (scripts/ci-local.sh): the `run` steps of the job
// `check` and the cells of its matrix. The local run has no list of its own: what it runs is what the file says.
//
//   node scripts/ci-steps.mjs list  <src> [--filter <regex>] [--test-args <text>]   the steps, one per line
//   node scripts/ci-steps.mjs cells <src>                                            the cells, one per line
//
// <src> is a directory with .github/workflows/ci.yml. `yaml` is resolved from the repository this script lives in,
// not from <src>. A workflow the local run cannot reproduce exactly is refused: exit 2, stdout empty, the first
// line of stderr `refused: <why>`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const REPRODUCED_ACTIONS = ['actions/checkout', 'actions/setup-node'];
const WORKFLOW_KEYS = ['name', 'on', 'concurrency', 'permissions', 'jobs'];
const JOB_KEYS = ['runs-on', 'strategy', 'steps', 'name', 'timeout-minutes', 'permissions'];

function refuse(why) {
  process.stderr.write(`refused: ${why}\n`);
  process.exit(2);
}

function unknownKey(object, allowed, where) {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) refuse(`${where} has the key ${key}, which the local run cannot reproduce`);
  }
}

const [mode, src, ...rest] = process.argv.slice(2);
if ((mode !== 'list' && mode !== 'cells') || !src) refuse('usage: ci-steps.mjs list|cells <src> [--filter <regex>] [--test-args <text>]');
let filter = '';
let testArgs = '';
for (let i = 0; i < rest.length; i += 2) {
  if (rest[i] === '--filter') filter = rest[i + 1] ?? '';
  else if (rest[i] === '--test-args') testArgs = rest[i + 1] ?? '';
  else refuse(`unknown argument ${rest[i]}`);
}

let workflow;
try {
  workflow = parse(readFileSync(join(src, '.github', 'workflows', 'ci.yml'), 'utf8'));
} catch (error) {
  refuse(`cannot read .github/workflows/ci.yml in ${src}: ${error instanceof Error ? error.message : String(error)}`);
}
unknownKey(workflow ?? {}, WORKFLOW_KEYS, 'the workflow');
const job = workflow?.jobs?.check;
if (!job) refuse('there is no job check in ci.yml');
unknownKey(job, JOB_KEYS, 'the job check');

const matrix = job.strategy?.matrix;
if (!Array.isArray(matrix?.node) || Object.keys(matrix).length !== 1) refuse('the matrix of the job check is not a list under node, alone');

const steps = [];
for (const step of job.steps ?? []) {
  if (typeof step.uses === 'string') {
    const action = step.uses.split('@')[0] ?? '';
    if (!REPRODUCED_ACTIONS.includes(action)) refuse(`the step uses ${step.uses}; only ${REPRODUCED_ACTIONS.join(' and ')} are reproduced`);
    unknownKey(step, ['uses', 'with', 'name'], `a step with ${action}`);
  } else if (typeof step.run === 'string') {
    unknownKey(step, ['run', 'name'], 'a step of the job check');
    const text = step.run.trim();
    if (text.includes('${{')) refuse('the run of a step has an expression (${{ }}), which the local run does not evaluate');
    if (text.includes('\n')) refuse('the run of a step spans several lines');
    steps.push(text);
  } else {
    refuse('a step of the job check is neither a run nor a uses');
  }
}

if (mode === 'cells') {
  process.stdout.write(`${matrix.node.map(String).join('\n')}\n`);
  process.exit(0);
}

let pattern;
try {
  pattern = new RegExp(filter);
} catch {
  refuse(`the filter is not a pattern: ${filter}`);
}
const chosen = steps.filter((text) => pattern.test(text));
if (chosen.length === 0) refuse(`the filter ${filter} keeps no step`);
process.stdout.write(`${chosen.map((text) => (testArgs !== '' && text === 'npm test' ? `${text} -- ${testArgs}` : text)).join('\n')}\n`);
