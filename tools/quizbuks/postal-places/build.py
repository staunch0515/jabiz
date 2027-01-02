#!/usr/bin/env python3
"""The cities of each postal code, for the profile (README.md): build.py us <relationship file> <out> | jp <posuto database> <out>."""
import csv
import json
import re
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

# An area's part in a city under this share is the two outlines not meeting exactly.
LEAST_SHARE = 0.01

# What the Census Bureau writes after a place's name, and the names people write otherwise.
US_KIND = re.compile(r"( (city and borough|metropolitan government|metro government|consolidated government|unified government"
                     r"|urban county|city|town|village|borough|municipality|corporation|CDP|comunidad|zona urbana))?( \(balance\))?$")
US_NAMES = {"Urban Honolulu": "Honolulu", "Nashville-Davidson": "Nashville", "Louisville/Jefferson County": "Louisville",
            "Lexington-Fayette": "Lexington", "Boise City": "Boise", "San Buenaventura (Ventura)": "Ventura",
            "Athens-Clarke County": "Athens", "Augusta-Richmond County": "Augusta", "Macon-Bibb County": "Macon"}


def us(source):
    parts = defaultdict(list)
    with open(source, encoding="utf-8-sig") as rows:
        for row in csv.DictReader(rows, delimiter="|"):
            code, place = row["GEOID_ZCTA5_20"], row["NAMELSAD_PLACE_20"]
            land = int(row["AREALAND_ZCTA5_20"] or 0)
            share = int(row["AREALAND_PART"]) / land if land else 1
            if code and place and share >= LEAST_SHARE:
                name = US_KIND.sub("", place)
                parts[code].append((-share, US_NAMES.get(name, name)))
    return {code: [name for _, name in sorted(places)] for code, places in parts.items()}


def jp_city(prefecture, city):
    """A city as people write it: Tokyo's wards are Tokyo, a designated city's ward its city, a county is left out."""
    if prefecture == "東京都" and city.endswith("区"):
        return "東京"
    if ward := re.match(r"(.+?市)[^市]+区$", city):
        city = ward[1]
    city = re.sub(r"^.{1,4}?郡(?=.+[町村]$)", "", city)
    return city[:-1] if city.endswith("市") else city


def jp(source):
    places = {}
    for code, data in sqlite3.connect(f"file:{source}?mode=ro", uri=True).execute("select code, data from postal_data"):
        entry = json.loads(data)
        names = [jp_city(each["prefecture"], each["city"]) for each in [entry, *entry["alternates"]]]
        places[code] = list(dict.fromkeys(names))
    return places


def shortest(codes):
    """The same answers by the shortest beginnings: when all codes that begin so have the same cities, one entry."""
    out = {}

    def walk(start, under):
        answers = {tuple(codes[code]) for code in under}
        if len(answers) == 1:
            out[start] = list(answers.pop())
            return
        groups = defaultdict(list)
        for code in under:
            groups[code[:len(start) + 1]].append(code)
        for begin, group in sorted(groups.items()):
            walk(begin, group)

    files = defaultdict(list)
    for code in codes:
        files[code[:2]].append(code)
    for begin, under in sorted(files.items()):
        walk(begin, under)
    return out


def main():
    country, source, out = sys.argv[1:]
    entries = shortest({"us": us, "jp": jp}[country](source))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(entries, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


main()
