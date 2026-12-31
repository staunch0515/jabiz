#!/usr/bin/env bash
# deploy/quizbuks/infra/setup-backup.sh offline: a directory for /opt/infra and a curl that sends nothing.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
work=$(mktemp -d)
as_root=()
[[ $EUID -eq 0 ]] || as_root=(sudo)
trap '"${as_root[@]}" rm -rf "$work"' EXIT
mkdir -p "$work/infra/backup" "$work/bin"
cp "$root/deploy/quizbuks/backup/backup.env.example" "$work/infra/backup/backup.env"
printf '#!/bin/sh\ncat >/dev/null\nexit "${FAKE_CURL:-0}"\n' >"$work/bin/curl"
chmod +x "$work/bin/curl"
file=$work/infra/backup/backup.env
fail() { echo "FAIL: $*" >&2; exit 1; }
run() { "${as_root[@]}" env PATH="$work/bin:$PATH" INFRA_DIR="$work/infra" "${@:2}" bash "$root/deploy/quizbuks/infra/setup-backup.sh" "$1"; }
value() { "${as_root[@]}" sed -n "s/^$1=//p" "$file"; }

account=0123456789abcdef0123456789abcdef
key=fedcba9876543210fedcba9876543210
secret=$key$key
token=token_0123456789_0123456789_0123456789
pings=(BACKUP_PING_URL_PITR=https://ping.test/a BACKUP_PING_URL_MONTHLY=https://ping.test/b BACKUP_PING_URL_CHECK=https://ping.test/d)

run passphrases 2>/dev/null </dev/null | grep -q . && fail "passphrases printed before there are any"

# A wrong key is asked for again; the address may be pasted with https:// and the bucket; a ping URL not given is asked for.
out=$(printf '%s\n' "https://$account.r2.cloudflarestorage.com/quizbuks-backup" wrong "$key" "$secret" "$token" "" ops@example.com \
  https://ping.test/c | run settings MAIL_FROM=noreply@example.com "${pings[@]}" 2>&1) || fail "settings: $out"
for hidden in "$key" "$token"; do [[ "$out" != *"$hidden"* ]] || fail "a secret on the screen"; done
[[ $(value PGBACKREST_REPO1_S3_ENDPOINT) == "$account.r2.cloudflarestorage.com" ]] || fail "endpoint"
[[ $(value RESTIC_REPOSITORY) == "s3:https://$account.r2.cloudflarestorage.com/quizbuks-backup/restic-files" ]] || fail "restic"
[[ $(value PGBACKREST_REPO2_S3_KEY_SECRET) == "$secret" ]] || fail "secret"
[[ $(value BACKUP_PING_URL_FILES) == https://ping.test/c ]] || fail "ping URL"
[[ $(value BACKUP_MAIL_FROM) == noreply@example.com ]] || fail "sender"
[[ $("${as_root[@]}" stat -c %a "$file") == 600 ]] || fail "mode"

# Again with Enter only: everything is kept, above all the passphrases.
before=$("${as_root[@]}" cat "$file")
printf '\n\n\n\n\n\n' | run settings A=b >/dev/null 2>&1 || fail "second run"
[[ "$("${as_root[@]}" cat "$file")" == "$before" ]] || fail "a second run changed the file"
[[ $(run passphrases A=b | grep -c '_PASS=\|_PASSWORD=') == 3 ]] || fail "passphrases"

# A mail that cannot be sent is an error, the settings stay.
if printf '\n\n\n\n\n\n' | run settings FAKE_CURL=1 >/dev/null 2>&1; then fail "a failed test mail passed"; fi
[[ "$("${as_root[@]}" cat "$file")" == "$before" ]] || fail "a failed test mail changed the file"
# No backup before the passphrases are kept elsewhere.
if echo no | run start A=b >/dev/null 2>&1; then fail "started without the passphrases kept"; fi
# PostgreSQL must not be the container's process 1: pgBackRest's uploader would restart it with every error.
for compose in infra/compose.yaml backup/compose.postgres.example.yaml; do
  grep -qx '    init: true' "$root/deploy/quizbuks/$compose" || fail "$compose: postgres without init"
done
echo "setup-backup: OK"
