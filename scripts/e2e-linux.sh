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
#   bash scripts/e2e-linux.sh --shoot-mock <folder of the mock> [e2e-mock/shoot-mock.spec.ts]   # shoot the baselines of the mock
#   bash scripts/e2e-linux.sh --shoot-product [e2e/page-snapshot.spec.ts]                       # shoot the baselines of the page of the product
#
# The repository is mounted read-only and only its tracked and not-ignored files are copied inside,
# so the container installs its own Linux dependencies and never writes into the working tree. A failed
# run copies the Playwright results to test-results/linux/ (git ignores it).
# A baseline is never rewritten from here: --update-snapshots / -u is refused (exit 2); the baselines
# are shot by the named modes of the map card only. The mode --shoot-mock is one of them: the folder of the mock is
# mounted read-only, playwright.mock.config.ts runs with --update-snapshots=all (the script adds it, after the refusal
# above), the build is not needed, and only e2e/__baselines__/mock is copied back out of the container.
# The mode --shoot-product shoots the page the product itself serves: no mock is mounted, the repository is built inside, the
# config is playwright.product.config.ts (the one spec of the snapshots), and only e2e/__baselines__/product is copied back out.
# Exit codes: the code of the container; 1 when Docker is missing or does not answer; 2 for a refused flag.
set -euo pipefail

SHOOT_MOCK=""
SHOOT_PRODUCT=""
if [ "${1:-}" = "--shoot-product" ]; then
  SHOOT_PRODUCT=1
  shift
elif [ "${1:-}" = "--shoot-mock" ]; then
  SHOOT_MOCK="${2:-}"
  if [ -z "$SHOOT_MOCK" ]; then
    echo "e2e-linux: --shoot-mock needs the folder of the mock" >&2
    exit 2
  fi
  shift 2
fi

for arg in "$@"; do
  case "$arg" in
    -u | --update-snapshots | --update-snapshots=*)
      echo "e2e-linux: --update-snapshots is refused here: a baseline is shot only by the named modes of the map card" >&2
      exit 2
      ;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "$SHOOT_MOCK" ]; then
  if [ ! -f "$SHOOT_MOCK/n1-agent-map--default.html" ]; then
    echo "e2e-linux: $SHOOT_MOCK holds no n1-agent-map--default.html: it is not the folder of the mock" >&2
    exit 2
  fi
  SHOOT_MOCK="$(cd "$SHOOT_MOCK" && pwd)"
fi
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

if [ -n "$SHOOT_PRODUCT" ]; then
  BASELINES="$ROOT/e2e/__baselines__/product"
  mkdir -p "$BASELINES"
  [ "$#" -gt 0 ] || set -- e2e/page-snapshot.spec.ts
  docker run --rm --platform linux/amd64 --ipc=host \
    -e CI=1 \
    -e npm_config_cache=/npm-cache \
    -v "$ROOT:/src:ro" \
    -v "$LIST:/list:ro" \
    -v "$BASELINES:/out/baselines" \
    -v "$RESULTS:/out/results" \
    -v crewload-npm-cache:/npm-cache \
    "$IMAGE" bash -euo pipefail -c '
      mkdir -p /work
      tar -C /src --null -T /list/files -cf - | tar -C /work -xf -
      cd /work
      npm ci --ignore-scripts >/dev/null
      npm run build >/dev/null
      status=0
      npx playwright test -c playwright.product.config.ts --update-snapshots=all --reporter=list "$@" || status=$?
      if [ $status -eq 0 ]; then
        rm -rf /out/baselines/* /out/baselines/.[!.]* 2>/dev/null || true
        cp -r e2e/__baselines__/product/. /out/baselines/
      elif [ -d test-results ]; then
        cp -r test-results/. /out/results/
      fi
      exit $status
    ' _ "$@"
  exit $?
fi

if [ -n "$SHOOT_MOCK" ]; then
  BASELINES="$ROOT/e2e/__baselines__/mock"
  mkdir -p "$BASELINES"
  [ "$#" -gt 0 ] || set -- e2e-mock/shoot-mock.spec.ts
  docker run --rm --platform linux/amd64 --ipc=host \
    -e CI=1 \
    -e npm_config_cache=/npm-cache \
    -e CREWLOAD_MOCK_DIR=/mock \
    -v "$ROOT:/src:ro" \
    -v "$LIST:/list:ro" \
    -v "$SHOOT_MOCK:/mock:ro" \
    -v "$BASELINES:/out/baselines" \
    -v "$RESULTS:/out/results" \
    -v crewload-npm-cache:/npm-cache \
    "$IMAGE" bash -euo pipefail -c '
      mkdir -p /work
      tar -C /src --null -T /list/files -cf - | tar -C /work -xf -
      cd /work
      npm ci --ignore-scripts >/dev/null
      status=0
      npx playwright test -c playwright.mock.config.ts --update-snapshots=all --reporter=list "$@" || status=$?
      if [ $status -eq 0 ]; then
        rm -rf /out/baselines/* /out/baselines/.[!.]* 2>/dev/null || true
        cp -r e2e/__baselines__/mock/. /out/baselines/
      elif [ -d test-results ]; then
        cp -r test-results/. /out/results/
      fi
      exit $status
    ' _ "$@"
  exit $?
fi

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
