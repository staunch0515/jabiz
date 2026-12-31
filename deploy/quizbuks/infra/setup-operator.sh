#!/usr/bin/env bash
# Asks for the operator's real name, representative and address, which the legal texts show, and keeps them on the
# production server only (this repository is public). The first launch's configuration is made from them later
# (deploy/quizbuks/DEPLOY.md, "5. 首次启动之后"). As root, from the operator's own computer:
#
#   ssh -t <server> bash …/setup-operator.sh
#
# Safe to run again: Enter keeps a value. Nothing is saved before the answers are shown and confirmed, and nothing is
# published by it. The questions are in the operator's language, Chinese.
set -euo pipefail
export LC_ALL=C.UTF-8     # Japanese and Chinese are typed, corrected and counted by character

dir=${INFRA_DIR:-/opt/infra}/first-launch
file=$dir/operator

die() { echo "错误：$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "要用 root 运行"
[[ ! -e /opt/apps/quizbuks-staging ]] || die "这是测试服务器，什么都没有改"
[[ -d ${INFRA_DIR:-/opt/infra} ]] || die "没有 /opt/infra，请先运行 install.sh"

declare -A value=()
keys=(NAME_JA NAME_EN NAME_ZH REPRESENTATIVE_JA REPRESENTATIVE_EN REPRESENTATIVE_ZH ADDRESS_JA ADDRESS_EN ADDRESS_ZH)
if [[ -f $file ]]; then
  for key in "${keys[@]}"; do value[$key]=$(sed -n "s/^$key=//p" "$file"); done
fi

# ask <key> <question> [suggestion]: the kept value, or else the suggestion, is taken with Enter.
ask() {
  local key=$1 question=$2 current=${value[$1]:-${3:-}} answer
  while true; do
    if [[ -n "$current" ]]; then echo "$question（直接回车用：$current）"; else echo "$question"; fi
    read -rep "> " answer || die "没有读到输入，什么都没有保存"
    answer=${answer//$'\t'/ }
    answer=${answer//　/ }
    answer="${answer#"${answer%%[! ]*}"}"
    answer="${answer%"${answer##*[! ]}"}"
    [[ -n "$answer" ]] || answer=$current
    if [[ -z "$answer" ]]; then
      echo "  不能空着"
    elif [[ "$answer" == *[[:cntrl:]]* || "$answer" == *['<>【】|*_`[]\']* || "$answer" == *']'* ]]; then
      # They would leave a blank unfilled, or be read as Markdown.
      echo "  不能含 < > 【 】 | * _ \` [ ] \\ 这些符号，请重新输入"
    elif [[ $key == *_EN && "$answer" == *[![:ascii:]]* ]]; then
      echo "  英文这一项请只用英文字母、数字和半角标点"
    elif ((${#answer} > 200)); then
      echo "  太长了（最多 200 个字）"
    else
      value[$key]=$answer
      return
    fi
  done
}

echo "这些内容会公开显示在法律页面上。现在只保存在这台服务器上，不会马上公开。"
while true; do
  echo
  echo "== 1. 经营者名称（公司填公司名，个人填本人姓名）"
  ask NAME_JA "日文"
  ask NAME_EN "英文"
  ask NAME_ZH "中文" "${value[NAME_JA]}"
  echo
  echo "== 2. 代表者姓名（个人经营就是本人姓名）"
  ask REPRESENTATIVE_JA "日文" "${value[NAME_JA]}"
  ask REPRESENTATIVE_EN "英文" "${value[NAME_EN]}"
  ask REPRESENTATIVE_ZH "中文" "${value[REPRESENTATIVE_JA]}"
  echo
  echo "== 3. 住所"
  ask ADDRESS_JA "日文（例：東京都千代田区丸の内1-1-1）"
  ask ADDRESS_EN "英文（例：1-1-1 Marunouchi, Chiyoda-ku, Tokyo, Japan）"
  ask ADDRESS_ZH "中文" "${value[ADDRESS_JA]}"

  echo
  echo "================ 请核对 ================"
  echo "经营者名称  日文：${value[NAME_JA]}"
  echo "            英文：${value[NAME_EN]}"
  echo "            中文：${value[NAME_ZH]}"
  echo "代表者姓名  日文：${value[REPRESENTATIVE_JA]}"
  echo "            英文：${value[REPRESENTATIVE_EN]}"
  echo "            中文：${value[REPRESENTATIVE_ZH]}"
  echo "住所        日文：${value[ADDRESS_JA]}"
  echo "            英文：${value[ADDRESS_EN]}"
  echo "            中文：${value[ADDRESS_ZH]}"
  echo "========================================"
  read -rep "都对就输入 y 保存；要改就直接回车，再问一遍：" answer || die "没有读到输入，什么都没有保存"
  [[ "$answer" == [yY]* ]] && break
done

umask 077
mkdir -p "$dir"
new=$(mktemp "$dir/.operator.XXXXXX")
for key in "${keys[@]}"; do printf '%s=%s\n' "$key" "${value[$key]}"; done >"$new"
mv "$new" "$file"
echo "OK：已保存在这台服务器上。以后要改，再运行同一条命令即可"
