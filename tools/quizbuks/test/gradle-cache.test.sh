#!/usr/bin/env bash
# Tests of the Gradle cache's workflow (.github/workflows/quizbuks-gradle-cache.yml), offline: it downloads what the
# pull requests' jobs run with, not only what they compile with, and can replace an entry that lacked something.
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
workflow=$root/.github/workflows/quizbuks-gradle-cache.yml
script=tools/quizbuks/ci/resolve-dependencies.init.gradle
failures=0

check() {
  if eval "$2"; then echo "ok: $1"; else echo "FAIL: $1"; failures=$((failures + 1)); fi
}

check "the init script exists" "test -s '$root/$script'"
check "the workflow runs it, from backend/" "grep -q -- '--init-script ../$script resolveRunDependencies' '$workflow'"
check "the task the workflow names is the one the script registers" "grep -q \"tasks.register('resolveRunDependencies')\" '$root/$script'"
check "it resolves the test run's and platformCheck's configurations" "grep -q \"endsWith('untimeClasspath')\" '$root/$script' && grep -q platformCheckRuntime '$root/$script'"
check "the downloads come after compiling and before the save" "awk '/testClasses :quizbuks:bootJar/{a=NR} /resolveRunDependencies/{b=NR} /save: .true./{c=NR} END{exit !(a && a<b && b<c)}' '$workflow'"
check "the job may remove its branch's entry" "grep -q 'actions: write' '$workflow' && grep -q 'actions/caches?key=' '$workflow'"
check "only its own branch's entry" "grep -q 'ref=\$GITHUB_REF' '$workflow'"

if [[ $failures -gt 0 ]]; then echo "$failures failure(s)"; exit 1; fi
echo "all passed"
