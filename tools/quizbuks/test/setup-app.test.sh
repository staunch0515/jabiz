#!/usr/bin/env bash
# deploy/quizbuks/infra/setup-app.sh offline: a docker that answers as an empty server's PostgreSQL would, a curl that
# downloads an empty address database and answers for the site.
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
echo "\$*" >>"$work/docker.log"
case "\$*" in
  *"count(DISTINCT user_id)"*) echo "\${FAKE_OTHERS:-0}" ;;
  *"sys_mail_attempt"*) echo 7 ;;
  "stop "*) echo 503 >"$work/answer" ;;
  "start "*|"compose up"*) echo 200 >"$work/answer" ;;
  *"DROP DATABASE"*) touch "$work/dropped" ;;
  *"count(*) FROM sec_user_version"*) echo "\${FAKE_USERS:-0}" ;;
  *"to_regclass"*) echo t ;;
  *"FROM pg_database"*) [ ! -e "$work/dropped" ] && [ -n "\${FAKE_USERS:-}" ] && echo 1 ;;
  *Mountpoint*) echo "$work/volume" ;;
  *quizbuks_staging*) cat >/dev/null; [ -n "\${FAKE_NO_DB:-}" ] && exit 1
    for a in super-1 super-2 finance content operator-lead reviewer-1 reviewer-2; do echo "\$a \$a@admin.test"; done ;;
  *"exec -i postgres psql"*) case "\$*" in *" -c "*) ;; *) cat >/dev/null ;; esac ;;
esac
exit 0
EOF
cat >"$work/bin/curl" <<EOF
#!/bin/sh
case "\$*" in *https://quizbuks.com/*) echo "\${FAKE_ANSWER:-\$(cat "$work/answer")}"; exit 0 ;; esac
while [ "\$1" != -o ]; do shift; done
: | gzip >"\$2"
EOF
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

