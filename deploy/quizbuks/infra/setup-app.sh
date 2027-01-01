#!/usr/bin/env bash
# Prepares QuizBuks's first deployment on the production server in one go (deploy/quizbuks/DEPLOY.md, "首次部署前"):
# the database, the maintenance login, /opt/apps/quizbuks/.env, the first launch's configuration and the IP address
# database, so that no one edits a settings file by hand. After install.sh and setup-backup.sh, from the operator's Mac:
#
#   ssh <test server> bash -s export < setup-app.sh | ssh <production> bash …/setup-app.sh
#   ssh <production> bash …/setup-app.sh keys | pbcopy      the platform's keys, for the password manager
#
#   ssh <test server> bash -s export < setup-app.sh | ssh <production> bash …/setup-app.sh redo
#                                                           the first launch once more, from an empty database
#   ssh <production> bash …/setup-app.sh compare < <the operator's own settings>    names only, nothing changed
#   tar -cf - <the operator's prepared files> | ssh <production> bash …/setup-app.sh look
#                                                           what is no secret, whether the keys work, what differs
#   ssh <production> bash …/setup-app.sh import [payments] [only:google,line] [relaunch] < <the same>
#                                                           the operator's values are taken (live payments: Stripe's
#                                                           two webhook endpoints are registered as well); from
#                                                           then on nothing comes from the test server any more
#   ssh <production> bash …/setup-app.sh apple <key ID> [<Services ID>] < AuthKey_<key ID>.p8
#                                                           Sign in with Apple, asked of Apple first, beside the others
#   ssh <production> bash …/setup-app.sh facebook off|on    Facebook's button hidden (until Meta publishes the app), shown
#
# "export" runs on the test server, changes nothing there, and hands on what production uses as well: the Anthropic
# key, the sign-in providers' clients and the administrators' addresses. Secrets go from one server to the other,
# never onto the screen. Without it (nothing on standard input) the values already in the .env are kept.
#
# Safe to run again until the first launch: keys and passwords once made are kept. Once the database has users it
# refuses. "redo" is the way back from there while the only users are the seven administrators: it empties
# the database and the files, prepares everything again and starts the image that is deployed; it changes nothing
# before the site's address has been seen to reach this server. The messages are in the operator's language, Chinese.
set -euo pipefail

app=quizbuks
domain=quizbuks.com
apple_team=2RP8DUVS6U
dir=${APP_DIR:-/opt/apps/$app}
infra=${INFRA_DIR:-/opt/infra}
accounts=(super-1 super-2 finance content operator-lead reviewer-1 reviewer-2)
passed_on=(ANTHROPIC_API_KEY SPRING_PROFILES_ACTIVE
  JABIZ_OIDC_GOOGLE_CLIENT_ID JABIZ_OIDC_GOOGLE_CLIENT_SECRET
  JABIZ_OIDC_FACEBOOK_CLIENT_ID JABIZ_OIDC_FACEBOOK_CLIENT_SECRET
  JABIZ_OIDC_LINE_CLIENT_ID JABIZ_OIDC_LINE_CLIENT_SECRET)

die() { echo "错误：$*" >&2; exit 1; }

# value <file> <name>: a setting's value, as compose reads it (the last line counts, spaces around the name and the
# value do not, one pair of quotes is dropped, " #" begins a comment).
value() {
  local v
  v=$(sed -nE "s/^[[:space:]]*(export[[:space:]]+)?$2[[:space:]]*=[[:space:]]*//p" "$1" | tail -n 1 \
    | sed -E "s/\r\$//; /^['\"]/!s/(^|[[:space:]]+)#.*\$//; s/^(\"[^\"]*\"|'[^']*')[[:space:]]+#.*\$/\1/; s/[[:space:]]+\$//")
  case "$v" in
    \'*\') v=${v#\'}; v=${v%\'} ;;
    \"*\") v=${v#\"}; v=${v%\"} ;;
  esac
  printf '%s' "$v"
}

sql() { docker exec -i postgres psql -U postgres -v ON_ERROR_STOP=1 -qtA "$@"; }

