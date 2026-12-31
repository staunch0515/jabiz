#!/usr/bin/env python3
"""The operator's own production settings against the server's .env (setup-app.sh compare / import).

  owner_settings.py compare <server's .env> < <operator's file>
  owner_settings.py merge <server's .env> <new .env> [payments] [only:<group>,…] < <operator's file>

The operator's value wins, except for what only this server can know (SERVER), for a value that is empty, a placeholder
or an address of another system, and for payments unless "payments" is given. "only:google,line" takes nothing but
those groups (GROUPS), and payments when asked. Prints names only, never a value.
merge exits 3 when a platform key would change: the data made with the old one must then be made again.
"""
import re
import sys

KEYS = {"JABIZ_JWT_SECRET", "JABIZ_INTEGRITY_KEY", "JABIZ_MFA_KEY", "JABIZ_SEAL_KEY"}
SERVER = re.compile(
    r"(APP_NAME|IMAGE_TAG|DOMAIN|COMPOSE_.*|JABIZ_WEB_ENVIRONMENT|SPRING_R2DBC_.*|SPRING_FLYWAY_.*|SPRING_DATASOURCE_.*"
    r"|JABIZ_ERASURE_DATASOURCE_.*|DB_.*|POSTGRES_.*|PG[A-Z]+|JABIZ_TRUSTED_PROXIES|JABIZ_GEOIP_DATABASE"
    r"|JABIZ_FILES_LOCAL_ROOT|JABIZ_FIRST_LAUNCH_.*|JABIZ_BOOTSTRAP_ADMIN_.*|QB_BOOTSTRAP_ADMIN_DONE"
    r"|MANAGEMENT_OTLP_.*|MANAGEMENT_OPENTELEMETRY_.*|QB_GRAFANA_PORT|QB_LOCAL_SECRETS|QB_STRIPE_PLACEHOLDERS"
    r"|SERVER_(HOST|USER|SSH_KEY|KNOWN_HOSTS|PORT|ADDRESS)|BACKUP_.*|PGBACKREST_.*|RESTIC_.*|AWS_.*|R2_.*)")
PAYMENTS = re.compile(r"(QB_|QUIZBUKS_)?STRIPE_.*")
ELSEWHERE = re.compile(r"localhost|127\.0\.0\.1|host\.docker\.internal|staging\.quizbuks\.com")
PLACEHOLDER = re.compile(r"(?i)^(<.*>|x{3,}|\.\.\.|…|todo|tbd|change[-_ ]?me.*|your[-_].*|replace[-_ ]?me.*)$|example\.(com|org)|<[a-z][^>]*>")
GROUPS = {
    "google": r"JABIZ_OIDC_GOOGLE_CLIENT_(ID|SECRET)", "facebook": r"JABIZ_OIDC_FACEBOOK_CLIENT_(ID|SECRET)",
    "line": r"JABIZ_OIDC_LINE_CLIENT_(ID|SECRET)", "mail": r"SPRING_MAIL_.*|JABIZ_MAIL_FROM", "ai": r"ANTHROPIC_API_KEY"}
SITE = {"JABIZ_MAIL_BASE_URL", "QB_APP_LINK", "QB_SPONSOR_LINK", "QB_OIDC_REDIRECT_APP", "QB_OIDC_REDIRECT_SPONSOR"}


def read(text):
    """name -> its value as written (with its quotes, without a comment); the last line counts, as in compose."""
    found, lines, i = {}, text.replace("\ufeff", "").replace("\r", "").split("\n"), 0
    while i < len(lines):
        m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$", lines[i])
        i += 1
        if not m:
            continue
        name, value = m.groups()
        if value[:1] in ("'", '"'):
            quote, end = value[0], None
            while end is None:
                closing = re.match(r"\"(?:[^\"\\]|\\.)*\"" if quote == '"' else r"'[^']*'", value, re.S)
                if closing:
                    end = closing.end()
                elif i < len(lines):
                    value += "\n" + lines[i]
                    i += 1
                else:
                    sys.exit(f"错误：您的文件里 {name} 的引号没有结束")
            value = value[:end]
        else:
            value = re.sub(r"(^|\s+)#.*$", "", value).strip()
        found[name] = value
    return found