# The first launch once more. The profile written with spaces and a comment is still understood.
sed -i 's/^SPRING_PROFILES_ACTIVE=.*/ SPRING_PROFILES_ACTIVE = "staging,social"  # sign-in/' "$work/staging.env"
handed=$(export_test A=b)
grep -qx 'SPRING_PROFILES_ACTIVE=staging,social' <<<"$handed" || fail "the profile with spaces"
echo 1234567890123456789012345678901234567890 | "${as_root[@]}" tee "$work/app/.deployed_tag" >/dev/null
mkdir "$work/infra/sites"
printf 'staging.quizbuks.com {\n}\n' | "${as_root[@]}" tee "$work/app/site.caddy" "$work/infra/sites/quizbuks.caddy" >/dev/null
"${as_root[@]}" touch "$work/volume/uploaded"
mfa=$(value JABIZ_MFA_KEY)
redo() { run redo FAKE_USERS=7 REDO_PAUSE=0 "$@" <<<"$handed" 2>&1; }
if redo A=b >/dev/null; then fail "went on without a provider's client"; fi
handed=$(sed '$d' <<<"$handed"; printf 'JABIZ_OIDC_%s=x\n' {FACEBOOK,LINE}_CLIENT_{ID,SECRET} | sed 's/$/0123456789012345678901234567890123/'; echo END)
if redo FAKE_OTHERS=1 >/dev/null; then fail "emptied a site with other users"; fi
if redo FAKE_ANSWER=525 >/dev/null; then fail "went on with an address that does not arrive"; fi
[[ ! -e $work/dropped && -e $work/volume/uploaded ]] || fail "something was deleted before the checks passed"
out=$(redo A=b) || fail "redo: $out"
[[ -e $work/dropped && ! -e $work/volume/uploaded ]] || fail "not emptied"
[[ $(value SPRING_PROFILES_ACTIVE) == social && $(value JABIZ_MFA_KEY) == "$mfa" ]] || fail "settings after redo"
[[ $(value QB_OIDC_REDIRECT_SPONSOR) == https://quizbuks.com/sponsor/login/oidc ]] || fail "callbacks after redo"
[[ $("${as_root[@]}" grep -c '^JABIZ_ERASURE_DATASOURCE_' "$env") == 3 ]] || fail "maintenance login after redo"
grep -qx 'quizbuks.com {' "$work/infra/sites/quizbuks.caddy" || fail "the site's address"

# The operator's own settings: names only on the screen, the operator's values win, the server's own lines stay.
cat >"$work/own.env" <<'EOF'
# mine
export ANTHROPIC_API_KEY = 'sk-ant-own' # the real one
JABIZ_MAIL_FROM=hello@own.test
QB_PASSKEY_RP_NAME="Quiz Bucks"
SPRING_R2DBC_PASSWORD=not-this-server
JABIZ_MAIL_BASE_URL=http://localhost:8080
SPRING_MAIL_USERNAME=
STRIPE_API_KEY=sk_live_0123456789
SHOPIFY_API_KEY=<your key>
EOF
own() { run "$1" FAKE_USERS=7 REDO_PAUSE=0 "${@:2}" <"$work/own.env" 2>&1; }
before=$("${as_root[@]}" cat "$env")
out=$(own compare A=b) || fail "compare: $out"
for hidden in sk-ant-own hello@own not-this-server 0123456789 "Quiz Bucks"; do [[ "$out" != *"$hidden"* ]] || fail "a value on the screen"; done
[[ "$out" == *正式密钥* && "$("${as_root[@]}" cat "$env")" == "$before" ]] || fail "compare changed the settings"
db=$(value SPRING_R2DBC_PASSWORD)
out=$(own import A=b) || fail "import: $out"
[[ $(value ANTHROPIC_API_KEY) == "'sk-ant-own'" && $(value QB_PASSKEY_RP_NAME) == '"Quiz Bucks"' ]] || fail "imported values"
[[ $(value SPRING_R2DBC_PASSWORD) == "$db" && $(value JABIZ_MAIL_BASE_URL) == https://quizbuks.com ]] || fail "the server's own lines"
[[ $(value SPRING_MAIL_USERNAME) == api_token && $(value STRIPE_API_KEY) == sk_test_* && -z $(value SHOPIFY_API_KEY) ]] || fail "empty, payments, placeholder"
if redo A=b >/dev/null; then fail "the test server's values over the operator's"; fi
# Another platform key: only with a new first launch.
echo "JABIZ_MFA_KEY=$(openssl rand -base64 48 | tr -d '\n')" >>"$work/own.env"
rm "$work/dropped"
if own import A=b >/dev/null; then fail "changed a platform key under existing data"; fi
[[ $(value JABIZ_MFA_KEY) == "$mfa" && ! -e $work/dropped ]] || fail "changed before relaunch"
# Stripe, as far as the endpoints' registration goes.
cat >"$work/stripe.py" <<'EOF'
import http.server, json, sys, urllib.parse
made, log = [], open(sys.argv[2], "a", buffering=1)
class H(http.server.BaseHTTPRequestHandler):
    def answer(self, body):
        self.send_response(200); self.end_headers(); self.wfile.write(json.dumps(body).encode())
    def do_GET(self): self.answer({"data": made})
    def do_DELETE(self):
        made[:] = [e for e in made if e["id"] != self.path.rsplit("/", 1)[1]]; self.answer({})
    def do_POST(self):
        form = urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode())
        log.write(form["url"][0] + " " + form["connect"][0] + "\n")
        n = len(open(sys.argv[2]).readlines())
        made.append({"id": f"we_{n}", "url": form["url"][0], "metadata": {"made_by": form["metadata[made_by]"][0]}})
        self.answer({**made[-1], "secret": f"whsec_made{n}"})
    def log_message(self, *a): pass
server = http.server.HTTPServer(("127.0.0.1", 0), H)
open(sys.argv[1], "w").write(str(server.server_port)); server.serve_forever()
EOF
python3 "$work/stripe.py" "$work/port" "$work/stripe.log" & stripe=$!
trap 'kill $stripe; "${as_root[@]}" rm -rf "$work"' EXIT
for _ in $(seq 50); do [[ -s $work/port ]] && break; sleep 0.1; done
# Only what was agreed on: the providers named and payments, nothing else, no new first launch.
sed -i 's/^JABIZ_MAIL_FROM=.*/JABIZ_MAIL_FROM=other@own.test/' "$work/own.env"
echo JABIZ_OIDC_GOOGLE_CLIENT_ID=own-google >>"$work/own.env"
some() { "${as_root[@]}" env PATH="$work/bin:$PATH" APP_DIR="$work/app" INFRA_DIR="$work/infra" FAKE_USERS=7 REDO_PAUSE=0 \
  STRIPE_API_FOR_TESTS="http://127.0.0.1:$(cat "$work/port")" bash "$script" import payments only:google,line <"$work/own.env" 2>&1; }
out=$(some) || fail "import only: $out"
[[ $(value JABIZ_OIDC_GOOGLE_CLIENT_ID) == own-google && $(value JABIZ_MAIL_FROM) == hello@own.test ]] || fail "only: took more or less"
[[ $(value JABIZ_MFA_KEY) == "$mfa" && ! -e $work/dropped && $(value QB_STRIPE_LIVEMODE) == true ]] || fail "only: keys, live mode"
[[ $(value STRIPE_WEBHOOK_SECRET) == whsec_made1 && $(value STRIPE_CONNECT_WEBHOOK_SECRET) == whsec_made2 ]] || fail "webhook secrets"
[[ "$out" != *whsec_* && $(tail -n 1 "$work/stripe.log") == "https://quizbuks.com/api/inbound/stripe-connect true" ]] || fail "webhooks"
some >/dev/null || fail "import only again"
[[ $(value STRIPE_WEBHOOK_SECRET) == whsec_made3 && $(wc -l <"$work/stripe.log") == 4 ]] || fail "webhooks made again"
relaunch() { "${as_root[@]}" env PATH="$work/bin:$PATH" APP_DIR="$work/app" INFRA_DIR="$work/infra" FAKE_USERS=7 REDO_PAUSE=0 \
  STRIPE_API_FOR_TESTS="http://127.0.0.1:$(cat "$work/port")" bash "$script" import payments relaunch <"$work/own.env" 2>&1; }
out=$(relaunch) || fail "import relaunch: $out"
[[ -e $work/dropped && $(value JABIZ_MFA_KEY) != "$mfa" ]] || fail "not relaunched"
[[ $(value STRIPE_API_KEY) == sk_live_* && $(value QB_STRIPE_LIVEMODE) == true ]] || fail "live payments"
[[ $("${as_root[@]}" grep -c '^JABIZ_ERASURE_DATASOURCE_' "$env") == 3 ]] || fail "maintenance login after import"
# Sign in with Apple: nothing changes unless Apple knows the client; then its key is in the settings, never on the screen.
cat >"$work/apple.py" <<'EOP'
import base64, http.server, json, re, subprocess, sys, urllib.parse
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        form = {k: v[0] for k, v in urllib.parse.parse_qs(self.rfile.read(int(self.headers["Content-Length"])).decode()).items()}
        text, _, sig = form["client_secret"].rpartition(".")
        raw = lambda part: base64.urlsafe_b64decode(part + "=" * (-len(part) % 4))
        claims, sig = json.loads(raw(text.split(".")[1])), raw(sig)
        ints = b""
        for n in (sig[:32], sig[32:]):
            n = n.lstrip(b"\0"); n = b"\0" + n if n[0] > 127 else n
            ints += bytes([2, len(n)]) + n
        open(sys.argv[2] + ".sig", "wb").write(bytes([48, len(ints)]) + ints)
        good = len(sig) == 64 and claims["sub"] == form["client_id"] == "com.quizbuks.web" and subprocess.run(["openssl", "dgst",
            "-sha256", "-verify", sys.argv[2], "-signature", sys.argv[2] + ".sig"], input=text.encode(), capture_output=True).returncode == 0
        # As Apple does: a code that is none of its own is refused before the client is looked at.
        good = good or not re.fullmatch(r"c[0-9a-f]{32}\.0\.\w+\.[\w-]{22}", form["code"])
        self.send_response(400); self.end_headers()
        self.wfile.write(json.dumps({"error": "invalid_grant" if good else "invalid_client"}).encode())
    def log_message(self, *a): pass
server = http.server.HTTPServer(("127.0.0.1", 0), H)
open(sys.argv[1], "w").write(str(server.server_port)); server.serve_forever()
EOP
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$work/key.p8" 2>/dev/null
openssl pkey -in "$work/key.p8" -pubout -out "$work/key.pub"
python3 "$work/apple.py" "$work/apple.port" "$work/key.pub" & apple=$!
trap 'kill $stripe $apple; "${as_root[@]}" rm -rf "$work"' EXIT
for _ in $(seq 50); do [[ -s $work/apple.port ]] && break; sleep 0.1; done
signin() { "${as_root[@]}" env PATH="$work/bin:$PATH" APP_DIR="$work/app" INFRA_DIR="$work/infra" REDO_PAUSE=0 \
  APPLE_API_FOR_TESTS="http://127.0.0.1:$(cat "$work/apple.port")" bash "$script" apple "${@:2}" <"$1" 2>&1; }
# Facebook hidden: the active profile's own list without it, and shown again.
python3 - "$root" <<'EOP' || fail "sign-in-without-facebook.json is not the profiles' list without Facebook"
import json, sys, yaml
lists = json.load(open(sys.argv[1] + "/deploy/quizbuks/infra/sign-in-without-facebook.json"))
for profile, providers in lists.items():
    all_ = yaml.safe_load(open(f"{sys.argv[1]}/backend/quizbuks/src/main/resources/application-{profile}.yml"))["jabiz"]["security"]["oidc"]["providers"]
    assert providers == [p for p in all_ if p["id"] != "facebook"] and len(providers) == len(all_) - 1
EOP
offered() { value SPRING_APPLICATION_JSON | sed "s/^'//; s/'\$//" | python3 -c 'import json, sys
print(*(p["id"] for p in json.load(sys.stdin)["jabiz"]["security"]["oidc"]["providers"]))'; }
before=$("${as_root[@]}" sed 1d "$env")
out=$(run facebook A=b 2>&1) && fail "neither off nor on"
hide() { "${as_root[@]}" env PATH="$work/bin:$PATH" APP_DIR="$work/app" INFRA_DIR="$work/infra" REDO_PAUSE=0 bash "$script" facebook "$1" 2>&1; }
out=$(hide off) || fail "facebook off: $out"
[[ $(offered) == "google line" && $(value SPRING_PROFILES_ACTIVE) == social ]] || fail "facebook off"
value SPRING_APPLICATION_JSON | LC_ALL=C grep -q '[^ -~]' && fail "characters that depend on the container's locale"
[[ $("${as_root[@]}" stat -c '%a %U' "$env") == "600 deploy" ]] || fail "facebook off: mode"
out=$(hide on) || fail "facebook on: $out"
[[ "$("${as_root[@]}" sed 1d "$env")" == "$before" ]] || fail "facebook on: not as before"
hide off >/dev/null || fail "facebook off again"
before=$("${as_root[@]}" cat "$env")
if signin "$work/key.p8" ABCDE12345 com.other >/dev/null; then fail "a client Apple does not know"; fi
if signin "$work/own.env" ABCDE12345 >/dev/null; then fail "not a key"; fi
[[ "$("${as_root[@]}" cat "$env")" == "$before" ]] || fail "changed without Apple's yes"
out=$(signin "$work/key.p8" ABCDE12345) || fail "apple: $out"
body=$(sed '/-----/d' "$work/key.p8" | tr -d '\n')
[[ $(value JABIZ_OIDC_APPLE_PRIVATE_KEY) == "$body" && "$out" != *"${body:0:40}"* ]] || fail "apple: key"
[[ $(value SPRING_PROFILES_ACTIVE) == apple && $(value JABIZ_OIDC_APPLE_KEY_ID) == ABCDE12345 ]] || fail "apple: settings"
[[ $(value QB_OIDC_APPLE_FORM_POST) == https://quizbuks.com/api/auth/oidc/apple/form-post ]] || fail "apple: return URL"
[[ $(offered) == "google apple line" ]] || fail "apple: Facebook is back"
[[ $("${as_root[@]}" stat -c '%a %U' "$env") == "600 deploy" && $(value STRIPE_API_KEY) == sk_live_* ]] || fail "apple: the rest"
echo "setup-app: OK"
