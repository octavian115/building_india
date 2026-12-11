#!/usr/bin/env python3
"""Optional: replace approximate routes with real alignments from OpenStreetMap.

For each project in data/projects.json that has an "osm_relation" id (the number
in https://www.openstreetmap.org/relation/<id>), download the route's geometry
from the Overpass API, simplify it and save it as data/geo/routes/<project id>.json
(a GeoJSON LineString/MultiLineString). The site can then draw these instead of the
straight lines between named towns.

Run:  python3 scripts/fetch_osm_routes.py [project_id ...]
OSM data is (c) OpenStreetMap contributors, ODbL. Credit it on the map if you use it.
"""
import json, sys, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "geo" / "routes"
OVERPASS = "https://overpass-api.de/api/interpreter"
TOL = 0.002  # degrees, about 200 m


def simplify(pts, tol=TOL):
    """Douglas-Peucker line simplification."""
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    n = (dx * dx + dy * dy) ** 0.5 or 1e-12
    far, idx = 0, 0
    for i in range(1, len(pts) - 1):
        d = abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / n
        if d > far:
            far, idx = d, i
    if far <= tol:
        return [pts[0], pts[-1]]
    return simplify(pts[: idx + 1], tol)[:-1] + simplify(pts[idx:], tol)


def fetch(rel):
    q = f"[out:json][timeout:120];relation({int(rel)});way(r);out geom;"
    data = urllib.parse.urlencode({"data": q}).encode()
    req = urllib.request.Request(OVERPASS, data=data, headers={"User-Agent": "building-india-route-refresh"})
    with urllib.request.urlopen(req, timeout=180) as r:
        js = json.load(r)
    lines = []
    for el in js.get("elements", []):
        g = el.get("geometry")
        if g:
            lines.append(simplify([[round(p["lon"], 4), round(p["lat"], 4)] for p in g]))
    return {"type": "Feature", "properties": {"osm_relation": rel},
            "geometry": {"type": "MultiLineString", "coordinates": lines}}


def main():
    want = set(sys.argv[1:])
    projects = json.loads((ROOT / "data" / "projects.json").read_text(encoding="utf-8"))["projects"]
    OUT.mkdir(parents=True, exist_ok=True)
    todo = [p for p in projects if p.get("osm_relation") and (not want or p["id"] in want)]
    if not todo:
        print("No project has an osm_relation yet. Add one in projects.json, e.g. \"osm_relation\": 1234567")
    for p in todo:
        f = fetch(p["osm_relation"])
        (OUT / f"{p['id']}.json").write_text(json.dumps(f, separators=(",", ":")), encoding="utf-8")
        print(f"{p['id']}: {sum(len(l) for l in f['geometry']['coordinates'])} points")
        time.sleep(5)  # be polite to the public Overpass server


if __name__ == "__main__":
    main()
