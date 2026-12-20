#!/usr/bin/env bash
# Tests of tools/quizbuks/ci/scope.sh: which pull requests may skip the full check of quizbuks.yml.
set -euo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/ci/scope.sh"
failures=0

# expect <true|false> <name> <changed path>...: runs the script on those paths.
expect() {
  local want="$1" name="$2" out
  shift 2
  out="$(printf '%s\n' "$@" | "$script")"
  if [[ "$out" != "$want" ]]; then
    echo "FAIL $name: printed '$out' (want '$want')"
    failures=$((failures + 1))
  else
    echo "ok   $name"
  fi
}

expect false 'one document' docs/quizbuks/first-launch-progress.md
expect false 'documents, nested and not' docs/ROADMAP.md docs/quizbuks/plans/impl/F-F11.md docs/quizbuks/store/play-listing.en.md
expect true 'a document and code' docs/quizbuks/a.md quizbuks-web/sponsor/src/App.tsx
expect true 'a document and the workflow' docs/quizbuks/a.md .github/workflows/quizbuks.yml
expect true 'the workflow alone' .github/workflows/quizbuks.yml
expect true 'the script itself' tools/quizbuks/ci/scope.sh
expect true 'the root CLAUDE.md is not under docs/' CLAUDE.md
expect true 'a help page inside the backend is code' backend/quizbuks/src/main/resources/quizbuks/help/manual-sponsor.en.md
expect true 'docs/ later in the path is not docs/' backend/quizbuks/docs/a.md
expect true 'a folder that only starts like docs' docsx/a.md
expect true 'nothing changed' ''
expect true 'a blank line only' ' '

# expect_tests <true|false> <name> <changed path>...: the same for the argument docs-tests.
expect_tests() {
  local want="$1" name="$2" out
  shift 2
  out="$(printf '%s\n' "$@" | "$script" docs-tests)"
  if [[ "$out" != "$want" ]]; then
    echo "FAIL docs-tests $name: printed '$out' (want '$want')"
    failures=$((failures + 1))
  else
    echo "ok   docs-tests $name"
  fi
}

expect_tests true 'a help page' docs/quizbuks/help/fee-account.md
expect_tests true 'a help page among other documents' docs/ROADMAP.md docs/quizbuks/help/ai-credit.md
expect_tests true 'a prompt document' docs/quizbuks/profile-package-prompts.md
expect_tests true 'the other prompt document' docs/quizbuks/quiz-file-prompts.md
expect_tests false 'other documents' docs/quizbuks/first-launch-spec.md docs/quizbuks/plans/impl/F-C7.md
expect_tests true 'the daily checks table (F-M14b)' docs/quizbuks/operations.md
expect_tests true 'the first launch sample (F-LAUNCH)' docs/quizbuks/first-launch-sample/sponsors/official/package.json
expect_tests false 'code' backend/quizbuks/src/main/resources/quizbuks/help/manual-app.en.md
expect_tests false 'nothing changed' ''

# Every document a backend test reads (Path.of("../../docs/…")) is one the job docs checks when it changes.
root="$(cd "$(dirname "$0")/../../.." && pwd)"
read_count=0
while IFS= read -r document; do
  read_count=$((read_count + 1))
  expect_tests true "read by a test: $document" "$document"
done < <(grep -rhoE 'Path\.of\("\.\./\.\./docs/[^"]+"' "$root"/backend/*/src/test --include='*.java' | sed -E 's/^Path\.of\("\.\.\/\.\.\///; s/"$//' | sort -u)
if [[ "$read_count" == 0 ]]; then
  echo "FAIL no backend test reads a document: this check is out of date"
  failures=$((failures + 1))
fi

# expect_specs <want> <name> <changed path>...: the same for the argument e2e-specs, run from the repository root as the
# workflow does; <want> is "all" or the specs, comma-separated and sorted.
expect_specs() {
  local want="$1" name="$2" out
  shift 2
  out="$(cd "$root" && printf '%s\n' "$@" | "$script" e2e-specs | paste -sd, -)"
  if [[ "$out" != "$want" ]]; then
    echo "FAIL e2e-specs $name: printed '$out' (want '$want')"
    failures=$((failures + 1))
  else
    echo "ok   e2e-specs $name"
  fi
}

expect_specs all 'the Taker app' quizbuks-web/app/src/App.tsx
expect_specs all 'the Sponsor app' quizbuks-web/sponsor/src/App.tsx
expect_specs all 'the backend' backend/quizbuks/src/main/java/A.java
expect_specs all 'a helper the specs share' quizbuks-web/e2e/tests/support.ts
expect_specs all 'the Playwright config' quizbuks-web/e2e/playwright.config.ts
expect_specs all 'the workflow' .github/workflows/quizbuks.yml
expect_specs all 'the biz site and the Taker app' quizbuks-web/biz/site.css quizbuks-web/app/src/App.tsx
expect_specs all 'documents only' docs/quizbuks/a.md
expect_specs all 'nothing changed' ''
expect_specs tests/x-spec.spec.ts 'one spec' quizbuks-web/e2e/tests/x-spec.spec.ts
expect_specs tests/home-frame.spec.ts 'a spec and its snapshots' \
  quizbuks-web/e2e/tests/home-frame.spec.ts quizbuks-web/e2e/tests/home-frame.spec.ts-snapshots/home-1280.png
expect_specs all 'a deleted spec alone' quizbuks-web/e2e/tests/no-such.spec.ts
biz_specs="$(cd "$root" && grep -lF /biz quizbuks-web/e2e/tests/*.spec.ts | sed 's#^quizbuks-web/e2e/##' | sort | paste -sd, -)"
if [[ "$biz_specs" != *tests/biz.spec.ts* ]]; then
  echo "FAIL no spec opens /biz: this check is out of date"
  failures=$((failures + 1))
fi
expect_specs "$biz_specs" 'the biz site and a document' quizbuks-web/biz/src/pages.mjs docs/quizbuks/a.md
maintenance_specs="$(cd "$root" && grep -lF maintenance quizbuks-web/e2e/tests/*.spec.ts | sed 's#^quizbuks-web/e2e/##' | sort | paste -sd, -)"
expect_specs "$maintenance_specs" 'the maintenance page' quizbuks-web/maintenance/index.html

# changed-specs: the spec files a pull request touches, whatever else it changes.
expect_changed() {
  local want="$1" name="$2" out
  shift 2
  out="$(cd "$root" && printf '%s\n' "$@" | "$script" changed-specs | paste -sd, -)"
  if [[ "$out" != "$want" ]]; then
    echo "FAIL changed-specs $name: printed '$out' (want '$want')"
    failures=$((failures + 1))
  else
    echo "ok   changed-specs $name"
  fi
}
expect_changed '' 'no spec' quizbuks-web/app/src/App.tsx
expect_changed tests/x-spec.spec.ts 'the app and a spec' quizbuks-web/app/src/App.tsx quizbuks-web/e2e/tests/x-spec.spec.ts
expect_changed tests/home-frame.spec.ts,tests/x-spec.spec.ts 'two specs, one by its snapshots' \
  quizbuks-web/e2e/tests/x-spec.spec.ts quizbuks-web/e2e/tests/home-frame.spec.ts-snapshots/a.png
expect_changed '' 'a deleted spec' quizbuks-web/e2e/tests/no-such.spec.ts
expect_changed '' 'a helper' quizbuks-web/e2e/tests/support.ts

if [[ "$failures" -gt 0 ]]; then
  echo "$failures failure(s)"
  exit 1
fi
