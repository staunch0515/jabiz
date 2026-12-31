#!/usr/bin/env bash
# deploy/quizbuks/infra/setup-app.sh offline: a docker that answers as an empty server's PostgreSQL would, a curl that
# downloads an empty address database.
set -euo pipefail
root=$(cd "$(dirname "$0")/../../.." && pwd)
work=$(mktemp -d)
as_root=()
[[ $EUID -eq 0 ]] || as_root=(sudo)
trap '"${as_root[@]}" rm -rf "$work"' EXIT
id deploy >/dev/null 2>&1 || "${as_root[@]}" useradd -M deploy
mkdir -p "$work"/{app,bin,volume,infra/backup,infra/scripts}
cat >"$work/bin/docker" <<EOF
#!/bin/sh
case "\$*" in
  *"count(*) FROM sec_user_version"*) echo "\${FAKE_USERS:-0}" ;;
  *"to_regclass"*) echo t ;;
  *"FROM pg_database"*) [ -n "\${FAKE_USERS:-}" ] && echo 1 ;;
  *Mountpoint*) echo "$work/volume" ;;
  *quizbuks_staging*) cat >/dev/null; [ -n "\${FAKE_NO_DB:-}" ] && exit 1
    for a in super-1 super-2 finance content operator-lead reviewer-1 reviewer-2; do echo "\$a \$a@admin.test"; done ;;
  *"exec -i postgres psql"*) case "\$*" in *" -c "*) ;; *) cat >/dev/null ;; esac ;;
esac
exit 0
EOF
printf '#!/bin/sh\nwhile [ "$1" != -o ]; do shift; done\n: | gzip >"$2"\n' >"$work/bin/curl"
printf '#!/bin/sh\necho JABIZ_ERASURE_DATASOURCE_URL=r2dbc:postgresql://postgres:5432/quizbuks\necho JABIZ_ERASURE_DATASOURCE_USERNAME=quizbuks_maint\necho JABIZ_ERASURE_DATASOURCE_PASSWORD=x\n' \
  >"$work/infra/scripts/create-maintenance-login.sh"
chmod +x "$work"/bin/* "$work"/infra/scripts/*
printf 'BACKUP_MAIL_PASSWORD=mail-token\nBACKUP_MAIL_FROM=noreply@admin.test\nBACKUP_MAIL_TO=me@admin.test\n' >"$work/infra/backup/backup.env"
cat >"$work/staging.env" <<'EOF'
ANTHROPIC_API_KEY='sk-ant-shared'
SPRING_PROFILES_ACTIVE=staging,google,push
JABIZ_OIDC_GOOGLE_CLIENT_ID=google-id
JABIZ_OIDC_GOOGLE_CLIENT_SECRET=google-secret
JABIZ_MFA_KEY=never-handed-on
EOF
script=$root/deploy/quizbuks/infra/setup-app.sh
env=$work/app/.env
fail() { echo "FAIL: $*" >&2; exit 1; }
export_test() { env PATH="$work/bin:$PATH" STAGING_ENV="$work/staging.env" "$@" bash -s export <"$script"; }
run() { "${as_root[@]}" env PATH="$work/bin:$PATH" APP_DIR="$work/app" INFRA_DIR="$work/infra" "${@:2}" bash "$script" "$1"; }
value() { "${as_root[@]}" sed -n "s/^$1=//p" "$env"; }

handed=$(export_test A=b) || fail "export"
[[ "$handed" != *never-handed-on* ]] || fail "the test server's own key was handed on"
# The test server's database cannot be read: nothing is changed.
if { export_test FAKE_NO_DB=1 || true; } 2>/dev/null | run setup A=b >/dev/null 2>&1; then fail "went on without the addresses"; fi
[[ ! -s $env ]] || fail "settings written without the addresses"

out=$(run setup A=b <<<"$handed" 2>&1) || fail "setup: $out"
for hidden in sk-ant-shared google-secret mail-token "$(value JABIZ_MFA_KEY)" "$(value SPRING_R2DBC_PASSWORD)"; do
  [[ -n "$hidden" && "$out" != *"$hidden"* ]] || fail "a secret on the screen"
done
[[ "$out" == *"reviewer-2@admin.test"* ]] || fail "the addresses are not shown"
[[ $(value ANTHROPIC_API_KEY) == sk-ant-shared && $(value SPRING_PROFILES_ACTIVE) == google ]] || fail "handed-on values"
[[ $(value QB_OIDC_REDIRECT_APP) == https://quizbuks.com/taker/login/oidc ]] || fail "callback"
[[ $("${as_root[@]}" stat -c '%a %U' "$env") == "600 deploy" ]] || fail "mode"
yml=$work/app/first-launch/first-launch.yml
grep -qx 'allowedEmailDomains: \[admin.test\]' "$yml" || fail "domains"
[[ $(grep -c '^    email: .*@admin\.test$' "$yml") == 7 ]] || fail "addresses"

# Again, without the test server: everything is kept.
before=$("${as_root[@]}" cat "$env")
run setup A=b <<<END >/dev/null 2>&1 || fail "second run"
[[ "$("${as_root[@]}" cat "$env")" == "$before" ]] || fail "a second run changed the settings"
[[ $(run keys A=b | grep -c '^JABIZ_.*=.') == 4 ]] || fail "keys"
# Once there are accounts nothing is touched.
if run setup FAKE_USERS=7 <<<END >/dev/null 2>&1; then fail "ran after the first launch"; fi
echo "setup-app: OK"
