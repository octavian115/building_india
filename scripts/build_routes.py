#!/usr/bin/env python3
"""Draw expressways with their real shapes from OpenStreetMap.

Input: a filtered OSM file of India's big roads (see .github/workflows/routes.yml, which
cuts it from Geofabrik's India extract with `osmium tags-filter`).
Rules: scripts/routes_config.json says, for each expressway, which OSM road names and
numbers belong to it. Only roads near the project's own towns (data/projects.json) count.

Status of each piece comes from OSM: a built road is "b", highway=construction is "u",
highway=proposed is "p". It is capped by the project's own status in projects.json, so a
road OSM shows as open is never drawn open for a project we list as only under construction.
Where OSM has nothing near a stretch between two of the project's towns, that stretch is
drawn as a straight line and flagged approximate ("a": 1).

Output: data/geo/routes.json (GeoJSON, one MultiLineString per project, status and
approximate flag; "pt": 1 marks a stretch our data calls partly open) and routes-report.md (what matched, for checking).

Run:  python3 scripts/build_routes.py roads.osm.pbf
Needs: pip install osmium shapely
OSM data © OpenStreetMap contributors, ODbL.
"""
import json, math, re, sys
from collections import defaultdict
from pathlib import Path

import osmium
from shapely.geometry import LineString, MultiLineString, Point
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "geo" / "routes.json"
REPORT = Path("routes-report.md")
NAME_KEYS = ("name", "name:en", "official_name", "alt_name", "old_name", "short_name")
KEEP = NAME_KEYS + ("ref", "nat_ref", "highway", "construction", "proposed", "oneway")
BIG = {"motorway", "trunk"}
RANK = {"p": 0, "u": 1, "b": 2}
SIMPLIFY = 0.00025  # degrees, about 25 m
LAT0 = 22.0
KX = 111.32 * math.cos(math.radians(LAT0))  # km per degree of longitude in our flat projection
KY = 110.57


def xy(lon, lat):
    return (lon * KX, lat * KY)


def lonlat(x, y):
    return (round(x / KX, 5), round(y / KY, 5))


def load(path):
    rels, ways = {}, {}
    for o in osmium.FileProcessor(path).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY | osmium.osm.RELATION)):
        if o.is_relation():
            if o.tags.get("route") == "road":
                names = [o.tags[k] for k in NAME_KEYS if k in o.tags]
                rels[o.id] = (names, o.tags.get("ref", ""), [m.ref for m in o.members if m.type == "w"])
            continue
        pts = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
        if len(pts) < 2:
            continue
        ways[o.id] = ({k: o.tags[k] for k in KEEP if k in o.tags}, pts)
    return ways, rels


def kind(t):
    """Our status for an OSM road, or None if it is not a road we draw."""
    hw = t.get("highway", "")
    if hw.endswith("_link"):
        return None
    if hw == "construction":
        c = t.get("construction", "")
        return None if c.endswith("_link") or c in ("service", "path", "footway", "track", "residential", "unclassified", "tertiary") else "u"
    if hw == "proposed":
        c = t.get("proposed", "")
        return None if c.endswith("_link") or c in ("service", "path", "footway", "track", "residential", "unclassified", "tertiary") else "p"
    if hw in BIG or hw in ("primary", "secondary"):
        return "b"
    return None


def refs_of(t):
    out = set()
    for k in ("ref", "nat_ref"):
        for r in re.split(r"[;,]", t.get(k, "")):
            if r.strip():
                out.add(r.strip())
    return out


