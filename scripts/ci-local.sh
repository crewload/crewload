#!/bin/bash
# The local matrix of CI: the steps of the job `check` of .github/workflows/ci.yml, run in the image of each cell of
# its matrix (node:22 with npm 10, node:24 with npm 11) on a fresh clone of HEAD, so a break that shows only on a
# runner (a clone with a .git, another npm) shows here first. The steps and the cells are READ from ci.yml
# (scripts/ci-steps.mjs); this script has no list of its own. It is not part of any hook: the full run of both cells
# is the gate of a release, a narrow one (a filter of the steps, --test-args) is for one task.
#
#   bash scripts/ci-local.sh --list  <src> [filter] [--test-args S]    print the steps, run nothing (no Docker, no git)
#   bash scripts/ci-local.sh --cells <src>                              print the cells of the matrix
#   bash scripts/ci-local.sh <src> <cell|all> [filter] [--test-args S]  run the steps in the image of the cell(s)
#
#   <src>        the repository to clone (its HEAD; ci.yml must be committed: a changed or untracked one is refused)
#   <cell>       a node of the matrix (22, 24) or `all`: every cell, in order, a red one does not stop the other
#   filter       a JavaScript regular expression over the text of a step; the steps it matches, in the order of the file
#   --test-args  text appended to the step `npm test` as ` -- S` (a filter of the specs); no other step gets it
#
# Docker is the only tool of the host besides git and node. Nothing of <src> is written (it is mounted read-only; the
# clone and node_modules live in the container); a volume keeps the npm cache between runs. The image is pulled before
# every cell, as setup-node takes the newest 22.x and 24.x on every CI run, and it is always linux/amd64, the platform
# of the runner.
# Exit codes: 0 every cell green; the code of the first red cell; 1 Docker does not answer; 2 a refusal (the first
# line of stderr says `refused: <why>`), always before any call of Docker. The last line of a run on stdout is `exit N`.
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"

refuse() {
  echo "refused: $*" >&2
  exit 2
}

mode=run
case "${1:-}" in
  --list)
    mode=list
    shift
    ;;
  --cells)
    mode=cells
    shift
    ;;
esac
positional=()
test_args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --test-args)
      [ $# -ge 2 ] || refuse "--test-args needs a value"
      test_args=(--test-args "$2")
      shift 2
      ;;
    *)
      positional+=("$1")
      shift
      ;;
  esac
done

src="${positional[0]:-}"
[ -n "$src" ] || refuse "usage: ci-local.sh --list <src> [filter] | --cells <src> | <src> <cell|all> [filter], and --test-args S"
if [ "$mode" = run ]; then
  cell="${positional[1]:-}"
  filter="${positional[2]:-}"
else
  filter="${positional[1]:-}"
fi
filter_args=()
[ -z "$filter" ] || filter_args=(--filter "$filter")

if [ "$mode" = list ]; then
  exec node "$here/ci-steps.mjs" list "$src" "${filter_args[@]}" "${test_args[@]}"
fi
if [ "$mode" = cells ]; then
  exec node "$here/ci-steps.mjs" cells "$src"
fi

[ -n "$cell" ] || refuse "usage: ci-local.sh <src> <cell|all> [filter] [--test-args S]"
[ -e "$src/.git" ] || refuse "$src is not a git repository"
sha="$(git -C "$src" rev-parse --verify -q 'HEAD^{commit}')" || refuse "$src has no commit"
if [ -n "$(git -C "$src" status --porcelain --untracked-files=all -- .github/workflows/ci.yml)" ]; then
  refuse ".github/workflows/ci.yml differs from HEAD or is not committed: the cell clones HEAD, commit it first"
fi
steps_text="$(node "$here/ci-steps.mjs" list "$src" "${filter_args[@]}" "${test_args[@]}")" || exit $?
cells_text="$(node "$here/ci-steps.mjs" cells "$src")" || exit $?
steps=()
while IFS= read -r line; do steps+=("$line"); done <<< "$steps_text"
cells=()
while IFS= read -r line; do cells+=("$line"); done <<< "$cells_text"

chosen=()
if [ "$cell" = all ]; then
  chosen=("${cells[@]}")
else
  for known in "${cells[@]}"; do
    [ "$known" != "$cell" ] || chosen=("$cell")
  done
  [ "${#chosen[@]}" -gt 0 ] || refuse "the matrix has no cell $cell (it has: ${cells[*]})"
fi

docker info >/dev/null 2>&1 || {
  echo "ci-local: Docker does not answer" >&2
  exit 1
}
src_abs="$(cd "$src" && pwd -P)"

code=0
for cell in "${chosen[@]}"; do
  if ! docker pull --platform linux/amd64 -q "node:$cell" >/dev/null; then
    echo "red: node:$cell cannot be pulled"
    cell_code=1
  elif docker run --rm --platform linux/amd64 \
    -e CI=true -e npm_config_cache=/npm-cache -e "CI_LOCAL_SHA=$sha" -e "CI_LOCAL_CELL=$cell" \
    -v "$src_abs:/src:ro" -v "$here/ci-local-cell.sh:/ci/cell.sh:ro" -v crewload-npm-cache:/npm-cache \
    "node:$cell" bash /ci/cell.sh "${steps[@]}" </dev/null; then
    cell_code=0
  else
    cell_code=$?
  fi
  [ "$code" -ne 0 ] || code=$cell_code
done
echo "exit $code"
exit "$code"
