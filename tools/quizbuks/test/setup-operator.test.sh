#!/usr/bin/env bash
# deploy/quizbuks/infra/setup-operator.sh offline, with a directory for /opt/infra.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
work=$(mktemp -d)
as_root=()
[[ $EUID -eq 0 ]] || as_root=(sudo)
trap '"${as_root[@]}" rm -rf "$work"' EXIT
file=$work/first-launch/operator
fail() { echo "FAIL: $*" >&2; exit 1; }
run() { "${as_root[@]}" env INFRA_DIR="$work" bash "$root/deploy/quizbuks/infra/setup-operator.sh"; }
value() { "${as_root[@]}" sed -n "s/^$1=//p" "$file"; }

# Empty, bracketed and wrongly written answers are asked for again; Enter takes the suggestions; spaces inside stay.
printf '%s\n' "" "【名】" " 見本 太郎　" "見本" "Taro Mihon" "" "" "" "" "東京都見本区1-2-3" "1-2-3 Mihon-ku, Tokyo" "" y \
  | run >/dev/null 2>&1 || fail "first run"
[[ $(value NAME_JA) == "見本 太郎" && $(value NAME_ZH) == "見本 太郎" ]] || fail "name"
[[ $(value NAME_EN) == "Taro Mihon" && $(value REPRESENTATIVE_EN) == "Taro Mihon" ]] || fail "English"
[[ $(value ADDRESS_ZH) == "東京都見本区1-2-3" && $(value ADDRESS_EN) == "1-2-3 Mihon-ku, Tokyo" ]] || fail "address"
[[ $("${as_root[@]}" stat -c %a "$file") == 600 ]] || fail "mode"

# Enter keeps everything; an unconfirmed run saves nothing.
before=$("${as_root[@]}" cat "$file")
printf '\n\n\n\n\n\n\n\n\ny\n' | run >/dev/null 2>&1 || fail "second run"
[[ "$("${as_root[@]}" cat "$file")" == "$before" ]] || fail "a second run changed the file"
if printf 'x\n\n\n\n\n\n\n\n\n\n' | run >/dev/null 2>&1; then fail "saved without a confirmation"; fi
[[ "$("${as_root[@]}" cat "$file")" == "$before" ]] || fail "an unconfirmed run changed the file"
echo "setup-operator: OK"
