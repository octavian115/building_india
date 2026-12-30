#!/usr/bin/env python3
"""Draw every city's metro lines in their own colours, from OpenStreetMap.

Run:  python3 scripts/build_metro.py metro.osm.pbf
      python3 scripts/build_metro.py --areas areas.geojson   (the city boxes, to cut the extract)
      python3 scripts/build_metro.py --overpass queries/      (the same data as Overpass API queries, one per city)

The input is an OSM extract of the metro cities that keeps railways, metro route relations and
stations (see .github/workflows/metro.yml, which makes it from Geofabrik's India file).
Writes data/geo/metro.json, a GeoJSON FeatureCollection:
  lines:    {sys, line, colour, s}  one feature per line and status (b open, u under construction,
            p proposed), merged and simplified; a: 1 marks a rough sketch (see "sketch" in metro_config.json)
  stations: {sys, name, kind: "station"}  open stations only
and metro-report.md, which lists what was found per city and the stretches no rule claimed.

How a stretch gets its line and colour:
  1. Metro route relations (route=subway, light_rail, monorail; route=train only for Namo Bharat
     / RRTS) give their member tracks a line name and the relation's colour.
  2. Railways under construction or proposed (railway=construction/proposed with
     construction/proposed=subway, light_rail or monorail) that are in no relation are matched to a
     line by the words in scripts/metro_config.json (name, ref, description, line tags).
  3. Anything left over keeps its OSM colour if it has one, or is drawn grey as "Other lines".
The line names and colours in metro_config.json win over OSM's, so the map uses official names.
OSM data © OpenStreetMap contributors, ODbL.
"""
import json, math, re, sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONFIG = json.loads((ROOT / "scripts" / "metro_config.json").read_text(encoding="utf-8"))
METRO_KINDS = {"subway", "light_rail", "monorail"}
RRTS = re.compile(r"\b(rrts|namo bharat|ncrtc|rapidx)\b", re.I)
GREY = "#8a96a3"


def boxes():
    """[(system id, [w, s, e, n])], smallest box first so a city inside a bigger one wins."""
    places = json.loads((DATA / "places.json").read_text(encoding="utf-8"))["places"]
    out = []
    for m in json.loads((DATA / "metro.json").read_text(encoding="utf-8"))["systems"]:
        p = places.get(m["city"])
        if not p:
            continue
        b = CONFIG["systems"].get(m["id"], {}).get("bbox") or [p["lon"] - .4, p["lat"] - .4, p["lon"] + .4, p["lat"] + .4]
        out.append((m["id"], b))
    return sorted(out, key=lambda x: (x[1][2] - x[1][0]) * (x[1][3] - x[1][1]))


