#!/usr/bin/env python3
"""Hides Facebook's sign-in button on this server, or shows it again (setup-app.sh facebook off|on).

  owner_facebook.py off|on <server's .env> <new .env>

Hidden while Meta has not let the app be published: others than its administrators could not sign in. A list of
providers in SPRING_APPLICATION_JSON takes the place of the active profile's whole list, so the .env gets that profile's
list without Facebook (sign-in-without-facebook.json, which tools/quizbuks/test/setup-app.test.sh compares with the
profiles); taking it out again shows Facebook. It names the settings with the secrets, not their values.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from owner_settings import bare, read  # noqa: E402

NAME = "SPRING_APPLICATION_JSON"
LISTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sign-in-without-facebook.json")


def own_list(settings):
    """The settings' SPRING_APPLICATION_JSON and whether it has a list of providers."""
    tree = json.loads(bare(settings.get(NAME, "")) or "{}")
    return tree, "providers" in tree.get("jabiz", {}).get("security", {}).get("oidc", {})


def show(settings, hidden):
    """Changes the settings: Facebook hidden or shown, for the profile they name. The rest of the JSON is kept."""
    tree, _ = own_list(settings)
    at = [tree]
    for part in ("jabiz", "security", "oidc"):
        at.append(at[-1].setdefault(part, {}))
    at[-1].pop("providers", None)
    if hidden:
        profiles = re.split(r"[,\s]+", bare(settings.get("SPRING_PROFILES_ACTIVE", "")))
        profile = next((p for p in ("apple", "social") if p in profiles), None)
        if profile is None:
            sys.exit("错误：正式站没有开着 Facebook 登录，什么都没有改")
        with open(LISTS, encoding="utf-8") as f:
            at[-1]["providers"] = json.load(f)[profile]
    for parent, part in zip(at[-2::-1], ("oidc", "security", "jabiz")):
        if not parent[part]:
            del parent[part]
    settings.pop(NAME, None)
    if tree:
        # Single quotes: compose leaves the ${…} and the \\u escapes to the application. Escapes, since Java reads a
        # variable's other characters by the container's locale.
        settings[NAME] = "'" + json.dumps(tree, separators=(",", ":")) + "'"


def main():
    action, env, new = sys.argv[1:4]
    with open(env, encoding="utf-8") as f:
        settings = read(f.read())
    show(settings, action == "off")
    with open(new, "w", encoding="utf-8") as out:
        out.write("# The server's settings (setup-app.sh facebook).\n")
        for name, value in settings.items():
            out.write(f"{name}={value}\n")


if __name__ == "__main__":
    main()
