#!/usr/bin/env python3
"""Make small copies of the map shapes for the browser, without changing a single point.

Run:  python3 scripts/pack_geo.py
Reads data/geo/states.json, routes.json and metro.json and writes data/geo/pack/<name>.json: the same
GeoJSON, but with every line as one flat list of whole numbers, [x, y, dx, dy, dx, dy ...], where each
point is the step from the one before, times "pack" (e.g. 1000 for three decimals). That compresses to
well under half the size. shapes() in assets/js/data.js turns it back; if the packs are missing it reads
the plain files. The deploy workflow runs this; the packs are not kept in git.
"""
import json
from pathlib import Path

GEO = Path(__file__).resolve().parent.parent / "data" / "geo"
NAMES = ["states", "routes", "metro"]


def decimals(c):
    """The most decimals any coordinate in the list uses, so the pack keeps them all."""
    return len(repr(c).partition(".")[2]) if isinstance(c, (int, float)) else max(map(decimals, c))


def pack(c, k):
    if not isinstance(c[0][0], (int, float)):
        return [pack(x, k) for x in c]
    out, px, py = [], 0, 0
    for x, y in c:
        a, b = round(x * k), round(y * k)
        out += [a - px, b - py]
        px, py = a, b
    return out


def main():
    (GEO / "pack").mkdir(exist_ok=True)
    for name in NAMES:
        src = GEO / f"{name}.json"
        if not src.exists():
            continue
        g = json.loads(src.read_text(encoding="utf-8"))
        shapes = [f["geometry"] for f in g["features"] if f["geometry"]["type"] != "Point"]
        k = 10 ** max(decimals(s["coordinates"]) for s in shapes)
        for s in shapes:
            s["coordinates"] = pack(s["coordinates"], k)
        out = GEO / "pack" / f"{name}.json"
        out.write_text(json.dumps({"pack": k, **g}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"{name}: {src.stat().st_size // 1024} KB to {out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
