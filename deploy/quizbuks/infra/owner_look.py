#!/usr/bin/env python3
"""A closer look at the operator's prepared files before they are used (setup-app.sh look): changes nothing.

  tar -cf - <.env> <first-launch directory> <Caddy site> | owner_look.py <server's .env> <the sample> <backup.env>

Shows the settings that are no secret on both sides, how old the files are, whether the operator's keys are accepted
(the mail server gets one test mail to the operator's own alert address), and which first-launch files differ.
Never a secret.
"""
import base64
import datetime
import difflib
import io
import json
import os
import re
import smtplib
import ssl
import sys
import tarfile
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from owner_settings import bare, read, usable  # noqa: E402

OPEN = ["SPRING_PROFILES_ACTIVE", "QB_APP_LINK", "JABIZ_MAIL_FROM", "SPRING_MAIL_HOST", "SPRING_MAIL_PORT",
        "SPRING_MAIL_PROPERTIES_MAIL_SMTP_SSL_ENABLE", "SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_ENABLE",
        "JABIZ_OIDC_GOOGLE_CLIENT_ID", "JABIZ_OIDC_LINE_CLIENT_ID"]
CALLBACK = "https://quizbuks.com/taker/login/oidc"


def ask(url, form=None, headers=None):
    data = urllib.parse.urlencode(form).encode() if form else None
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data, headers or {}), timeout=20) as answer:
            return answer.status, answer.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001 - reported, whatever it is
        return 0, type(e).__name__


def client(url, ident, secret):
    """A made-up code: a provider that knows the client complains about the code, else about the client."""
    code, text = ask(url, {"grant_type": "authorization_code", "code": "0", "redirect_uri": CALLBACK,
                           "client_id": ident, "client_secret": secret})
    error = re.search(r'"error"\s*:\s*"(\w+)"', text)
    error = error.group(1) if error else f"HTTP {code}"
    return "可用" if error == "invalid_grant" else f"不可用（{error}）"


def mail(env, to):
    host, port = env.get("SPRING_MAIL_HOST", ""), int(env.get("SPRING_MAIL_PORT") or 587)
    if not host:
        return "文件里没有发信服务器"
    message = EmailMessage()
    message["From"], message["To"] = env.get("JABIZ_MAIL_FROM") or env.get("SPRING_MAIL_USERNAME", ""), to
    message["Subject"] = "QuizBuks: test of the prepared mail settings"
    message.set_content("The mail settings in your prepared .env can send.\n")
    try:
        context = ssl.create_default_context()
        if port == 465:
            server = smtplib.SMTP_SSL(host, port, timeout=20, context=context)
        else:
            server = smtplib.SMTP(host, port, timeout=20)
            server.starttls(context=context)
        with server:
            server.login(env.get("SPRING_MAIL_USERNAME", ""), env.get("SPRING_MAIL_PASSWORD", ""))
            server.send_message(message)
        return "可用，测试信已发到您收警报的邮箱"
    except smtplib.SMTPResponseException as e:
        return f"不可用（{type(e).__name__} {e.smtp_code}）"
    except Exception as e:  # noqa: BLE001
        return f"不可用（{type(e).__name__}）"


def stripe(key):
    if not re.match(r"[sr]k_", key):
        return ["没有密钥"]
    headers = {"Authorization": "Basic " + base64.b64encode(f"{key}:".encode()).decode()}
    code, text = ask("https://api.stripe.com/v1/account", headers=headers)
    out = [f"密钥答复 HTTP {code}"]
    if code == 200:
        account = json.loads(text)
        yes = {True: "是", False: "否"}
        out[0] = (f"密钥可用；国家 {account.get('country')}，结算货币 {account.get('default_currency')}；可收款：{yes.get(account.get('charges_enabled'), '?')}；"
                  f"可提现：{yes.get(account.get('payouts_enabled'), '?')}")
    code, text = ask("https://api.stripe.com/v1/webhook_endpoints?limit=20", headers=headers)
    if code == 200:
        urls = [f"{e['url']}（{e['status']}，版本 {e.get('api_version')}，{len(e.get('enabled_events', []))} 种事件）" for e in json.loads(text)["data"]]
        out.append("通知地址：" + ("、".join(urls) or "还没有登记"))
    else:
        out.append(f"通知地址：密钥没有权限查看（HTTP {code}）")
    return out


