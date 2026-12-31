#!/usr/bin/env bash
# Fills in /opt/infra/backup/backup.env and starts the daily backups (deploy/quizbuks/DEPLOY.md, "备份" B), so that no one
# edits a settings file by hand. After install.sh, as root, from the operator's own computer:
#
#   ssh -t <server> bash …/setup-backup.sh                         asks for what only the operator has (secrets are not
#                                                                  shown), makes the three passphrases, checks, sends a
#                                                                  test mail
#   ssh <server> bash …/setup-backup.sh passphrases | pbcopy       the passphrases, for the password manager
#   ssh -t <server> bash …/setup-backup.sh start                   the first backups and the timers
#
# Safe to run again: Enter keeps a value, and passphrases once made are never replaced (the backups made with them could
# not be opened any more). The ping URLs may be given as BACKUP_PING_URL_<JOB>, the
# suggested sender as MAIL_FROM. The questions are in the operator's
# language, Chinese.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
infra=${INFRA_DIR:-/opt/infra}
file=$infra/backup/backup.env
bucket=quizbuks-backup
passphrases=(PGBACKREST_REPO1_CIPHER_PASS PGBACKREST_REPO2_CIPHER_PASS RESTIC_PASSWORD)

die() { echo "错误：$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "要用 root 运行"
[[ ! -e /opt/apps/quizbuks-staging ]] || die "这是测试服务器，什么都没有改"
[[ -f $file ]] || die "没有 $file，请先运行 install.sh"

# A value of the file as it is now; the example's <placeholders> count as empty.
old() {
  local value
  value=$(sed -n "s/^$1=//p" "$file" | tail -n 1)
  [[ "$value" == *'<'* ]] || printf '%s' "$value"
}

check() {
  bash "$here/../../../tools/ops/env-check.sh" --app-only "$file" "$here/../backup/backup.env.rules"
}

# ask <name> <question> <pattern> <hint> [secret|shown] [default]: the answer into the variable <name>. The file is read by bash,
# by Docker and by compose, which quote differently: the patterns allow only characters that mean the same to all three.
ask() {
  local name=$1 question=$2 pattern=$3 hint=$4 kind=${5:-shown} current=${6:-} answer note=""
  if [[ -n "$current" ]]; then
    if [[ $kind == secret ]]; then note="（已有，直接回车保留）"; else note="（直接回车用 $current）"; fi
  fi
  while true; do
    if [[ $kind == secret ]]; then
      read -rsp "$question$note：" answer || die "没有读到输入"
      echo
    else
      read -rp "$question$note：" answer || die "没有读到输入"
    fi
    answer=${answer//[[:space:]]/}
    [[ -n "$answer" ]] || answer=$current
    if [[ $name == endpoint ]]; then
      answer=${answer#https://}
      answer=${answer%%/*}
    fi
    if [[ "$answer" =~ $pattern ]]; then
      [[ $kind == secret ]] && echo "  收到，${#answer} 个字符"
      printf -v "$name" '%s' "$answer"
      return
    fi
    echo "  不对：$hint"
  done
}

settings() {
  local endpoint key secret token from to job var name url
  local -A ping=() pass=()
  local address='^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$'

  echo "== R2（第 8 步建的令牌；密钥输入时屏幕上不显示）"
  ask endpoint "S3 地址" '^[0-9a-f]{32}(\.[a-z]+)?\.r2\.cloudflarestorage\.com$' \
    "应是 https://<32 位账号>.r2.cloudflarestorage.com" shown "$(old PGBACKREST_REPO1_S3_ENDPOINT)"
  ask key "Access Key ID" '^[0-9a-f]{32}$' "应是 32 位的 0-9、a-f" secret "$(old PGBACKREST_REPO1_S3_KEY)"
  ask secret "Secret Access Key" '^[0-9a-f]{64}$' "应是 64 位的 0-9、a-f（不是 Token value 那一项）" secret \
    "$(old PGBACKREST_REPO1_S3_KEY_SECRET)"

  echo "== 备份失败时发信（Cloudflare 发信服务）"
  ask token "发信用的 Cloudflare API 令牌" '^[A-Za-z0-9_-]{30,}$' "应是一长串字母、数字、_ 或 -" secret \
    "$(old BACKUP_MAIL_PASSWORD)"
  from=$(old BACKUP_MAIL_FROM)
  ask from "发件地址" "$address" "应是一个邮箱地址" shown "${from:-${MAIL_FROM:-noreply@quizbuks.com}}"
  ask to "收件地址（您常看的邮箱）" "$address" "应是一个邮箱地址" shown "$(old BACKUP_MAIL_TO)"

  for job in PITR MONTHLY FILES CHECK; do
    var=BACKUP_PING_URL_$job
    ping[$job]=${!var:-$(old "$var")}
    [[ "${ping[$job]}" =~ ^https://[A-Za-z0-9./_-]+$ ]] || {
      ask url "healthchecks 的 ${job,,} 地址" '^https://[A-Za-z0-9./_-]+$' "应以 https:// 开头" shown
      ping[$job]=$url
    }
  done

  for name in "${passphrases[@]}"; do
    pass[$name]=$(old "$name")
    [[ -n "${pass[$name]}" ]] || pass[$name]=$(openssl rand -base64 48 | tr -d '\n')
  done

  umask 077
  local new
  new=$(mktemp "$infra/backup/.backup.env.XXXXXX")
  cat >"$new" <<EOF
# Written by deploy/quizbuks/infra/setup-backup.sh; what each line is: deploy/quizbuks/backup/backup.env.example.
PGBACKREST_REPO1_S3_ENDPOINT=$endpoint
PGBACKREST_REPO1_S3_BUCKET=$bucket
PGBACKREST_REPO1_S3_KEY=$key
PGBACKREST_REPO1_S3_KEY_SECRET=$secret
PGBACKREST_REPO1_CIPHER_PASS=${pass[PGBACKREST_REPO1_CIPHER_PASS]}
PGBACKREST_REPO2_S3_ENDPOINT=$endpoint
PGBACKREST_REPO2_S3_BUCKET=$bucket
PGBACKREST_REPO2_S3_KEY=$key
PGBACKREST_REPO2_S3_KEY_SECRET=$secret
PGBACKREST_REPO2_CIPHER_PASS=${pass[PGBACKREST_REPO2_CIPHER_PASS]}
RESTIC_REPOSITORY=s3:https://$endpoint/$bucket/restic-files
RESTIC_PASSWORD=${pass[RESTIC_PASSWORD]}
AWS_ACCESS_KEY_ID=$key
AWS_SECRET_ACCESS_KEY=$secret
FILES_VOLUME=quizbuks_files
BACKUP_PING_URL_PITR=${ping[PITR]}
BACKUP_PING_URL_MONTHLY=${ping[MONTHLY]}
BACKUP_PING_URL_FILES=${ping[FILES]}
BACKUP_PING_URL_CHECK=${ping[CHECK]}
BACKUP_MAIL_SMTP_URL=${MAIL_SMTP_URL:-smtps://smtp.mx.cloudflare.net:465}
BACKUP_MAIL_USER=api_token
BACKUP_MAIL_PASSWORD=$token
BACKUP_MAIL_FROM=$from
BACKUP_MAIL_TO=$to
EOF
  mv "$new" "$file"

  echo "== 检查"
  check
  local mail
  mail=$(mktemp)
  printf 'From: %s\r\nTo: %s\r\nSubject: [backup] test from %s\r\n\r\nThe backup alerts can reach you.\r\n' \
    "$from" "$to" "$(hostname)" >"$mail"
  # The token on standard input, not on the command line, where every process on the server could read it.
  if ! printf 'user = "api_token:%s"\n' "$token" | curl -fsS -m 30 --ssl-reqd -K - \
    --url "${MAIL_SMTP_URL:-smtps://smtp.mx.cloudflare.net:465}" \
    --mail-from "$from" --mail-rcpt "$to" --upload-file "$mail" -o /dev/null; then
    rm -f "$mail"
    die "设置已保存，但测试邮件没有发出。请核对发信令牌和发件地址，再运行一次（其余的直接回车）"
  fi
  rm -f "$mail"
  echo "OK：设置已保存，测试邮件已发到 $to。接着把三个口令存进密码管理器"
}

show_passphrases() {
  local name
  # Into the clipboard, never onto the screen (or its scrollback).
  [[ ! -t 1 ]] || die "口令不显示在屏幕上：请在 Mac 上用 ssh … passphrases | pbcopy"
  for name in "${passphrases[@]}"; do [[ -n "$(old "$name")" ]] || die "还没有口令，请先运行设置"; done
  echo "QuizBuks 正式站的备份口令（丢了就打不开备份）"
  for name in "${passphrases[@]}"; do echo "$name=$(old "$name")"; done
}

start() {
  local answer
  check
  read -rp "三个口令已经存进密码管理器了吗？没有它们，备份打不开。存好了请输入 yes：" answer || true
  [[ "$answer" == yes ]] || die "先存口令，再运行这一步"
  # PostgreSQL reads the settings when its container is made.
  (cd "$infra" && docker compose up -d --wait --wait-timeout 180 postgres)
  # Without init (compose.yaml) every upload error restarts the database: an installation from before that fix.
  [[ "$(docker exec postgres cat /proc/1/comm)" != postgres ]] || die "数据库容器还是旧设置，请先重新运行 install.sh"
  "$infra/backup/backup.sh" stanza
  FORCE_FULL=true "$infra/backup/backup.sh" pitr
  FORCE=true "$infra/backup/backup.sh" monthly
  # The files' backup and the hourly check begin after the first launch: until then there is no files volume.
  systemctl enable --now quizbuks-backup-{pitr,monthly}.timer
  echo
  docker exec -u postgres postgres pgbackrest --stanza=main info
  systemctl list-timers 'quizbuks-backup*' --no-pager
  echo "OK：第一次备份完成，每日备份已打开"
}

case "${1:-settings}" in
  settings) settings ;;
  passphrases) show_passphrases ;;
  start) start ;;
  *) echo "usage: setup-backup.sh [settings|passphrases|start]" >&2; exit 2 ;;
esac