def main(pbf):
    cfg = json.loads((ROOT / "scripts" / "routes_config.json").read_text(encoding="utf-8"))
    places = json.loads((ROOT / "data" / "places.json").read_text(encoding="utf-8"))["places"]
    projects = [p for p in json.loads((ROOT / "data" / "projects.json").read_text(encoding="utf-8"))["projects"] if p["category"] == "ex"]
    ways, rels = load(pbf)
    print(f"{len(ways)} roads, {len(rels)} road routes in {pbf}")

    rel_names = defaultdict(list)  # way id -> names of the road routes it belongs to
    for names, _ref, members in rels.values():
        for w in members:
            rel_names[w].extend(names)

    ids, geoms, kinds = [], [], []
    for wid, (t, pts) in ways.items():
        k = kind(t)
        if k:
            ids.append(wid)
            geoms.append(LineString([xy(*p) for p in pts]))
            kinds.append(k)
    tree = STRtree(geoms)

    # endpoints index, to grow along unnamed roads under construction
    ends = defaultdict(set)
    def cell(c):
        return (round(c[0] / 0.05), round(c[1] / 0.05))  # 50 m cells
    for i, g in enumerate(geoms):
        for c in (g.coords[0], g.coords[-1]):
            ends[cell(c)].add(i)

    def touching(i):
        g = geoms[i]
        out = set()
        for c in (g.coords[0], g.coords[-1]):
            cx, cy = cell(c)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    out |= ends.get((cx + dx, cy + dy), set())
        # unnamed pieces also join in the middle of a road (a T-junction)
        return out

    def unnamed(i, open_too=False):
        t = ways[ids[i]][0]
        if open_too and kinds[i] == "b":  # finished pieces of a road OSM has not named yet
            return t.get("highway") == "motorway" and not refs_of(t) and not any(k in t for k in NAME_KEYS)
        return not any(k in t for k in NAME_KEYS) and kinds[i] in ("u", "p") and t.get(t.get("highway"), "") in ("motorway", "trunk", "primary", "")

    features, report = [], []
    for pj in projects:
        pid, c = pj["id"], cfg.get(pj["id"])
        cap = max((s["status"] for s in pj["segments"]), key=RANK.get)
        hops = []  # (status, LineString) for each pair of consecutive towns
        for s in pj["segments"]:
            pts = [xy(places[k]["lon"], places[k]["lat"]) for k in s["via"]]
            for a, b in zip(pts, pts[1:]):
                hops.append((s["status"], LineString([a, b])))
        half = {j for j, sg in enumerate(sg for s in pj["segments"] for sg in [s] * (len(s["via"]) - 1)) if sg.get("partial")}  # hops partly open to traffic
        straight = unary_union([h for _, h in hops])
        matched = {}
        if c:
            buf = straight.buffer(c.get("buffer_km", 35))
            pats = [re.compile(x, re.I) for x in c.get("names", [])]
            want_refs = set(c.get("refs", []))
            for i in tree.query(buf, predicate="intersects"):
                t = ways[ids[i]][0]
                names = [t[k] for k in NAME_KEYS if k in t] + rel_names.get(ids[i], [])
                hit = any(p.search(n) for p in pats for n in names) or bool(want_refs & refs_of(t))
                if hit and c.get("highways") and t.get("highway") not in c["highways"] and kinds[i] == "b":
                    continue  # e.g. only the motorway-tagged road, not an older road with the same number
                if hit and (kinds[i] != "b" or t.get("highway") in BIG):
                    matched[i] = kinds[i]
            if c.get("seed_km"):
                for i in tree.query(straight.buffer(c["seed_km"]), predicate="intersects"):
                    if unnamed(i):
                        matched[i] = kinds[i]
            if c.get("grow"):
                todo = list(matched)
                while todo:
                    i = todo.pop()
                    for j in touching(i):
                        if j not in matched and unnamed(j, c.get("grow_open")) and geoms[j].intersects(buf):
                            matched[j] = kinds[j]
                            todo.append(j)

        if c and c.get("bbox"):  # leave out another road that joins this one
            w, s, e, n = c["bbox"]
            (x0, y0), (x1, y1) = xy(w, s), xy(e, n)
            matched = {i: k for i, k in matched.items() if x0 <= geoms[i].centroid.x <= x1 and y0 <= geoms[i].centroid.y <= y1}

        # status per piece, capped by our own data for the project
        by_status = defaultdict(list)
        partly = []  # pieces being built that already carry some traffic
        km = defaultdict(float)
        for i, k in matched.items():
            # by_segment: cap each piece by the status of the nearest stretch, so a road that OSM
            # shows open is still drawn as being built where our own data says it isn't open yet
            near_cap = min(hops, key=lambda h: h[1].distance(geoms[i].centroid))[0] if c and (c.get("by_segment") or c.get("our_status")) else cap
            # our_status: the road has just opened and OSM has not caught up, so our status wins
            k = near_cap if c and c.get("our_status") else min(k, near_cap, key=RANK.get)
            by_status[k].append(geoms[i])
            if half and k == "u" and min(range(len(hops)), key=lambda j: hops[j][1].distance(geoms[i].centroid)) in half:
                partly.append(geoms[i])
            one = ways[ids[i]][0].get("oneway") in ("yes", "1")
            km[k] += geoms[i].length * (0.5 if one else 1)  # count a divided road once

        # stretches OSM does not cover: straight lines, flagged approximate
        osm_all = unary_union([g for gs in by_status.values() for g in gs]) if matched else None
        approx = defaultdict(list)
        for st, h in hops:
            # covered if OSM has at least 60% of the stretch's length close by
            tol = max(5.0, 0.35 * h.length)
            # by_segment: a planned stretch is only covered by a planned road, not by the built road it joins
            osm = osm_all
            if c and c.get("by_segment") and st == "p":
                osm = unary_union(by_status["p"]) if by_status.get("p") else None
            # our_status: the open part must not hide a stretch that is still being built
            if c and c.get("our_status"):
                osm = unary_union(by_status[st]) if by_status.get(st) else None
            near = osm.intersection(h.buffer(tol)).length if osm is not None else 0
            one_way = 0.5 if near > 1.5 * h.length else 1  # divided roads are drawn twice
            if near * one_way < 0.6 * h.length:
                approx[st].append(h)

        for st in "bup":
            real = by_status.get(st)
            if st == "u" and partly:
                real = [g for g in real if not any(g is q for q in partly)]
            for flag, gs, pt in ((0, real, 0), (0, partly if st == "u" else None, 1), (1, approx.get(st), 0)):
                if not gs:
                    continue
                u = unary_union(gs)
                merged = linemerge(u) if u.geom_type == "MultiLineString" else u
                parts = list(merged.geoms) if hasattr(merged, "geoms") else [merged]
                if pt:  # one carriageway only: two side by side would fill each other's green gaps with orange
                    kept = []
                    for ln in sorted(parts, key=lambda g: -g.length):
                        if not kept or ln.difference(unary_union(kept).buffer(0.2)).length > 0.2 * ln.length:
                            kept.append(ln)
                    parts = kept
                lines = []
                for ln in parts:
                    ln = ln.simplify(SIMPLIFY * KY)
                    co = [lonlat(*p) for p in ln.coords]
                    co = [p for j, p in enumerate(co) if j == 0 or p != co[j - 1]]
                    if len(co) >= 2:
                        lines.append(co)
                if lines:
                    features.append({"type": "Feature", "properties": {"id": pid, "s": st, "a": flag, **({"pt": 1} if pt else {})},
                                     "geometry": {"type": "MultiLineString", "coordinates": lines}})
        nap = sum(len(v) for v in approx.values())
        report.append((pid, pj["name"], pj.get("length_km"), pj.get("open_km"), dict(km), nap, len(hops), bool(c)))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = {"type": "FeatureCollection",
           "_about": "Expressway shapes from OpenStreetMap (© OpenStreetMap contributors, ODbL), made by scripts/build_routes.py. s: b built, u under construction, p proposed. a: 1 = straight line between towns, not yet mapped in OSM. pt: 1 = still under construction but partly open to traffic.",
           "features": features}
    OUT.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {OUT} ({OUT.stat().st_size / 1e6:.2f} MB, {len(features)} features)")

    lines = ["# Expressway routes from OpenStreetMap", "",
             "km are OSM lengths (divided roads counted once). 'approx' = stretches between towns with no OSM road nearby, drawn straight.", "",
             "| id | project | our km | our open km | OSM open | OSM u/c | OSM proposed | approx stretches |", "|---|---|---|---|---|---|---|---|"]
    for pid, n, L, o, km, nap, nh, has in report:
        f = lambda s: f"{km.get(s, 0):.0f}" if km.get(s) else ""
        lines.append(f"| {pid} | {n} | {L or ''} | {'' if o is None else o} | {f('b')} | {f('u')} | {f('p')} | {nap}/{nh}{'' if has else ' (no OSM rule)'} |")
    REPORT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "roads.osm.pbf")
