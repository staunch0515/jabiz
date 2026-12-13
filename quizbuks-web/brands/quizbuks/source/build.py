# The mark and the app icons (2026-12-14, the requester: 「quizbuks的logo更换成这一套。」): the checkmark logo set in
# checkmark-logo/ (its README: do not recolour, stretch or rotate; white on dark backgrounds; at least 16 px). Every
# file here is that set's own artwork, its paths copied as they are, never redrawn:
# - icon-master.svg  ← svg/logo-primary.svg (the green rounded square, the check knocked out; the set's android-chrome)
# - icon-maskable.svg ← svg/app-icon-maskable.svg (full bleed, the check inside the 80 % safe zone)
# - icon-store.svg   ← svg/app-icon.svg (full bleed and opaque; the OS rounds the corners)
# - ../mark.svg       ← svg/logo-tight.svg's frame (the square without padding), painted with the brand token --qb-mark:
#   brand.css gives #2B5E4A in the light appearance and white in the dark, as the README asks.
import re

SET = "checkmark-logo/svg"


def read(name):
    return open(f"{SET}/{name}.svg").read()


def without_title(svg):
    # The set's files are role="img" with a title; the icons are rendered to PNGs and the page's mark is decorative.
    svg = re.sub(r"<title>.*?</title>", "", svg)
    return re.sub(r' role="img" aria-label="[^"]*"', "", svg).strip() + "\n"


open("icon-master.svg", "w").write(without_title(read("logo-primary")))
open("icon-maskable.svg", "w").write(without_title(read("app-icon-maskable")))
open("icon-store.svg", "w").write(without_title(read("app-icon")))

tight = read("logo-tight")
view_box = re.search(r'viewBox="([^"]+)"', tight).group(1)
(path,) = re.findall(r'<path fill="#2B5E4A" d="([^"]+)"/>', tight)
open("../mark.svg", "w").write(
    f'<svg viewBox="{view_box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">\n'
    f'  <path fill="var(--qb-mark)" d="{path}"/>\n</svg>\n')
