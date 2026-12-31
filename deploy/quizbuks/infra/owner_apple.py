#!/usr/bin/env python3
"""Sign in with Apple's settings for the server's .env (setup-app.sh apple): the key file Apple gives once, on standard input.

  owner_apple.py <server's .env> <new .env> <team ID> <key ID> <Services ID> <domain> < AuthKey_….p8

Asks Apple first whether it knows the key and the Services ID, as the application will sign in with them. Then writes the
five settings and the Spring profile "apple" in place of "social", which it includes. Never prints the key.
"""
import base64
import json
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from owner_facebook import own_list, show  # noqa: E402
from owner_look import ask  # noqa: E402
from owner_settings import bare, read  # noqa: E402

APPLE = "https://appleid.apple.com"
API = os.environ.get("APPLE_API_FOR_TESTS", APPLE)


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def client_secret(pem, team, key, services):
    """The client secret Apple asks for: a JWT signed with the key (ES256)."""
    now = int(time.time())
    text = ".".join(b64(json.dumps(part).encode()) for part in (
        {"alg": "ES256", "kid": key}, {"iss": team, "iat": now, "exp": now + 300, "aud": APPLE, "sub": services}))
    with tempfile.NamedTemporaryFile("w") as f:  # readable by its owner only
        f.write(pem)
        f.flush()
        kind = subprocess.run(["openssl", "pkey", "-in", f.name, "-noout", "-text_pub"], capture_output=True, text=True)
        if kind.returncode or "prime256v1" not in kind.stdout:
            sys.exit("错误：这不是 Apple 的 .p8 密钥文件，什么都没有改")
        der = subprocess.run(["openssl", "dgst", "-sha256", "-sign", f.name], input=text.encode(), capture_output=True,
                             check=True).stdout
    # DER: 30 len, 02 len r, 02 len s; the JWT wants r and s as 32 bytes each.
    r_end = 4 + der[3]
    r, s = der[4:r_end], der[r_end + 2:]
    return text + "." + b64(b"".join(int.from_bytes(n, "big").to_bytes(32, "big") for n in (r, s)))


def main():
    env, new, team, key, services, domain = sys.argv[1:7]
    pem = sys.stdin.read().replace("\r", "").strip() + "\n"
    if not pem.startswith("-----BEGIN PRIVATE KEY-----"):
        sys.exit("错误：没有读到 .p8 文件（文件的位置写错了？），什么都没有改")
    form_post = f"https://{domain}/api/auth/oidc/apple/form-post"
    # A made-up code: Apple complains about the code when it knows the client, else about the client. The code must look
    # like one of Apple's: one that does not ("0") is refused as invalid_grant before the client is looked at.
    status, text = ask(API + "/auth/token", {
        "grant_type": "authorization_code", "code": f"c{secrets.token_hex(16)}.0.mrtz.{secrets.token_urlsafe(16)}",
        "redirect_uri": form_post, "client_id": services,
        "client_secret": client_secret(pem, team, key, services)})
    error = re.search(r'"error"\s*:\s*"(\w+)"', text)
    error = error.group(1) if error else f"HTTP {status}" if status else "连不上 Apple"
    if error != "invalid_grant":
        sys.exit(f"错误：Apple 不接受这组密钥与编号（{error}），什么都没有改")
    print("Apple 认得这把密钥和登录编号")

    ours = read(open(env, encoding="utf-8").read())
    profiles = [p for p in re.split(r"[,\s]+", bare(ours.get("SPRING_PROFILES_ACTIVE", ""))) if p]
    if "social" not in profiles and "apple" not in profiles:
        sys.exit("错误：正式站没有开着 Google、Facebook、LINE 登录，什么都没有改")
    ours.update({
        "SPRING_PROFILES_ACTIVE": ",".join(dict.fromkeys("apple" if p == "social" else p for p in profiles)),
        "JABIZ_OIDC_APPLE_CLIENT_ID": services, "JABIZ_OIDC_APPLE_TEAM_ID": team, "JABIZ_OIDC_APPLE_KEY_ID": key,
        "JABIZ_OIDC_APPLE_PRIVATE_KEY": "".join(pem.split("\n")[1:-2]), "QB_OIDC_APPLE_FORM_POST": form_post})
    if own_list(ours)[1]:  # Facebook stays hidden, now in the list with Apple
        show(ours, True)
    with open(new, "w", encoding="utf-8") as out:
        out.write("# The server's settings with Sign in with Apple (setup-app.sh apple).\n")
        for name, value in ours.items():
            out.write(f"{name}={value}\n")


if __name__ == "__main__":
    main()