# On the test server.
export_test() {
  local env=/opt/apps/quizbuks-staging/.env name v
  [[ ! -t 1 ]] || die "这里输出的是密钥，不显示在屏幕上：请接到正式服务器的命令上（ssh … export | ssh …）"
  [[ -f ${STAGING_ENV:-$env} ]] || die "这里不是测试服务器（没有 $env）"
  env=${STAGING_ENV:-$env}
  local running
  running=$(docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' quizbuks-staging-app 2>/dev/null || true)
  for name in "${passed_on[@]}"; do
    v=$(value "$env" "$name")
    # What the running application was given, should the file say it in a way not understood here.
    [[ -n "$v" ]] || v=$(sed -n "s/^$name=//p" <<<"$running" | tail -n 1)
    [[ -z "$v" ]] || printf '%s=%s\n' "$name" "$v"
  done
  # Each account's address as it is now.
  sql -F ' ' -d "${STAGING_DB:-quizbuks_staging}" <<'SQL' | while read -r name v; do printf 'MAILBOX %s %s\n' "$name" "$v"; done
SELECT user_name, email FROM (
  SELECT DISTINCT ON (user_id) user_name, email, is_deleted FROM sec_user_version
  ORDER BY user_id, effect_start_time DESC, version_no DESC) u
WHERE NOT is_deleted AND email IS NOT NULL
  AND user_name IN ('super-1', 'super-2', 'finance', 'content', 'operator-lead', 'reviewer-1', 'reviewer-2')
SQL
  echo END
}

checkout=$(cd "$(dirname "${BASH_SOURCE[0]:-.}")/../../.." 2>/dev/null && pwd || true)

setup() {
  local env=$dir/.env line name v new
  local -A given=() mailbox=()
  [[ $EUID -eq 0 ]] || die "要用 root 运行"
  [[ ! -e /opt/apps/quizbuks-staging ]] || die "这是测试服务器，什么都没有改"
  [[ -f $infra/backup/backup.env ]] || die "没有备份设置，请先运行 setup-backup.sh"
  [[ -f $checkout/docs/quizbuks/first-launch-sample/first-launch.yml ]] || die "请从仓库的检出运行"
  [[ -f $env ]] || install -m 600 -o deploy -g deploy /dev/null "$env"

  if [[ ! -t 0 ]]; then
    while IFS= read -r line; do
      case "$line" in
        "MAILBOX "*) read -r _ name v <<<"$line"; mailbox[$name]=$v ;;
        END) given[END]=1 ;;
        *=*) given[${line%%=*}]=${line#*=} ;;
      esac
    done
    [[ -n ${given[END]:-} ]] || die "没有从测试服务器读到完整的设置（看上面的错误），什么都没有改"
  fi
  # keep <name>: what the .env has already, or what the test server gave.
  keep() {
    local v
    v=$(value "$env" "$1")
    printf '%s' "${v:-${given[$1]:-}}"
  }

  if [[ "$(sql -c "SELECT 1 FROM pg_database WHERE datname = '$app'")" == 1 \
      && "$(sql -d $app -c "SELECT to_regclass('sec_user_version') IS NOT NULL")" == t \
      && "$(sql -d $app -c "SELECT count(*) FROM sec_user_version")" != 0 ]]; then
    die "正式站已经建好账号（首发已经执行过），这一步不再需要，什么都没有改"
  fi

  echo "== 管理员的邮箱"
  local yml=$dir/first-launch/first-launch.yml missing=()
  for name in "${accounts[@]}"; do
    if [[ -z ${mailbox[$name]:-} && -f $yml ]]; then
      mailbox[$name]=$(awk -v key="$name" '$1 == "-" && $2 == "key:" { on = ($3 == key) } on && $1 == "email:" { print $2; exit }' "$yml")
    fi
    [[ ${mailbox[$name]:-} =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$ ]] || missing+=("$name")
  done
  [[ ${#missing[@]} -eq 0 ]] || die "测试站没有这些账号的邮箱：${missing[*]}。什么都没有改，请把这一行发给 Claude"
  for name in "${accounts[@]}"; do printf '  %-14s %s\n' "$name" "${mailbox[$name]}"; done

  local anthropic
  anthropic=$(keep ANTHROPIC_API_KEY)
  [[ -n "$anthropic" ]] || die "没有 Anthropic 的密钥（测试站的 ANTHROPIC_API_KEY）"

  echo "== 数据库"
  local dbpw maint
  dbpw=$(value "$env" SPRING_R2DBC_PASSWORD)
  if [[ -z "$dbpw" ]]; then
    dbpw=$(openssl rand -hex 24)
    if [[ "$(sql -c "SELECT 1 FROM pg_roles WHERE rolname = '$app'")" == 1 ]]; then
      sql <<<"ALTER ROLE $app LOGIN PASSWORD '$dbpw'"
    else
      sql <<<"CREATE ROLE $app LOGIN PASSWORD '$dbpw'"
    fi
  fi
  if [[ "$(sql -c "SELECT 1 FROM pg_database WHERE datname = '$app'")" != 1 ]]; then
    sql -c "CREATE DATABASE $app OWNER $app" -c "REVOKE ALL ON DATABASE $app FROM PUBLIC"
  fi
  maint=$(grep '^JABIZ_ERASURE_DATASOURCE_' "$env" || true)
  [[ -n "$maint" ]] || maint=$("$infra/scripts/create-maintenance-login.sh" $app)

  echo "== IP 地址库（db-ip.com，每月更新）"
  local geoip="" month tmp
  tmp=$(mktemp -d)
  for month in "$(date -u +%Y-%m)" "$(date -u -d "$(date -u +%Y-%m-01) -1 day" +%Y-%m)"; do
    if curl -fsSL -m 120 -o "$tmp/geoip" "${GEOIP_URL:-https://download.db-ip.com/free}/dbip-country-lite-$month.csv.gz" \
        && gzip -t "$tmp/geoip" 2>/dev/null; then
      docker volume inspect ${app}_geoip >/dev/null 2>&1 || docker volume create \
        --label com.docker.compose.project=$app --label com.docker.compose.volume=geoip ${app}_geoip >/dev/null
      install -m 644 "$tmp/geoip" "$(docker volume inspect ${app}_geoip -f '{{.Mountpoint}}')/dbip-country-lite.csv.gz"
      geoip=/var/lib/jabiz/geoip/dbip-country-lite.csv.gz
      break
    fi
  done
  rm -rf "$tmp"
  [[ -n "$geoip" ]] || geoip=$(value "$env" JABIZ_GEOIP_DATABASE)
  [[ -n "$geoip" ]] || echo "  注意：没有下载成功，先不设，以后重新运行即可"

  echo "== 设置文件"
  local mail profiles stripe hook connect key
  local -A keys=()
  mail=$infra/backup/backup.env
  for key in JABIZ_JWT_SECRET JABIZ_INTEGRITY_KEY JABIZ_MFA_KEY JABIZ_SEAL_KEY; do
    keys[$key]=$(value "$env" $key)
    [[ -n "${keys[$key]}" ]] || keys[$key]=$(openssl rand -base64 48 | tr -d '\n')
  done
  # Payments stay closed until Stripe's live keys are entered: a key Stripe refuses, and webhook secrets nobody knows.
  stripe=$(value "$env" STRIPE_API_KEY)
  hook=$(value "$env" STRIPE_WEBHOOK_SECRET)
  connect=$(value "$env" STRIPE_CONNECT_WEBHOOK_SECRET)
  # Of the test server's Spring profiles only the sign-in providers': the others name the environment or need keys of their own.
  profiles=$(value "$env" SPRING_PROFILES_ACTIVE)
  if [[ -z "$profiles" ]]; then
    case ",${given[SPRING_PROFILES_ACTIVE]:-}," in
      *,social,* | *,apple,*) profiles=social ;;
      *,google,*) profiles=google ;;
    esac
  fi

  umask 077
  new=$(mktemp "$dir/.env.XXXXXX")
  cat >"$new" <<EOF
# Written by deploy/quizbuks/infra/setup-app.sh; what each line is: deploy/quizbuks/DEPLOY.md.
APP_NAME=$app
JABIZ_WEB_ENVIRONMENT=production
SPRING_R2DBC_URL=r2dbc:postgresql://postgres:5432/$app
SPRING_R2DBC_USERNAME=$app
SPRING_R2DBC_PASSWORD=$dbpw
SPRING_FLYWAY_URL=jdbc:postgresql://postgres:5432/$app
SPRING_FLYWAY_USER=$app
SPRING_FLYWAY_PASSWORD=$dbpw
$maint
QB_APP_ACCOUNT_DELETION=true
QB_SPONSOR_ACCOUNT_DELETION=true
JABIZ_JWT_SECRET=${keys[JABIZ_JWT_SECRET]}
JABIZ_INTEGRITY_KEY=${keys[JABIZ_INTEGRITY_KEY]}
JABIZ_MFA_KEY=${keys[JABIZ_MFA_KEY]}
JABIZ_SEAL_KEY=${keys[JABIZ_SEAL_KEY]}
JABIZ_FIRST_LAUNCH_CONFIG=/var/lib/jabiz/first-launch/first-launch.yml
JABIZ_TRUSTED_PROXIES=172.30.0.2/32
JABIZ_MAIL_BASE_URL=https://$domain
QB_APP_LINK=https://$domain/taker/
QB_SPONSOR_LINK=https://$domain/sponsor/
JABIZ_MAIL_ENABLED=true
JABIZ_MAIL_FROM=$(value "$mail" BACKUP_MAIL_FROM)
SPRING_MAIL_HOST=smtp.mx.cloudflare.net
SPRING_MAIL_PORT=465
SPRING_MAIL_USERNAME=api_token
SPRING_MAIL_PASSWORD=$(value "$mail" BACKUP_MAIL_PASSWORD)
SPRING_MAIL_PROPERTIES_MAIL_SMTP_AUTH=true
SPRING_MAIL_PROPERTIES_MAIL_SMTP_SSL_ENABLE=true
STRIPE_API_KEY=${stripe:-sk_test_not_set_up_yet}
STRIPE_WEBHOOK_SECRET=${hook:-whsec_$(openssl rand -hex 32)}
STRIPE_CONNECT_WEBHOOK_SECRET=${connect:-whsec_$(openssl rand -hex 32)}
ANTHROPIC_API_KEY=$anthropic
COMPOSE_PROFILES=observability
MANAGEMENT_OTLP_METRICS_EXPORT_ENABLED=true
MANAGEMENT_OTLP_METRICS_EXPORT_URL=http://lgtm:4318/v1/metrics
MANAGEMENT_OPENTELEMETRY_LOGGING_EXPORT_OTLP_ENDPOINT=http://lgtm:4318/v1/logs
MANAGEMENT_OPENTELEMETRY_TRACING_EXPORT_OTLP_ENDPOINT=http://lgtm:4318/v1/traces
JABIZ_ALERT_EMAIL=$(value "$mail" BACKUP_MAIL_TO)
GF_SMTP_ENABLED=true
GF_SMTP_HOST=smtp.mx.cloudflare.net:465
GF_SMTP_USER=api_token
GF_SMTP_PASSWORD=$(value "$mail" BACKUP_MAIL_PASSWORD)
GF_SMTP_FROM_ADDRESS=$(value "$mail" BACKUP_MAIL_FROM)
QB_GRAFANA_PORT=3000
EOF
  [[ -z "$geoip" ]] || echo "JABIZ_GEOIP_DATABASE=$geoip" >>"$new"
  if [[ -n "$profiles" ]]; then
    {
      echo "SPRING_PROFILES_ACTIVE=$profiles"
      for name in "${passed_on[@]}"; do
        [[ $name == JABIZ_OIDC_* ]] || continue
        [[ $profiles == social || $name == *GOOGLE* ]] || continue
        echo "$name=$(keep "$name")"
      done
      echo "QB_OIDC_REDIRECT_APP=https://$domain/taker/login/oidc"
      echo "QB_OIDC_REDIRECT_SPONSOR=https://$domain/sponsor/login/oidc"
    } >>"$new"
  fi
  if ! sh "$checkout/deploy/quizbuks/server/check-env.sh" "$new" "$checkout/deploy/quizbuks/server/required-env" \
      || ! bash "$checkout/tools/ops/env-check.sh" "$new" "$checkout/deploy/quizbuks/server/env-check.rules"; then
    rm -f "$new"
    die "设置没有通过检查（上面写了哪几项），设置文件没有改"
  fi
  chown deploy:deploy "$new"
  mv "$new" "$env"

  echo "== 首发配置"
  local names domains script
  rm -rf "$dir/first-launch.new"
  cp -r "$checkout/docs/quizbuks/first-launch-sample" "$dir/first-launch.new"
  domains=$(for name in "${accounts[@]}"; do echo "${mailbox[$name]##*@}"; done | sort -u | paste -sd, | sed 's/,/, /g')
  script="s/^allowedEmailDomains: .*/allowedEmailDomains: [$domains]/; s/^    name: 示例 /    name: /"
  for name in "${accounts[@]}"; do script+="; s/^    email: $name@example\.com\$/    email: ${mailbox[$name]}/"; done
  sed -i "$script" "$dir/first-launch.new/first-launch.yml"
  ! grep -q 'example\.com' "$dir/first-launch.new/first-launch.yml" || die "首发配置里还有示例邮箱"
  # Read in the container by the application's own user: the folder holds addresses, no secret.
  chmod -R u=rwX,go=rX "$dir/first-launch.new"
  chown -R deploy:deploy "$dir/first-launch.new"
  rm -rf "$dir/first-launch"
  mv "$dir/first-launch.new" "$dir/first-launch"

  echo
  echo "OK：正式站的设置已备好，还没有启动。请核对上面的 7 个邮箱；第三方登录：${profiles:-未开}；付款：未开"
}

# answers: what the site answers to the public, through Cloudflare.
answers() { curl -s -o /dev/null -m 15 -w '%{http_code}' "https://$domain/admin/" || true; }

# until_answers <code> <seconds>
until_answers() {
  local i
  for ((i = 0; i < $2; i += 5)); do
    [[ "$(answers)" != "$1" ]] || return 0
    sleep "${REDO_PAUSE:-5}"
  done
  return 1
}

# Only the seven administrators, or no database yet.
check_admins() {
  local others
  echo "== 1/6 检查正式站的用户"
  if [[ "$(sql -c "SELECT 1 FROM pg_database WHERE datname = '$app'")" == 1 \
      && "$(sql -d $app -c "SELECT to_regclass('sec_user_version') IS NOT NULL")" == t ]]; then
    others=$(sql -d $app -c "SELECT count(DISTINCT user_id) FROM sec_user_version WHERE user_name IS NULL OR user_name \
      NOT IN ('super-1', 'super-2', 'finance', 'content', 'operator-lead', 'reviewer-1', 'reviewer-2')")
    [[ "$others" == 0 ]] || die "正式站已经有 $others 个别的用户，不能清空，什么都没有改"
  fi
  echo "  只有 7 个管理账号"
}

# The site's address is right and arrives here; leaves the application stopped.
check_address() {
  local site=$infra/sites/$app.caddy i n
  echo "== 2/6 网址"
  for i in "$dir/site.caddy" "$site"; do
    sed -i "s/^staging\.${domain//./\\.} {/$domain {/" "$i"
    grep -qxF "$domain {" "$i" || die "$i 里的网址不是 $domain，数据没有动"
  done
  docker exec caddy caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 \
    && docker exec caddy caddy reload --config /etc/caddy/Caddyfile >/dev/null 2>&1 || die "Caddy 不接受网址设置，数据没有动"
  # With the application stopped this server, and no other, answers 503 (its maintenance page).
  docker stop $app-app >/dev/null 2>&1 || true
  if ! until_answers 503 120; then
    n=$(answers)
    docker start $app-app >/dev/null 2>&1 || true
    die "https://$domain 没有到达这台服务器（答复 $n），数据没有动，请把这一行发给 Claude"
  fi
  echo "  https://$domain 已到达这台服务器"
}

wipe() {
  local files
  echo "== 3/6 清空"
  files=$(docker volume inspect ${app}_files -f '{{.Mountpoint}}')
  [[ -d "$files" ]] || die "找不到文件目录，数据没有动"
  sql -c "DROP DATABASE IF EXISTS $app WITH (FORCE)"
  find "$files" -mindepth 1 -delete
}

# start_first_launch <image tag>
start_first_launch() {
  local tag=$1 n i
  echo "== 5/6 启动并重新首发（约 2 分钟）"
  (cd "$dir" && IMAGE_TAG=$tag docker compose up -d --wait --wait-timeout 300 >/dev/null 2>&1) \
    || { docker logs --tail 40 $app-app 2>&1 | cut -c1-600; die "没有启动成功，请把上面的内容发给 Claude"; }

  echo "== 6/6 检查"
  until_answers 200 60 || die "https://$domain/admin/ 答复 $(answers)"
  for ((i = 0; i < 24; i++)); do
    n=$(sql -d $app -c "SELECT count(DISTINCT message_id) FROM sys_mail_message JOIN sys_mail_attempt USING (message_id) \
      WHERE template = 'jabiz.auth.invitation' AND outcome = 'SENT'")
    [[ "$n" != 7 ]] || break
    sleep "${REDO_PAUSE:-5}"
  done
  echo "  首发：$(sql -d $app -c "SELECT string_agg(kind, ' ' ORDER BY process_seq_id) FROM sys_first_launch_event")"
  echo "  寄出的邀请：$n / 7"
  [[ "$n" == 7 ]] || die "邀请没有全部寄出，请发给 Claude"
  echo
  echo "OK：正式站已重新首发，https://$domain/admin/ 可以打开。以前的邀请邮件都作废了，只用刚收到的 7 封"
}

deployed_tag() {
  local tag
  tag=$(cat "$dir/.deployed_tag" 2>/dev/null || true)
  [[ $tag =~ ^[0-9a-f]{40}$ ]] || die "正式站还没有部署过，什么都没有改"
  docker image inspect "ghcr.io/staunch0515/jabiz-quizbuks:$tag" >/dev/null 2>&1 || die "服务器上没有要启动的版本，什么都没有改"
  printf '%s' "$tag"
}

redo() {
  local handed env=$dir/.env tag n i
  [[ $EUID -eq 0 ]] || die "要用 root 运行"
  [[ ! -e /opt/apps/quizbuks-staging ]] || die "这是测试服务器，什么都没有改"
  [[ ! -e $dir/.owner-settings ]] || die "正式站用的是您自己的设置，不再从测试站取，什么都没有改"
  [[ ! -t 0 ]] || die "要接在测试服务器的 export 后面运行，什么都没有改"
  handed=$(cat)
  grep -qx END <<<"$handed" || die "没有从测试服务器读到完整的设置（看上面的错误），什么都没有改"
  grep -qE '^SPRING_PROFILES_ACTIVE=.*(social|google|apple)' <<<"$handed" \
    || die "测试站的设置里没有读到第三方登录，什么都没有改，请把这一行发给 Claude"
  n="GOOGLE FACEBOOK LINE"
  grep -qE '^SPRING_PROFILES_ACTIVE=.*(social|apple)' <<<"$handed" || n=GOOGLE
  for i in $n; do
    grep -qE "^JABIZ_OIDC_${i}_CLIENT_ID=." <<<"$handed" && grep -qE "^JABIZ_OIDC_${i}_CLIENT_SECRET=." <<<"$handed" \
      || die "测试站的设置里没有读到 $i 登录的编号或密钥，什么都没有改，请把这一行发给 Claude"
  done
  tag=$(deployed_tag)

  check_admins
  check_address
  wipe
  # The maintenance login's rights went with the database: it is made again. The sign-in providers come from the test server.
  sed -i -E '/^(JABIZ_ERASURE_DATASOURCE_|SPRING_PROFILES_ACTIVE=|JABIZ_OIDC_|QB_OIDC_)/d' "$env"

  echo "== 4/6 重新准备"
  setup <<<"$handed"
  [[ "$(value "$env" JABIZ_MAIL_BASE_URL)" == "https://$domain" ]] && ! grep -q "staging\.$domain" "$env" \
    || die "设置里的网址不对，没有启动"

  start_first_launch "$tag"
}

# check_new <new .env>: what a deployment checks as well.
check_new() {
  if ! sh "$checkout/deploy/quizbuks/server/check-env.sh" "$1" "$checkout/deploy/quizbuks/server/required-env" \
      || ! bash "$checkout/tools/ops/env-check.sh" "$1" "$checkout/deploy/quizbuks/server/env-check.rules"; then
    rm -f "$1"
    die "换上后通不过检查（上面写了哪几项），什么都没有改"
  fi
}

# switch_to <new .env> <deployed tag>: puts the settings in place and restarts; back to the old ones when it does not start.
switch_to() {
  local env=$dir/.env
  cp -p "$env" "$dir/.env.before-import"
  mv "$1" "$env"
  echo "== 换上您的设置并重启（约 1 分钟）"
  if ! (cd "$dir" && IMAGE_TAG=$2 docker compose up -d --wait --wait-timeout 300 >/dev/null 2>&1); then
    docker logs --tail 40 $app-app 2>&1 | cut -c1-600
    cp -p "$dir/.env.before-import" "$env"
    (cd "$dir" && IMAGE_TAG=$2 docker compose up -d --wait --wait-timeout 300 >/dev/null 2>&1) || true
    die "用您的设置没有启动成功，已换回原来的，请把上面的内容发给 Claude"
  fi
}

# apple <key ID> [<Services ID>]: Sign in with Apple beside the other providers; the key file on standard input.
apple() {
  local env=$dir/.env tag new
  [[ $EUID -eq 0 ]] || die "要用 root 运行"
  [[ -s "$env" ]] || die "服务器上还没有设置"
  [[ ${1:-} =~ ^[A-Z0-9]{10}$ ]] || die "密钥编号（Key ID）是 10 个大写字母或数字，什么都没有改"
  [[ ! -t 0 ]] || die "要接上 .p8 文件，什么都没有改"
  tag=$(deployed_tag)
  umask 077
  new=$(mktemp "$dir/.env.XXXXXX")
  python3 "$checkout/deploy/quizbuks/infra/owner_apple.py" "$env" "$new" "$apple_team" "$1" "${2:-com.$app.web}" $domain \
    || { rm -f "$new"; exit 1; }
  check_new "$new"
  chown deploy:deploy "$new"
  switch_to "$new" "$tag"
  until_answers 200 60 || die "https://$domain/admin/ 答复 $(answers)"
  echo "OK：Apple 登录已打开，请到 https://$domain/taker/ 试一次"
}

# facebook off|on: hides Facebook's button on both sign-in pages, or shows it again.
facebook() {
  local env=$dir/.env tag new
  [[ $EUID -eq 0 ]] || die "要用 root 运行"
  [[ ! -e /opt/apps/quizbuks-staging ]] || die "这是测试服务器，什么都没有改"
  [[ -s "$env" ]] || die "服务器上还没有设置"
  [[ ${1:-} == off || ${1:-} == on ]] || die "写 facebook off（藏起）或 facebook on（显示），什么都没有改"
  tag=$(deployed_tag)
  umask 077
  new=$(mktemp "$dir/.env.XXXXXX")
  python3 "$checkout/deploy/quizbuks/infra/owner_facebook.py" "$1" "$env" "$new" || { rm -f "$new"; exit 1; }
  check_new "$new"
  chown deploy:deploy "$new"
  switch_to "$new" "$tag"
  until_answers 200 60 || die "https://$domain/admin/ 答复 $(answers)"
  if [[ $1 == off ]]; then echo "OK：Facebook 按钮已藏起"; else echo "OK：Facebook 按钮已显示"; fi
}

# The operator's own settings file on standard input. compare changes nothing. import takes its values (names only are
# shown), all but payments; "payments" takes those too, "only:" nothing but the groups named; "relaunch" is needed when the platform's keys change, since
# what is sealed and encrypted with the old ones must be made again: the first launch once more, from an empty database.
owner() {
  local action=$1 env=$dir/.env given new tag maint code=0 relaunch="" payments="" only="" word
  shift
  for word in "$@"; do
    case "$word" in payments) payments=payments ;; relaunch) relaunch=1 ;; only:*) only=$word ;; *) die "不认识：$word" ;; esac
  done
  [[ $EUID -eq 0 ]] || die "要用 root 运行"
  [[ -s "$env" ]] || die "服务器上还没有设置"
  [[ ! -t 0 ]] || die "要接上您的设置文件的内容，什么都没有改"
  given=$(cat)
  if [[ $action == compare ]]; then
    python3 "$checkout/deploy/quizbuks/infra/owner_settings.py" compare "$env" <<<"$given"
    printf '\nOK：只比较，什么都没有改\n'
    return
  fi
  tag=$(deployed_tag)
  umask 077
  new=$(mktemp "$dir/.env.XXXXXX")
  python3 "$checkout/deploy/quizbuks/infra/owner_settings.py" merge "$env" "$new" $payments $only <<<"$given" || code=$?
  if [[ $code != 0 && $code != 3 ]]; then rm -f "$new"; die "没有读懂您的设置，什么都没有改"; fi
  if [[ $code == 3 && -z $relaunch ]]; then rm -f "$new"; die "平台密钥不同，要重新首发才能换，什么都没有改"; fi
  check_new "$new"
  if [[ -n $payments && "$(value "$new" STRIPE_API_KEY)" =~ ^[sr]k_live_ ]]; then
    echo "== 在 Stripe 登记通知地址"
    python3 "$checkout/deploy/quizbuks/infra/stripe_endpoints.py" "$new" $domain || { rm -f "$new"; die "服务器上什么都没有改"; }
  fi
  chown deploy:deploy "$new"
  if [[ -n $relaunch ]]; then
    check_admins
    check_address
    wipe
    echo "== 4/6 换上您的设置"
    sql -c "CREATE DATABASE $app OWNER $app" -c "REVOKE ALL ON DATABASE $app FROM PUBLIC"
    maint=$("$infra/scripts/create-maintenance-login.sh" $app)
    sed -i '/^JABIZ_ERASURE_DATASOURCE_/d' "$new"
    printf '%s\n' "$maint" >>"$new"
    mv "$new" "$env"
    touch "$dir/.owner-settings"
    start_first_launch "$tag"
    return
  fi
  switch_to "$new" "$tag"
  touch "$dir/.owner-settings"
  until_answers 200 60 || die "https://$domain/admin/ 答复 $(answers)"
  echo "OK：正式站已改用您的设置，https://$domain/admin/ 可以打开"
}