def day(seconds):
    return datetime.datetime.fromtimestamp(seconds, datetime.timezone(datetime.timedelta(hours=9))).strftime("%Y-%m-%d")


def first_launch(files, sample):
    theirs = {}
    for name, (when, data) in files.items():
        if "/first-launch/" in name:
            theirs[name.split("/first-launch/", 1)[1]] = (when, data)
    if not theirs:
        print("  没有读到")
        return
    ours = {}
    for folder, _, names in os.walk(sample):
        for name in names:
            path = os.path.join(folder, name)
            with open(path, "rb") as f:
                ours[os.path.relpath(path, sample)] = f.read()
    same = 0
    for name in sorted(set(theirs) | set(ours)):
        if name not in ours:
            print(f"  只有您有：{name}（{day(theirs[name][0])}）")
        elif name not in theirs:
            print(f"  只有我们有：{name}")
        elif theirs[name][1] == ours[name]:
            same += 1
        elif re.search(r"\.(jpg|png)$", name):
            print(f"  图片不同：{name}（您的 {day(theirs[name][0])}）")
        else:
            a, b = (x.decode("utf-8", "replace").splitlines() for x in (ours[name], theirs[name][1]))
            diff = [d for d in difflib.ndiff(a, b) if d[:2] in ("+ ", "- ")]
            print(f"  不同：{name}（您的 {day(theirs[name][0])}；您独有 {sum(d[0] == '+' for d in diff)} 行，"
                  f"我们独有 {sum(d[0] == '-' for d in diff)} 行；您的还有 {theirs[name][1].decode('utf-8', 'replace').count('【')} 处【】空白）")
    print(f"  相同：{same} 个文件")


def main():
    ours_file, sample, backup = sys.argv[1:4]
    files = {}
    with tarfile.open(fileobj=io.BytesIO(sys.stdin.buffer.read())) as tar:
        for member in tar:
            if member.isfile() and not os.path.basename(member.name).startswith("._"):
                files[member.name] = (member.mtime, tar.extractfile(member).read())
    env_name = next((n for n in files if n.endswith("quizbuks/.env")), None)
    if not env_name:
        sys.exit("错误：没有读到您的 .env，什么都没有改")
    raw = read(files[env_name][1].decode("utf-8"))
    theirs = {n: bare(v) for n, v in raw.items() if usable(n, v) != "empty"}
    with open(ours_file, encoding="utf-8") as f:
        ours = {n: bare(v) for n, v in read(f.read()).items()}
    with open(backup, encoding="utf-8") as f:
        to = bare(read(f.read()).get("BACKUP_MAIL_TO", ""))

    print(f"== 您的 .env（最后修改 {day(files[env_name][0])}）")
    for name in OPEN:
        a, b = theirs.get(name, "（无）"), ours.get(name, "（无）")
        print(f"  {name}" + (f"：相同 {a}" if a == b else f"\n    您的：{a}\n    现在：{b}"))

    print("\n== 您的密钥能不能用")
    print("  发信：" + mail(theirs, to))
    code, _ = ask("https://api.anthropic.com/v1/models?limit=1",
                  headers={"x-api-key": theirs.get("ANTHROPIC_API_KEY", ""), "anthropic-version": "2023-06-01"})
    print("  Anthropic：" + ("可用" if code == 200 else f"不可用（HTTP {code}）"))
    for label, url in (("GOOGLE", "https://oauth2.googleapis.com/token"), ("LINE", "https://api.line.me/oauth2/v2.1/token")):
        ident, secret = (theirs.get(f"JABIZ_OIDC_{label}_CLIENT_{x}", "") for x in ("ID", "SECRET"))
        print(f"  {label} 登录：" + (client(url, ident, secret) if ident and secret else "没有填全"))
    for line in stripe(theirs.get("STRIPE_API_KEY", "")):
        print("  Stripe：" + line)

    print("\n== 您的首发内容（和现在用的比）")
    first_launch(files, sample)

    site = next((n for n in files if n.endswith("quizbuks-prod.caddy")), None)
    print("\n== 您的 quizbuks-prod.caddy" + (f"（最后修改 {day(files[site][0])}）" if site else "：没有读到"))
    if site:
        for line in files[site][1].decode("utf-8", "replace").splitlines()[:60]:
            print("  " + ("（这一行不显示）" if re.search(r"(?i)auth|secret|token|password|key", line) else line))
    print("\nOK：只查看，什么都没有改")


if __name__ == "__main__":
    main()
