#!/usr/bin/env bash
# Whether a pull request needs the full check of .github/workflows/quizbuks.yml (the jobs web, package, deploy, the
# end-to-end shards and local-demo). Reads the changed paths, one per line, on stdin and prints "true" or "false".
#
# "false" only when EVERY changed path is under docs/ (then the quick job `docs` is all that is needed: it runs the
# checks that read documents). One path outside docs/ (the workflow itself, a script, the root CLAUDE.md, a help page
# inside backend/) or an empty list means "true": when in doubt, everything runs. The patterns are not configurable on
# purpose (the platform's tools/ci-backend-scope.sh with .jabiz-ci-no-backend also lists source folders, which would
# skip the end-to-end tests for a change to the pages they drive).
#
# With the argument `docs-tests` it answers another question: whether a changed path is a document that a backend test
# reads (the help pages and the prompt documents the tests of backend/quizbuks check against the product, and the daily
# checks' table in operations.md, F-M14b; the first launch's sample, which FirstLaunchScenarioTest runs as it is,
# F-LAUNCH). The platform's
# ci.yml skips the backend's check for a pull request that changes only documents, so the job `docs` runs those few
# tests itself when this prints "true". The list is the one place that knows the documents; tools/quizbuks/test/
# ci-scope.test.sh fails when a backend test reads a document that is not listed (and so would be skipped unseen).
set -euo pipefail

if [[ "${1:-}" == docs-tests ]]; then
  while IFS= read -r path || [[ -n "$path" ]]; do
    case "$path" in
      docs/quizbuks/help/* | docs/quizbuks/profile-package-prompts.md | docs/quizbuks/quiz-file-prompts.md \
        | docs/quizbuks/operations.md | docs/quizbuks/first-launch-sample/*) echo true; exit 0 ;;
    esac
  done
  echo false
  exit 0
fi

# With the argument `e2e-specs` it answers which end-to-end specs a pull request needs (run from the repository root):
# "all", or the spec files (paths under quizbuks-web/e2e/) one per line. Only these changes narrow the run:
#   - a spec file (or its snapshots): that spec;
#   - quizbuks-web/biz/**: every spec that opens /biz;
#   - quizbuks-web/maintenance/**: every spec that mentions the maintenance page;
#   - docs/**: nothing.
# Anything else (the apps, the backend, a helper the specs share, the workflow, this script) means "all": nearly every
# spec walks both the Taker and the Sponsor app, so there is no safe smaller set for them. The full suite also runs on
# every push to the line branch (quizbuks.yml), which catches what a narrowed pull request did not run.
# With the argument `changed-specs` it prints only the spec files the pull request adds or changes (paths under
# quizbuks-web/e2e/, one per line; nothing when none): a pull request that would need the whole suite runs no full
# suite (2026-12-20) but still runs these, so a spec that fails as written never reaches the line branch.
if [[ "${1:-}" == changed-specs ]]; then
  while IFS= read -r path || [[ -n "$path" ]]; do
    case "$path" in
      quizbuks-web/e2e/tests/*.spec.ts) if [[ -f "$path" ]]; then echo "${path#quizbuks-web/e2e/}"; fi ;;
      quizbuks-web/e2e/tests/*.spec.ts-snapshots/*)
        spec="${path%%-snapshots/*}"
        if [[ -f "$spec" ]]; then echo "${spec#quizbuks-web/e2e/}"; fi ;;
    esac
  done | sort -u
  exit 0
fi

if [[ "${1:-}" == e2e-specs ]]; then
  specs=()
  add_matching() { # add_matching <fixed string>: the specs whose text contains it
    local f
    while IFS= read -r f; do specs+=("${f#quizbuks-web/e2e/}"); done < <(grep -lF -- "$1" quizbuks-web/e2e/tests/*.spec.ts || true)
  }
  while IFS= read -r path || [[ -n "$path" ]]; do
    [[ -z "${path// /}" ]] && continue
    case "$path" in
      docs/*) ;;
      quizbuks-web/e2e/tests/*.spec.ts)
        [[ -f "$path" ]] && specs+=("${path#quizbuks-web/e2e/}") ;;
      quizbuks-web/e2e/tests/*.spec.ts-snapshots/*)
        spec="${path%%-snapshots/*}"
        [[ -f "$spec" ]] && specs+=("${spec#quizbuks-web/e2e/}") ;;
      quizbuks-web/biz/*) add_matching /biz ;;
      quizbuks-web/maintenance/*) add_matching maintenance ;;
      *) echo all; exit 0 ;;
    esac
  done
  if [[ ${#specs[@]} -eq 0 ]]; then echo all; exit 0; fi
  printf '%s\n' "${specs[@]}" | sort -u
  exit 0
fi

seen=0
while IFS= read -r path || [[ -n "$path" ]]; do
  [[ -z "$path" ]] && continue
  seen=1
  # Anchored at the start; a path that only contains "docs/" later on (backend/x/docs/a.md) is code.
  case "$path" in
    docs/*) ;;
    *) echo true; exit 0 ;;
  esac
done

if [[ "$seen" == 0 ]]; then echo true; else echo false; fi
