# The mark and the app icons (2026-12-14, the requester: 「quizbuks的logo更换成这一套。」 and then 「最后决定，用这个。」):
# the three-colour checkmark logo set in checkmark-logo/ (its README: the lower field is knowledge #264653, the upper
# achievement #33B977, the check learning #E9C46A; do not recolour, stretch or rotate; on dark backgrounds use
# logo-white; at least 16 px). Every file here is that set's own artwork, its paths copied as they are, never redrawn:
# - icon-master.svg   ← svg/logo-primary.svg (the rounded square in three colours; the set's android-chrome)
# - icon-maskable.svg ← svg/app-icon-maskable.svg (full bleed, the check inside the safe zone)
# - icon-store.svg    ← svg/app-icon.svg (full bleed and opaque; the OS rounds the corners)
# - ../mark.svg       ← svg/logo-tight.svg (the square without padding), each of its three paths painted with a brand
#   token: brand.css and site.css give the set's colours in the light appearance and, in the dark, white fields with
#   the check left transparent, which is logo-white (its one path is the two fields' paths together).
import re

SET = "checkmark-logo/svg"
# The tokens of the mark's paths, by the colour the set gives each.
TOKENS = {"#264653": "--qb-mark-knowledge", "#33B977": "--qb-mark-achievement", "#E9C46A": "--qb-mark-learning"}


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
paths = re.findall(r'<path fill="(#[0-9A-Fa-f]{6})" d="([^"]+)"/>', tight)
assert sorted(colour for colour, _ in paths) == sorted(TOKENS), paths
# The white version is the two fields: the check is what is left out of it.
white = re.search(r' d="([^"]+)"', read("logo-white")).group(1)
fields = dict((colour, d) for colour, d in paths)
assert white == fields["#33B977"] + fields["#264653"], "logo-white is not the set's two fields"
open("../mark.svg", "w").write(
    f'<svg viewBox="{view_box}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">\n'
    + "".join(f'  <path fill="var({TOKENS[colour]})" d="{d}"/>\n' for colour, d in paths)
    + "</svg>\n")
