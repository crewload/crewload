#!/usr/bin/env bash
# Run the Playwright suite in the same Linux image CI runs it in (`npm run test:e2e` is this script).
#
# A visual baseline is only valid in the environment it was shot in: CI (ubuntu, amd64, inside the
# Playwright image) reads *-linux.png, so every run, on a Mac or on a runner, goes through this image
# and the tag is the version of @playwright/test in package-lock.json. A macOS run would look for
# *-darwin.png, which git ignores, and fail: native Playwright on a Mac is not supported.
#
# Usage (from the repository root):
#   bash scripts/e2e-linux.sh e2e/map-stand.spec.ts [playwright arguments]
#   bash scripts/e2e-linux.sh                          # every spec
#
# The repository is mounted read-only and only its tracked and not-ignored files are copied inside,
# so the container installs its own Linux dependencies and never writes into the working tree. A failed
# run copies the Playwright results to test-results/linux/ (git ignores it).
# A baseline is never rewritten from here: --update-snapshots / -u is refused (exit 2); the baselines
# are shot by the named modes of the map card only.
# Exit codes: the code of the container; 1 when Docker is missing or does not answer; 2 for a refused flag.
set -euo pipefail

for arg in "$@"; do
  case "$arg" in
    -u | --update-snapshots | --update-snapshots=*)
      echo "e2e-linux: --update-snapshots is refused here: a baseline is shot only by the named modes of the map card" >&2
      exit 2
      ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PW_VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('$ROOT/package-lock.json', 'utf8')).packages['node_modules/@playwright/test'].version")"
IMAGE="mcr.microsoft.com/playwright:v${PW_VERSION}-noble"
RESULTS="$ROOT/test-results/linux"

# A missing or stopped Docker is a red run, never a skipped one.
if ! command -v docker >/dev/null 2>&1 || ! docker info >/dev/null 2>&1; then
  echo "Docker is not running — start Docker Desktop and push again" >&2
  exit 1
fi

GIT=/usr/bin/git
[ -x "$GIT" ] || GIT=git

# What a CI checkout would see plus uncommitted work: tracked and untracked-but-not-ignored files.
# Ignored files (.env*, node_modules, dist, the darwin baselines) never enter the container.
LIST="$(mktemp -d)"
trap 'rm -rf "$LIST"' EXIT
"$GIT" -C "$ROOT" ls-files -z -co --exclude-standard | while IFS= read -r -d '' f; do
  [ -e "$ROOT/$f" ] && printf '%s\0' "$f"
done > "$LIST/files"
mkdir -p "$RESULTS"

docker run --rm --platform linux/amd64 --ipc=host \
  -e CI=1 \
  -e npm_config_cache=/npm-cache \
  -v "$ROOT:/src:ro" \
  -v "$LIST:/list:ro" \
  -v "$RESULTS:/out/results" \
  -v crewload-npm-cache:/npm-cache \
  "$IMAGE" bash -euo pipefail -c '
    mkdir -p /work
    tar -C /src --null -T /list/files -cf - | tar -C /work -xf -
    cd /work
    npm ci --ignore-scripts >/dev/null
    npm run build >/dev/null
    status=0
    npx playwright test --reporter=list "$@" || status=$?
    if [ $status -ne 0 ] && [ -d test-results ]; then cp -r test-results/. /out/results/; fi
    exit $status
  ' _ "$@"