show_keys() {
  local key
  # Into the clipboard, never onto the screen (or its scrollback).
  [[ ! -t 1 ]] || die "密钥不显示在屏幕上：请在 Mac 上用 ssh … keys | pbcopy"
  [[ -n "$(value "$dir/.env" JABIZ_SEAL_KEY)" ]] || die "还没有密钥，请先运行设置"
  echo "QuizBuks 正式站的平台密钥（丢了就打不开备份里的加密内容）"
  for key in JABIZ_INTEGRITY_KEY JABIZ_MFA_KEY JABIZ_SEAL_KEY JABIZ_JWT_SECRET; do echo "$key=$(value "$dir/.env" $key)"; done
}

case "${1:-setup}" in
  export) export_test ;;
  setup)
    [[ ! -e $dir/.owner-settings ]] || die "正式站用的是您自己的设置，不再从测试站取，什么都没有改"
    setup ;;
  look)
    [[ $EUID -eq 0 && -s $dir/.env ]] || die "要用 root 运行，并且服务器上已有设置"
    python3 "$checkout/deploy/quizbuks/infra/owner_look.py" "$dir/.env" "$checkout/docs/quizbuks/first-launch-sample" \
      "$infra/backup/backup.env" ;;
  compare | import) owner "$@" ;;
  apple) apple "${@:2}" ;;
  facebook) facebook "${@:2}" ;;
  redo) redo ;;
  keys) show_keys ;;
  *) echo "usage: setup-app.sh [export|setup|redo|keys|look|apple <key ID> [<Services ID>]|facebook off|on|compare|import [payments] [only:google,line,…] [relaunch]]" >&2; exit 2 ;;
esac
