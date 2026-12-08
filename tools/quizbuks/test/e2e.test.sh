#!/usr/bin/env bash
# Tests of tools/quizbuks/e2e.sh, offline: the environment it gives the application is app.env's (the file CI reads
# too), with this machine's ports and the secrets hidden; the workflow reads the same file; the script parses.
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
script=$root/tools/quizbuks/e2e.sh
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0

check() {
  if eval "$2"; then echo "ok: $1"; else echo "FAIL: $1"; failures=$((failures + 1)); fi
}

bash -n "$script" && echo "ok: the script parses"

# The environment, as the run sets it, with ports of this test's own.
out=$(QB_E2E_STATE="$work/state" QB_E2E_PORT=18080 QB_E2E_SMTP_PORT=11025 QB_E2E_DB_PORT=15440 "$script" env)

# Every key of app.env is set (the values CI uses), except those the machine's ports replace.
while IFS='=' read -r key _; do
  [[ -z $key || $key == \#* ]] && continue
  check "app.env's $key is given to the application" "grep -q '^$key=' <<< \"\$out\""
done < "$root/quizbuks-web/e2e/app.env"
check "the fixed values are app.env's" "grep -qx 'QB_ADMIN_ROLES=ADMIN,QB_ADMIN_SUPER,QB_ADMIN_CONTENT,QB_ADMIN_FINANCE,FIRST_LAUNCH_PENDING,QB_E2E_PUBLISHER,QB_E2E_FINANCE,QB_E2E_CONTENT' <<< \"\$out\""
check "the analytics job runs every minute, with the e2e switch" "grep -qx 'QB_ANALYTICS_RUN_CRON=15 \* \* \* \* \*' <<< \"\$out\" && grep -qx 'QB_E2E_ENABLED=true' <<< \"\$out\""

# This machine's ports replace CI's where they differ.
check "the application's port" "grep -qx 'SERVER_PORT=18080' <<< \"\$out\""
check "the links follow the port" "grep -qx 'QB_SPONSOR_LINK=http://localhost:18080/sponsor/' <<< \"\$out\" && grep -qx 'JABIZ_MAIL_BASE_URL=http://localhost:18080' <<< \"\$out\""
check "the mail port" "grep -qx 'SPRING_MAIL_PORT=11025' <<< \"\$out\""
check "the database" "grep -qx 'SPRING_R2DBC_URL=r2dbc:postgresql://localhost:15440/quizbuks_e2e' <<< \"\$out\""
check "the tests' addresses" "grep -qx 'E2E_BASE_URL=http://localhost:18080' <<< \"\$out\" && grep -qx 'E2E_MERCHANT_SMTP_PORT=1026' <<< \"\$out\""

# The keys are made once, kept for the next run, and never printed.
check "the keys are kept in the state directory" "test -s '$work/state/env' && grep -q '^JABIZ_INTEGRITY_KEY=' '$work/state/env'"
check "the keys are hidden" "grep -qx 'JABIZ_INTEGRITY_KEY=\*\*\*' <<< \"\$out\" && grep -qx 'STRIPE_WEBHOOK_SECRET=\*\*\*' <<< \"\$out\" && ! grep -q 'whsec_[0-9a-f]' <<< \"\$out\""
again=$(QB_E2E_STATE="$work/state" "$script" env)
check "a second run reads the same keys" "diff <(grep -c '' '$work/state/env') <(echo 7) >/dev/null && [[ \"\$again\" == *'JABIZ_INTEGRITY_KEY=***'* ]]"

# CI reads the same file: the workflow sources app.env instead of listing the values itself.
workflow=$root/.github/workflows/quizbuks.yml
check "the workflow reads app.env" "grep -q 'quizbuks-web/e2e/app.env' '$workflow'"
check "the workflow does not repeat app.env's values" "! grep -q 'QB_ADMIN_ROLES=ADMIN' '$workflow' && ! grep -q 'QB_ANALYTICS_RUN_CRON' '$workflow'"

# Unknown options are refused; playwright's arguments go after --.
check "an unknown option is refused" "! QB_E2E_STATE='$work/state' '$script' run --nope >/dev/null 2>&1"

# One run at a time on this machine: a run waits for the lock, and says who holds it when the wait is over. The
# holder here is this test (alive) with another state directory; nothing is started before the lock is taken.
lock=$work/lock
hold() { rm -rf "$lock"; mkdir -p "$lock"; echo "$1" > "$lock/pid"; echo "$2" > "$lock/state"; }
hold $$ "$work/other"
refused=$(QB_E2E_STATE="$work/state" QB_E2E_LOCK="$lock" QB_E2E_LOCK_WAIT=0 "$script" run 2>&1) && ran=true || ran=false
check "a second run does not start while another holds the machine" "! \$ran && [[ \$refused == *'another e2e run holds this machine'*'$work/other'* ]]"
check "the refused run leaves the holder's lock" "[[ \$(cat '$lock/pid') == $$ ]]"
refused=$(QB_E2E_STATE="$work/state" QB_E2E_LOCK="$lock" QB_E2E_LOCK_WAIT=0 "$script" first-launch 2>&1) && ran=true || ran=false
check "nor does a first launch" "! \$ran && [[ \$refused == *'another e2e run holds this machine'* ]]"

# `stop` gives back the lock its own state directory left (a kept application), and never another's.
QB_E2E_STATE="$work/state" QB_E2E_LOCK="$lock" "$script" stop >/dev/null
check "stop leaves another checkout's lock" "test -d '$lock'"
sleep 0 & gone=$!; wait $gone
hold $gone "$work/state"; touch "$lock/kept"
QB_E2E_STATE="$work/state" QB_E2E_LOCK="$lock" "$script" stop >/dev/null
check "stop gives back the lock of the run it kept" "! test -e '$lock'"

# A lock nothing holds (its run is gone and kept nothing alive) is taken over: the run gets past the lock and fails
# on the next thing instead (here: a PATH with what the script needs up to there and no java, so nothing starts).
mkdir "$work/bin"
for tool in bash cat mkdir mv rm dirname sleep; do ln -s "$(command -v $tool)" "$work/bin/$tool"; done
hold $gone "$work/other"
stale=$(QB_E2E_STATE="$work/state" QB_E2E_LOCK="$lock" QB_E2E_LOCK_WAIT=0 PATH="$work/bin" "$script" run 2>&1) || true
check "a stale lock is taken over" "[[ \$stale == *'java is needed'* ]]"
check "and given back when the run ends" "! test -e '$lock'"

# The Mailpit containers are the run's own (named after QB_E2E_INSTANCE, default the port), and `stop` removes only
# those its state directory started: never another checkout's (a docker that only records what it is asked).
check "no fixed container name is left" "! grep -qE 'quizbuks-e2e-(mailpit|merchant-mail)[\"[:space:]]' '$script'"
mkdir -p "$work/fake" "$work/stopping"
printf '#!/usr/bin/env bash\necho "$*" >> %q\n' "$work/docker.log" > "$work/fake/docker"; chmod +x "$work/fake/docker"
echo quizbuks-e2e-mailpit-18080 > "$work/stopping/started-mailpit"
: > "$work/stopping/started-merchant-mail"
QB_E2E_STATE="$work/stopping" QB_E2E_LOCK="$work/lock-stop" PATH="$work/fake:$PATH" "$script" stop >/dev/null
check "stop removes the container its run started" "grep -qx 'rm -f quizbuks-e2e-mailpit-18080' '$work/docker.log'"
check "an empty record from before is the old fixed name" "grep -qx 'rm -f quizbuks-e2e-merchant-mail' '$work/docker.log'"
check "and nothing else" "[[ \$(grep -c '' '$work/docker.log') == 2 ]] && ! test -e '$work/stopping/started-mailpit'"

if [[ $failures -gt 0 ]]; then echo "$failures failure(s)"; exit 1; fi
echo "all passed"
