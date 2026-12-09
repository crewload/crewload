#!/bin/bash
# The runner of ONE cell of the local matrix: it runs inside the container that scripts/ci-local.sh starts
# (the image of the cell, node:22 or node:24), and its tests also run it on the host with stubs of node and npm.
#
#   bash ci-local-cell.sh <step> [<step> ...]        every step is one argument, a shell command line
#
# What it does, as `actions/checkout` and a `run:` step do on CI: clones HEAD of the source (depth 1, the clone has a
# .git, nothing of the working tree of the source comes along), checks that the clone is the commit the caller named,
# prints a header (the clone, the node and the npm of the cell), runs the steps in order in the clone, each as
# `bash -e -c "<step>"` (what GitHub runs for a `run:` without a `shell:`), and stops at the first red step with its code.
#
# Environment: CI_LOCAL_SHA and CI_LOCAL_CELL are required; CI_LOCAL_SRC (default /src, the source repository) and
# CI_LOCAL_WORK (default /work, the clone, must not exist) are parameters. Everything the runner says is on stdout;
# the last line is `exit N`. Exit codes: 0 all steps green; the code of the first red step; 2 a clone that is not the
# named commit or no clone.
src="${CI_LOCAL_SRC:-/src}"
work="${CI_LOCAL_WORK:-/work}"
if [ -z "${CI_LOCAL_SHA:-}" ] || [ -z "${CI_LOCAL_CELL:-}" ]; then
  echo "ci-local-cell: CI_LOCAL_SHA and CI_LOCAL_CELL are required"
  echo "exit 2"
  exit 2
fi

if ! git -c safe.directory='*' clone -q --depth 1 "file://$src" "$work" </dev/null; then
  echo "ci-local-cell: cannot clone $src"
  echo "exit 2"
  exit 2
fi
head="$(git -C "$work" rev-parse HEAD)"
if [ "$head" != "$CI_LOCAL_SHA" ]; then
  echo "ci-local-cell: the clone is $head, the caller named $CI_LOCAL_SHA"
  echo "exit 2"
  exit 2
fi

echo "clone $head cell $CI_LOCAL_CELL arch $(uname -m) shallow $(git -C "$work" rev-parse --is-shallow-repository)"
echo "node $(node -v)"
echo "npm $(npm -v)"

cd "$work" || exit 2
total=$#
index=0
for step in "$@"; do
  index=$((index + 1))
  printf '%s\n' "--- step $index/$total: $step"
  if bash -e -c "$step" </dev/null; then
    continue
  else
    code=$?
  fi
  echo "red: step $index/$total (code $code)"
  echo "exit $code"
  exit "$code"
done
echo "exit 0"