def write_areas(path):
    fs = [{"type": "Feature", "properties": {"id": i}, "geometry": {"type": "Polygon", "coordinates": [[[w, s], [e, s], [e, n], [w, n], [w, s]]]}}
          for i, (w, s, e, n) in boxes()]
    # osmium extract -p wants one (multi)polygon
    geom = {"type": "MultiPolygon", "coordinates": [f["geometry"]["coordinates"] for f in fs]}
    Path(path).write_text(json.dumps({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": geom}]}))
    print(f"Wrote {len(fs)} city areas to {path}")


def write_overpass(folder):
    """One Overpass query per city box: metro routes, metro and unfinished railways, stations."""
    Path(folder).mkdir(parents=True, exist_ok=True)
    for sid, (w, s, e, n) in boxes():
        b = f"({s},{w},{n},{e})"
        q = ("[out:xml][timeout:300];\n(\n"
             f'  relation["route"~"^(subway|light_rail|monorail)$"]{b};\n'
             f'  relation["route"="train"]["name"~"RRTS|Namo Bharat",i]{b};\n'
             f'  way["railway"~"^(subway|light_rail|monorail|construction|proposed)$"]{b};\n'
             f'  node["railway"~"^(station|halt)$"]{b};\n'
             ");\n(._;>>;);\nout body;\n")
        (Path(folder) / f"{sid}.txt").write_text(q)
    print(f"Wrote {len(boxes())} Overpass queries to {folder}/")


def words(*vals):
    return " ".join(str(v) for v in vals if v).lower()


def matches(rule_words, text):
    return any(re.search(r"(?<![\w])" + re.escape(w.lower()) + r"(?![\w])", text) for w in rule_words)


def norm_colour(c):
    if not c:
        return None
    c = c.strip().split(";")[0]
    if re.fullmatch(r"#?[0-9a-fA-F]{6}", c):
        return "#" + c.lstrip("#").lower()
    if re.fullmatch(r"#?[0-9a-fA-F]{3}", c):
        c = c.lstrip("#")
        return "#" + "".join(ch * 2 for ch in c).lower()
    named = {"red": "#e2231a", "blue": "#1e64c8", "yellow": "#f6c800", "green": "#2e9e44", "violet": "#7e3f98", "purple": "#7e3f98",
             "pink": "#e95c9b", "magenta": "#c2187a", "orange": "#f08a00", "aqua": "#00a7c7", "grey": "#8a96a3", "gray": "#8a96a3",
             "brown": "#8b5a2b", "white": "#e6e6e6", "black": "#555555", "cyan": "#00b7eb", "gold": "#d4a017", "silver": "#b8bec6"}
    return named.get(c.lower())


def line_label(tags):
    """A short line name from a route relation: 'Delhi Metro Yellow Line: Samaypur Badli → Millennium City' -> 'Yellow Line'."""
    n = tags.get("name:en") or tags.get("name") or ""
    n = re.split(r"\s*[(:：→⇔]|\s+[-–—]\s+|\s+to\s+|->|=>", n)[0].strip(" -–,")
    n = re.sub(r"^(namma metro|delhi metro|mumbai metro|kolkata metro|chennai metro|hyderabad metro|pune metro|nagpur metro|kochi metro|lucknow metro|jaipur metro|bangalore metro|bengaluru metro|ahmedabad metro|kanpur metro|agra metro|bhopal metro|indore metro|surat metro|patna metro|noida metro|navi mumbai metro|gurugram metro|rapid metro)\s*[-–:]?\s*", "", n, flags=re.I).strip()
    n = re.sub(r"\bLine-(\d)", r"Line \1", n)
    n = re.sub(r"^[A-Z][a-z]+ Metro(?: Rail)?\s+(?=Line\b|Phase\b)", "", n)
    if not n:
        n = tags.get("ref") or "Line"
    return n


def load(pbf):
    import osmium

    rels, way_rels = {}, defaultdict(list)

    class R(osmium.SimpleHandler):
        def relation(self, r):
            t = dict(r.tags)
            route = t.get("route")
            if route not in METRO_KINDS and not (route == "train" and RRTS.search(words(t.get("name"), t.get("network"), t.get("operator"), t.get("brand")))):
                return
            mem = [m.ref for m in r.members if m.type == "w" and m.role in ("", "forward", "backward", "main", "route")]
            rels[r.id] = t
            for w in mem:
                way_rels[w].append(r.id)

    R().apply_file(pbf)

    ways, stations = {}, []

    class W(osmium.SimpleHandler):
        def node(self, n):
            t = n.tags
            if t.get("railway") not in ("station", "halt") or not n.location.valid():
                return
            kind = t.get("station") or ""
            if kind in METRO_KINDS or t.get("subway") == "yes" or t.get("light_rail") == "yes" or t.get("monorail") == "yes" \
                    or RRTS.search(words(t.get("network"), t.get("operator"))) or re.search(r"\bmetro\b", words(t.get("network"), t.get("operator"))):
                stations.append({"name": t.get("name:en") or t.get("name") or "", "lon": n.location.lon, "lat": n.location.lat})

        def way(self, w):
            t = dict(w.tags)
            rw = t.get("railway")
            in_rel = w.id in way_rels
            if rw in METRO_KINDS:
                s = "b"
            elif rw == "construction" and (t.get("construction") in METRO_KINDS or in_rel or t.get("construction:railway") in METRO_KINDS):
                s = "u"
            elif rw == "proposed" and (t.get("proposed") in METRO_KINDS or in_rel or t.get("proposed:railway") in METRO_KINDS):
                s = "p"
            elif rw == "rail" and in_rel:
                s = "b"
            elif rw in ("construction", "proposed") and RRTS.search(words(t.get("name"), t.get("operator"), t.get("description"))):
                s = "u" if rw == "construction" else "p"
            else:
                return
            if t.get("service") in ("yard", "siding", "spur", "crossover") or t.get("usage") == "depot":
                return  # depot tracks clutter the map
            try:
                pts = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
            except osmium.InvalidLocationError:
                return
            if len(pts) >= 2:
                ways[w.id] = {"s": s, "pts": pts, "tags": t}

    W().apply_file(pbf, locations=True)
    return rels, way_rels, ways, stations


def in_box(b, x, y):
    return b[0] <= x <= b[2] and b[1] <= y <= b[3]


def km(pts):
    d = 0
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        dx = (x2 - x1) * math.cos(math.radians((y1 + y2) / 2)) * 111.32
        d += math.hypot(dx, (y2 - y1) * 110.57)
    return d


COLOUR_WORDS = re.compile(r"\b(red|blue|yellow|green|violet|purple|pink|magenta|orange|aqua|grey|gray|brown|gold|golden|silver|cyan)\b", re.I)
JUNK = re.compile(r"\b(depot|yard|siding|stabling|workshop|test track)\b", re.I)


def colour_from_name(n):
    m = COLOUR_WORDS.search(n or "")
    return norm_colour({"golden": "gold"}.get(m.group(1).lower(), m.group(1))) if m else None


def build(pbf):
    from shapely.geometry import LineString, MultiLineString, mapping
    from shapely.ops import linemerge

    rels, way_rels, ways, stations = load(pbf)
    B = boxes()
    sys_of = lambda x, y: next((i for i, b in B if in_box(b, x, y)), None)

    # each way: which system (by its middle point), which line
    rules = {sid: v.get("lines", []) for sid, v in CONFIG["systems"].items()}
    skip = {sid: v.get("skip", []) for sid, v in CONFIG["systems"].items()}
    groups = defaultdict(list)  # (sys, line name, colour, status) -> [pts]
    unclaimed = defaultdict(list)
    for wid, w in ways.items():
        mx, my = w["pts"][len(w["pts"]) // 2]
        sid = sys_of(mx, my)
        if not sid:
            continue
        t = w["tags"]
        if JUNK.search(words(t.get("name"), t.get("description"))):
            continue
        cands = []  # (name, colour) for each line this way belongs to
        for rid in way_rels.get(wid, []):
            rt = rels[rid]
            txt = words(rt.get("name"), rt.get("name:en"), rt.get("ref"), rt.get("colour"))
            if matches(skip.get(sid, []), txt):
                continue
            rule = next((r for r in rules.get(sid, []) if matches(r["match"], txt)), None)
            if rule:
                cands.append((rule["name"], rule["colour"], rule.get("s")))
            else:
                cands.append((line_label(rt), norm_colour(rt.get("colour")) or colour_from_name(line_label(rt)) or GREY))
        if not cands:
            txt = words(t.get("name"), t.get("name:en"), t.get("ref"), t.get("description"), t.get("line"), t.get("colour"), t.get("note"))
            if matches(skip.get(sid, []), txt):
                continue
            rule = next((r for r in rules.get(sid, []) if matches(r["match"], txt)), None)
            if rule:
                cands.append((rule["name"], rule["colour"], rule.get("s")))
            elif t.get("name") or t.get("name:en"):
                lab = line_label(t)
                cands.append((lab, norm_colour(t.get("colour")) or colour_from_name(lab) or GREY))
                if not (norm_colour(t.get("colour")) or colour_from_name(lab)):
                    unclaimed[sid].append((w["s"], lab, round(km(w["pts"]), 1)))
            elif km(w["pts"]) < 1.5 or w["s"] == "b":
                continue  # unnamed open track outside every route: depot links, crossovers
            else:
                cands.append(("Other lines", GREY))
                unclaimed[sid].append((w["s"], t.get("name") or t.get("description") or f"way {wid}", round(km(w["pts"]), 1)))
        for c in dict.fromkeys(cands):
            name, colour, up = (c + (None,))[:3]
            s = up if up and w["s"] == "p" else w["s"]  # works known to have started
            groups[(sid, name, colour, s)].append(w["pts"])

    # a line keeps one colour: the most common among its pieces (rules always win)
    col_votes = defaultdict(lambda: defaultdict(float))
    for (sid, name, colour, s), parts in groups.items():
        col_votes[(sid, name)][colour] += sum(km(p) for p in parts) + (1e6 if colour != GREY else 0)
    best = {k: max(v, key=v.get) for k, v in col_votes.items()}
    for sid, lines in rules.items():
        for r in lines:
            best[(sid, r["name"])] = r["colour"]

    feats, report = [], defaultdict(lambda: defaultdict(lambda: defaultdict(float)))
    merged = defaultdict(list)
    for (sid, name, colour, s), parts in groups.items():
        merged[(sid, name, s)].extend(parts)
    order = {sid: [r["name"] for r in lines] for sid, lines in rules.items()}
    for (sid, name, s), parts in sorted(merged.items(), key=lambda kv: (kv[0][0], (order.get(kv[0][0], []) + [kv[0][1]]).index(kv[0][1]) if kv[0][1] in order.get(kv[0][0], []) else 999, kv[0][1], "bup".index(kv[0][2]))):
        g = linemerge(MultiLineString([LineString(p) for p in parts])).simplify(0.00004, preserve_topology=False)
        gs = [g] if g.geom_type == "LineString" else list(getattr(g, "geoms", []))
        coords = [[[round(x, 5), round(y, 5)] for x, y in l.coords] for l in gs if not l.is_empty and l.length > 0]
        coords = [c for c in coords if len(c) >= 2]
        if not coords:
            continue
        geom = {"type": "MultiLineString", "coordinates": coords} if len(coords) > 1 else {"type": "LineString", "coordinates": coords[0]}
        feats.append({"type": "Feature", "properties": {"sys": sid, "line": name, "colour": best[(sid, name)], "s": s}, "geometry": geom})
        report[sid][name][s] += sum(km(p) for p in parts)

    # approved lines that OSM does not have yet: a rough line through their stations, marked a: 1
    drawn = {(sid, name) for sid, name, s in merged}
    for sid, lines in rules.items():
        for r in lines:
            if r.get("sketch") and (sid, r["name"]) not in drawn:
                feats.append({"type": "Feature", "properties": {"sys": sid, "line": r["name"], "colour": r["colour"], "s": "p", "a": 1},
                              "geometry": {"type": "LineString", "coordinates": [[q["lon"], q["lat"]] for q in r["sketch"]]}})

    seen = set()
    for st in stations:
        sid = sys_of(st["lon"], st["lat"])
        key = (sid, st["name"].lower(), round(st["lon"], 3), round(st["lat"], 3))
        if not sid or not st["name"] or key in seen:
            continue
        seen.add(key)
        feats.append({"type": "Feature", "properties": {"sys": sid, "name": st["name"], "kind": "station"},
                      "geometry": {"type": "Point", "coordinates": [round(st["lon"], 5), round(st["lat"], 5)]}})

    out = {"type": "FeatureCollection",
           "_about": "City metro lines by colour and status (b open, u under construction, p proposed), and open stations. Made by scripts/build_metro.py from OpenStreetMap. Track kilometres count each mapped track, so double tracks count twice.",
           "license": "Data © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright",
           "features": feats}
    (DATA / "geo").mkdir(exist_ok=True)
    (DATA / "geo" / "metro.json").write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")

    rep = ["# Metro lines from OpenStreetMap", "", "Track km per line (double tracks count twice). b open, u under construction, p proposed.", ""]
    for sid, _ in sorted(B, key=lambda x: x[0]):
        if sid not in report:
            rep.append(f"## {sid}\n\nNothing found in OpenStreetMap.\n")
            continue
        rep.append(f"## {sid}\n")
        for name, by in report[sid].items():
            rep.append(f"- **{name}** ({best[(sid, name)]}): " + ", ".join(f"{s} {by[s]:.1f}" for s in "bup" if by.get(s)))
        if unclaimed.get(sid):
            rep.append("\nNot claimed by any rule (drawn grey as Other lines):\n")
            agg = defaultdict(float)
            for s, n, k in unclaimed[sid]:
                agg[(s, n)] += k
            rep += [f"- {s} {n}: {k:.1f} km" for (s, n), k in sorted(agg.items(), key=lambda kv: -kv[1])[:30]]
        rep.append("")
    (ROOT / "metro-report.md").write_text("\n".join(rep), encoding="utf-8")
    n_lines = sum(1 for f in feats if "line" in f["properties"])
    print(f"Wrote data/geo/metro.json: {n_lines} line pieces in {len(report)} cities, {len(feats) - n_lines} stations; see metro-report.md")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--areas":
        write_areas(sys.argv[2])
    elif len(sys.argv) == 3 and sys.argv[1] == "--overpass":
        write_overpass(sys.argv[2])
    elif len(sys.argv) == 2:
        build(sys.argv[1])
    else:
        sys.exit(__doc__)
