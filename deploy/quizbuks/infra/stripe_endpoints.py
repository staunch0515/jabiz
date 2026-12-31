#!/usr/bin/env python3
"""Registers production's two webhook endpoints at Stripe and writes their signing secrets into a settings file.

  stripe_endpoints.py <settings file> <domain>

Stripe gives an endpoint's secret only when it is made, so endpoints this script made before are made again; one made by
hand for the same address stops it (its secret is known to whoever made it). Never prints a secret.
Which events and version: deploy/quizbuks/README.md; the application's list is inbound-webhooks in application.yml.
"""
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from owner_settings import bare, read  # noqa: E402

API = os.environ.get("STRIPE_API_FOR_TESTS", "https://api.stripe.com")
MARK = "quizbuks-setup"
VERSION = "2025-03-31.basil"
ENDPOINTS = [
    ("STRIPE_WEBHOOK_SECRET", "/api/inbound/stripe", False,
     ["checkout.session.completed", "checkout.session.expired", "charge.refunded", "charge.dispute.created",
      "charge.dispute.closed", "transfer.reversed", "payout.paid", "payout.failed"]),
    ("STRIPE_CONNECT_WEBHOOK_SECRET", "/api/inbound/stripe-connect", True,
     ["account.updated", "account.application.deauthorized"])]


def call(key, method, path, form=None):
    request = urllib.request.Request(API + path, urllib.parse.urlencode(form).encode() if form else None, method=method)
    request.add_header("Authorization", "Basic " + base64.b64encode(f"{key}:".encode()).decode())
    try:
        with urllib.request.urlopen(request, timeout=30) as answer:
            return json.load(answer)
    except urllib.error.HTTPError as e:
        try:
            message = json.load(e)["error"].get("message", "")
        except (ValueError, KeyError):
            message = ""
        # Stripe's messages quote a refused key, masked; not shown all the same.
        sys.exit(f"错误：Stripe 拒绝了（HTTP {e.code}）：{re.sub(r'[srpw][a-z]*_[A-Za-z0-9_*]+', '…', message)}")
    except OSError as e:
        sys.exit(f"错误：连不上 Stripe（{type(e).__name__}）")


def main():
    path, domain = sys.argv[1:3]
    with open(path, encoding="utf-8") as f:
        text = f.read()
    key = bare(read(text).get("STRIPE_API_KEY", ""))
    if not re.match(r"[sr]k_live_", key):
        sys.exit("错误：不是 Stripe 的正式密钥")
    there = call(key, "GET", "/v1/webhook_endpoints?limit=100")["data"]
    for _, address, _, _ in ENDPOINTS:
        for endpoint in there:
            if endpoint["url"] == f"https://{domain}{address}" and endpoint.get("metadata", {}).get("made_by") != MARK:
                sys.exit(f"错误：Stripe 里已有手动登记的 {endpoint['url']}，没有改动它")
    for name, address, connect, events in ENDPOINTS:
        url = f"https://{domain}{address}"
        form = [("url", url), ("api_version", VERSION), ("connect", "true" if connect else "false"),
                ("metadata[made_by]", MARK)] + [("enabled_events[]", e) for e in events]
        made = call(key, "POST", "/v1/webhook_endpoints", form)
        for old in there:
            if old["url"] == url:
                call(key, "DELETE", "/v1/webhook_endpoints/" + old["id"])
        text = re.sub(rf"(?m)^{name}=.*\n?", "", text)
        text = text.rstrip("\n") + f"\n{name}={made['secret']}\n"
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        print(f"  已在 Stripe 登记 {url}（{len(events)} 种事件）")


main()