def bare(value):
    return value[1:-1] if len(value) > 1 and value[0] == value[-1] and value[0] in "'\"" else value


def usable(name, value):
    v = bare(value).strip()
    if not v or PLACEHOLDER.search(v):
        return "empty"
    if ELSEWHERE.search(v) or name in SITE and not re.match(r"https://quizbuks\.com(/|$)", v):
        return "elsewhere"
    if name == "SPRING_PROFILES_ACTIVE" and set(re.split(r"[,\s]+", v)) & {"dev", "local", "test", "staging"}:
        return "elsewhere"
    return ""


def sort_out(ours, theirs, payments):
    groups = {k: [] for k in ("replace", "add", "keys", "payments", "server", "empty", "elsewhere", "same", "ours")}
    for name, value in theirs.items():
        why = usable(name, value)
        if name in ours and bare(ours[name]) == bare(value):
            groups["same"].append(name)
        elif SERVER.fullmatch(name):
            groups["server"].append(name)
        elif why:
            groups[why].append(name)
        elif PAYMENTS.fullmatch(name) and not payments:
            groups["payments"].append(name)
        elif name in KEYS and name in ours:
            groups["keys"].append(name)
        else:
            groups["replace" if name in ours else "add"].append(name)
    groups["ours"] = [n for n in ours if n not in theirs]
    return groups


def taken_names(groups):
    return {n for k in ("replace", "add", "keys") for n in groups[k]}


def main():
    action, env = sys.argv[1], sys.argv[2]
    ours = read(open(env, encoding="utf-8").read())
    theirs = read(sys.stdin.read())
    if len(theirs) < 5:
        sys.exit("错误：没有读到您的设置（要接上文件的内容），什么都没有改")
    payments = "payments" in sys.argv[4:]
    only = next((a[5:].split(",") for a in sys.argv[4:] if a.startswith("only:")), None)
    if only is not None:
        unknown = [g for g in only if g not in GROUPS]
        if unknown:
            sys.exit(f"错误：不认识：{unknown[0]}")
        wanted = "|".join(GROUPS[g] for g in only)
        theirs = {n: v for n, v in theirs.items() if re.fullmatch(wanted, n) or payments and PAYMENTS.fullmatch(n)}
    groups = sort_out(ours, theirs, payments)
    titles = {
        "replace": "两边不同，换成您的", "add": "只有您有，加上", "keys": "平台密钥不同，换成您的（要重新首发）",
        "payments": "收款（Stripe），先不换", "server": "这台服务器自己的，保留服务器的",
        "empty": "您的文件里是空的或占位，保留服务器的", "elsewhere": "写着本机、测试站或别的网址，不用",
        "same": "两边相同", "ours": "只有服务器有，保留"}
    print(f"{'只取要换的' if only is not None else '您的文件'}：{len(theirs)} 项；服务器：{len(ours)} 项（只列名称）")
    for key, title in titles.items():
        if groups[key]:
            print(f"\n== {title}（{len(groups[key])}）")
            print("\n".join("  " + n for n in sorted(groups[key])))
    stripe = bare(theirs.get("STRIPE_API_KEY", ""))
    kind = "正式密钥，能真的收款" if re.match(r"[sr]k_live_", stripe) else "测试密钥" if re.match(r"[sr]k_test_", stripe) else "没有或认不出"
    print(f"\n您文件里的 Stripe：{kind}")
    if action != "merge":
        return
    if "SPRING_MAIL_HOST" in taken_names(groups):
        # The mail server's settings go together: ours for another server or another port would break the operator's.
        ours = {n: v for n, v in ours.items() if not n.startswith("SPRING_MAIL_")}
    taken = {n: theirs[n] for k in ("replace", "add", "keys") for n in groups[k]}
    if payments and kind.startswith("正式"):
        # A live key is refused outside live mode, and live mode without it.
        taken["QB_STRIPE_LIVEMODE"] = "true"
    with open(sys.argv[3], "w", encoding="utf-8") as out:
        out.write("# The operator's own settings (setup-app.sh import); the server's own lines are kept.\n")
        for name, value in {**ours, **taken}.items():
            out.write(f"{name}={value}\n")
    if groups["keys"]:
        sys.exit(3)


if __name__ == "__main__":
    main()
