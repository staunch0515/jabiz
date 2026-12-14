# The mark and the app icons (2026-12-14, the requester: 「logo全部更新成这一套。这套的颜色和现在页面的样式是一致的。」):
# the gradient checkmark logo set in quizbuks-logo/ (its README: a tile from dark green #2F7355 at lower left to light
# green #7BDCA9 at upper right, the lower field shaded with #123F2C at 38 %, a white check from edge to edge; do not
# recolour, stretch, rotate or add effects; at least 16 px). Every file here is that set's own artwork, its paths
# copied as they are, never redrawn:
# - icon-master.svg   ← svg/logo-primary.svg (the rounded tile on the 512 grid; the set's android-chrome)
# - icon-maskable.svg ← svg/app-icon-maskable.svg (full bleed, the check inside the safe zone)
# - icon-store.svg    ← svg/app-icon.svg (full bleed and opaque; the OS rounds the corners)
# - ../mark.svg       ← svg/logo-tight.svg (the tile without padding), each of its colours a brand token
#   (brand.css and site.css give the set's colours) and its gradient's id one that pages make unique per copy
#   (brands/brand.mjs uniqueMarkIds), since a page shows the mark more than once.
import re

SET = "quizbuks-logo/svg"
# The mark's tokens, by the colour the set gives each.
TOKENS = {"#2F7355": "--qb-mark-from", "#7BDCA9": "--qb-mark-to", "#123F2C": "--qb-mark-shade",
          "#FFFFFF": "--qb-mark-check"}
GRADIENT_ID = "qb-mark-gradient"


def read(name):
    return open(f"{SET}/{name}.svg").read()


def without_title(svg):
    # The set's files are role="img" with a title; the icons are rendered to PNGs and the page's mark is decorative.
    svg = re.sub(r"<title>.*?</title>", "", svg)
    return re.sub(r' role="img" aria-label="[^"]*"', "", svg).strip() + "\n"


open("icon-master.svg", "w").write(without_title(read("logo-primary")))
open("icon-maskable.svg", "w").write(without_title(read("app-icon-maskable")))
open("icon-store.svg", "w").write(without_title(read("app-icon")))

tight = without_title(read("logo-tight"))
colours = set(re.findall(r'(?:stop-color|fill)="(#[0-9A-Fa-f]{6})"', tight))
assert colours == set(TOKENS), colours
# The primary logo and the tight one are the same artwork, the tight one without the padding.
assert re.sub(r'viewBox="[^"]+"', "", tight) == re.sub(r'viewBox="[^"]+"', "", without_title(read("logo-primary"))), \
    "logo-tight is not logo-primary without its padding"
mark = tight.replace('id="g"', f'id="{GRADIENT_ID}"').replace("url(#g)", f"url(#{GRADIENT_ID})")
mark = re.sub(r'stop-color="(#[0-9A-Fa-f]{6})"', lambda m: f'stop-color="var({TOKENS[m.group(1)]})"', mark)
mark = re.sub(r'fill="(#[0-9A-Fa-f]{6})"', lambda m: f'fill="var({TOKENS[m.group(1)]})"', mark)
mark = mark.replace("<svg ", '<svg aria-hidden="true" focusable="false" ', 1)
assert "#" not in re.sub(r"url\(#" + GRADIENT_ID + r"\)", "", mark), mark
open("../mark.svg", "w").write(mark)
