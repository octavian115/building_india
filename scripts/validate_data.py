#!/usr/bin/env python3
"""Check the data files for mistakes before they go live.

Run:  python3 scripts/validate_data.py
Exits with status 1 and a list of problems if anything is wrong. The GitHub
workflows run this on every pull request, so a bad edit cannot be merged.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "data"
YM = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
YMD = re.compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$")
STATUS = {"b", "u", "p"}
errors = []


def err(where, msg):
    errors.append(f"{where}: {msg}")


def load(name):
    try:
        return json.loads((ROOT / name).read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001
        err(name, f"cannot read ({e})")
        return None


def check_sources(where, srcs):
    for s in srcs or []:
        if not str(s.get("url", "")).startswith("https://"):
            err(where, f"source without an https link: {s}")
        if not s.get("label"):
            err(where, "source without a label")


def main():
    meta, places, projects, metro, airports, news, macro = (load(f) for f in
        ["meta.json", "places.json", "projects.json", "metro.json", "airports.json", "news.json", "macro.json"])
    if errors:
        return
    states = meta["states"]
    cats = meta["categories"]
    pl = places["places"]
    ids = set()

    for k, p in pl.items():
        if p.get("state") not in states:
            err(f"places.{k}", f"unknown state code {p.get('state')}")
        if not (6 <= p.get("lat", 0) <= 37.5 and 68 <= p.get("lon", 0) <= 97.5):
            err(f"places.{k}", "coordinates outside India")

    for p in projects["projects"]:
        w = f"projects.{p.get('id')}"
        if p["id"] in ids:
            err(w, "duplicate id")
        ids.add(p["id"])
        if p.get("category") not in cats or p["category"] in ("me", "ai"):
            err(w, f"bad category {p.get('category')}")
        if not p.get("segments"):
            err(w, "no segments")
        for s in p.get("segments", []):
            if s.get("status") not in STATUS:
                err(w, f"bad segment status {s.get('status')}")
            if s.get("partial") and s.get("status") != "u":
                err(w, "partial (who can use a stretch that is still being built) only goes on a segment with status u")
            if len(s.get("via", [])) < 2:
                err(w, "a segment needs at least two places")
            for v in s.get("via", []):
                if v not in pl:
                    err(w, f"unknown place '{v}' (add it to places.json)")
        for f in ("due", "opening"):
            if p.get(f) and not YM.match(p[f]):
                err(w, f"{f} must be YYYY-MM, got {p[f]}")
        if not 0 <= (p.get("progress") or 0) <= 100:
            err(w, "progress must be 0-100")
        if p.get("label") and not p.get("open_km"):
            err(w, "label is only for a road that is partly open, so it needs open_km")
        if p.get("verified") and not YMD.match(p["verified"]):
            err(w, "verified must be YYYY-MM-DD")
        if p.get("verified") and not p.get("sources"):
            err(w, "marked verified but has no sources")
        # optional longer account, folded under "Read more" on the project page: [{title, text}]
        for d in p.get("details") or []:
            if not d.get("title") or not d.get("text"):
                err(w, "details entries need a title and a text")
        if len(p.get("note") or "") > 400:
            err(w, "note is over 400 characters: keep it to two or three sentences and put the rest in details")
        # optional cost revisions, shown on the project page: [{date: YYYY-MM, amount, note, source: {label, url}}]
        for c in p.get("cost_history") or []:
            if not YM.match(str(c.get("date", ""))) and not re.match(r"^\d{4}$", str(c.get("date", ""))):
                err(w, f"cost_history date must be YYYY or YYYY-MM, got {c.get('date')}")
            if not c.get("amount"):
                err(w, "cost_history entry without an amount")
            if not c.get("source"):
                err(w, "cost_history entry without a source")
            check_sources(w + ".cost_history", [c["source"]] if c.get("source") else [])
        for t in p.get("timeline") or []:
            if t.get("state") not in ("done", "next", "future"):
                err(w, f"timeline state must be done/next/future: {t}")
        check_sources(w, p.get("sources"))

    for m in metro["systems"]:
        w = f"metro.{m.get('id')}"
        if m["id"] in ids:
            err(w, "duplicate id")
        ids.add(m["id"])
        if m.get("city") not in pl:
            err(w, f"city '{m.get('city')}' missing from places.json")
        for f in ("built_km", "uc_km", "proposed_km", "stations"):
            if not isinstance(m.get(f), (int, float)) or m[f] < 0:
                err(w, f"{f} must be a number >= 0")
        check_sources(w, m.get("sources"))

    for a in airports["airports"]:
        w = f"airports.{a.get('id')}"
        if a["id"] in ids:
            err(w, "duplicate id")
        ids.add(a["id"])
        if a.get("status") not in STATUS:
            err(w, f"bad status {a.get('status')}")
        if a.get("state") not in states:
            err(w, f"unknown state {a.get('state')}")
        if a.get("kind") not in ("new", "terminal"):
            err(w, f"kind must be new or terminal, got {a.get('kind')}")
        if a.get("due") and not (YM.match(str(a["due"])) or re.fullmatch(r"\d{4}", str(a["due"]))):
            err(w, "due must be YYYY-MM or YYYY")
        if a.get("opened") and not YM.match(a["opened"]):
            err(w, "opened must be YYYY-MM")
        if a.get("status") == "b" and not a.get("opened"):
            err(w, "an opened airport or terminal needs an opened date")
        if not (6 <= a.get("lat", 0) <= 37.5 and 68 <= a.get("lon", 0) <= 97.5):
            err(w, "coordinates outside India")
        if a.get("verified") and not a.get("sources"):
            err(w, "marked verified but has no sources")
        check_sources(w, a.get("sources"))

    for i, n in enumerate(news["items"]):
        w = f"news[{i}]"
        if not YMD.match(n.get("date", "")):
            err(w, "date must be YYYY-MM-DD")
        if n.get("project") and n["project"] not in ids:
            err(w, f"unknown project {n['project']}")
        if not str(n.get("url", "")).startswith("https://"):
            err(w, "url must be https")

    # project photos, optional
    pf = ROOT / "photos.json"
    if pf.exists():
        seen = set()
        for i, x in enumerate((load("photos.json") or {}).get("items", [])):
            w = f"photos[{i}] {x.get('project')}"
            if x.get("project") not in ids:
                err(w, "unknown project")
            if x.get("project") in seen:
                err(w, "one photo per project")
            seen.add(x.get("project"))
            for k in ("caption", "by", "license"):
                if not x.get(k):
                    err(w, f"needs {k}")
            for k in ("license_url", "source", "original"):
                if not str(x.get(k, "")).startswith("https://"):
                    err(w, f"{k} must be https")
            for k in ("date", "released"):
                if x.get(k) and not re.fullmatch(r"\d{4}-\d{2}", x[k]):
                    err(w, f"{k} must be YYYY-MM")
            for n in (f"{x.get('project')}.webp", f"{x.get('project')}-s.webp"):
                if not (ROOT.parent / "assets/photos" / n).exists():
                    err(w, f"assets/photos/{n} is missing, run scripts/fetch_photos.py")

    # creator videos on project pages, optional
    vf = ROOT / "videos.json"
    if vf.exists():
        vids = load("videos.json") or {"items": []}
        seen = set()
        for i, v in enumerate(vids.get("items", [])):
            w = f"videos[{i}]"
            if v.get("project") not in ids:
                err(w, f"unknown project {v.get('project')}")
            if not re.fullmatch(r"[A-Za-z0-9_-]{11}", str(v.get("youtube", ""))):
                err(w, "youtube must be an 11-character video id")
            if (v.get("project"), v.get("youtube")) in seen:
                err(w, "duplicate video")
            seen.add((v.get("project"), v.get("youtube")))
            if not YMD.match(v.get("date", "")):
                err(w, "date must be YYYY-MM-DD")
            if not v.get("title") or not v.get("channel"):
                err(w, "needs a title and a channel")
            if not str(v.get("channel_url", "")).startswith("https://www.youtube.com/"):
                err(w, "channel_url must be a https://www.youtube.com/ link")

    t = macro["income"]["thresholds_fy27"]
    if not t["lmic_min"] < t["umic_min"] < t["high_min"]:
        err("macro", "income thresholds out of order")

    # the page lists states from meta.json before the outlines load, so the names must match
    outlines = json.loads((ROOT / "geo" / "states.json").read_text(encoding="utf-8"))
    if meta.get("all_states") != sorted(f["properties"]["st_nm"] for f in outlines["features"]):
        err("meta.all_states", "must be the sorted state names in geo/states.json")

    # city metro lines (scripts/build_metro.py), optional
    mg = ROOT / "geo" / "metro.json"
    if mg.exists():
        sys_ids = {m["id"] for m in metro["systems"]}
        try:
            feats = json.loads(mg.read_text(encoding="utf-8"))["features"]
        except Exception as e:  # noqa: BLE001
            feats = []
            err("geo/metro.json", f"cannot read ({e})")
        for i, f in enumerate(feats):
            q, w = f.get("properties", {}), f"geo/metro.json feature {i}"
            if q.get("sys") not in sys_ids:
                err(w, f"unknown metro system {q.get('sys')}")
            if q.get("kind") == "station":
                if f.get("geometry", {}).get("type") != "Point":
                    err(w, "a station must be a point")
            elif q.get("s") not in STATUS or not q.get("line") or not re.fullmatch(r"#[0-9a-f]{6}", str(q.get("colour"))):
                err(w, "a line needs a name, a status (b, u, p) and a #rrggbb colour")
            elif f.get("geometry", {}).get("type") not in ("LineString", "MultiLineString"):
                err(w, "a line must be a LineString or MultiLineString")


    # Vande Bharat routes (the #vande-bharat page), optional
    if (ROOT / "vande_bharat.json").exists():
        check_vande_bharat(load("vande_bharat.json"))


HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DAYS = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}


def check_vande_bharat(vb):
    if not vb:
        return
    st, ids, nos = vb.get("stations", {}), set(), set()
    if not YMD.match(str(vb.get("checked", ""))):
        err("vande_bharat", "checked must be YYYY-MM-DD")
    for c, s in st.items():
        if not s.get("n") or not (6 <= s.get("lat", 0) <= 37.5 and 68 <= s.get("lon", 0) <= 97.5):
            err(f"vande_bharat.stations.{c}", "needs a name and coordinates inside India")
    for r in vb.get("routes", []):
        w = f"vande_bharat.{r.get('id')}"
        if r.get("id") in ids:
            err(w, "duplicate id")
        ids.add(r.get("id"))
        if r.get("kind") not in ("chair", "sleeper"):
            err(w, "kind must be chair or sleeper")
        if r.get("status") != "running":
            err(w, "status must be running (put announced routes under next)")
        if not YMD.match(str(r.get("launched", ""))):
            err(w, "launched must be YYYY-MM-DD")
        if not r.get("sources"):
            err(w, "no sources")
        check_sources(w, r.get("sources"))
        if not r.get("trains"):
            err(w, "no trains")
        for t in r.get("trains", []):
            wt = f"{w}.{t.get('no')}"
            if not re.fullmatch(r"\d{5}", str(t.get("no", ""))) or t["no"] in nos:
                err(wt, "train number must be 5 digits and appear once")
            nos.add(t.get("no"))
            if not set(str(t.get("days", "")).split()) <= DAYS or not t.get("days"):
                err(wt, "days must be like 'Mon Tue Wed Fri Sat Sun'")
            stops = t.get("stops", [])
            if len(stops) < 2:
                err(wt, "needs at least two stops")
                continue
            last = (-1, -1)
            for i, s in enumerate(stops):
                if len(s) != 5 or s[0] not in st:
                    err(wt, f"stop {i} must be [known station code, arrives, departs, km, day]: {s}")
                    continue
                c, arr, dep, km, day = s
                if (arr is None) != (i == 0) or (dep is None) != (i == len(stops) - 1):
                    err(wt, f"only the first stop has no arrival and only the last no departure: {s}")
                for x in (arr, dep):
                    if x is not None and not HHMM.match(x):
                        err(wt, f"time must be HH:MM: {s}")
                if (km, day) < last:
                    err(wt, f"km and day must not go backwards: {s}")
                last = (km, day)
    for n in vb.get("next", []):
        check_sources("vande_bharat.next", n.get("sources"))


def check_review():
    """data/review-2026.json: every entry points at a project we have, is dated in its year and has a source."""
    rv, ids = load("review-2026.json"), set()
    for f, k in (("projects.json", "projects"), ("metro.json", "systems"), ("airports.json", "airports")):
        ids |= {p["id"] for p in load(f)[k]}
    if not rv:
        return
    for part in ("openings", "late", "next"):
        for e in rv[part]:
            w = f"review.{part}.{e.get('title')}"
            if e.get("project") not in ids and not (part == "openings" and e.get("href")):
                err(w, f"unknown project {e.get('project')}")
            if not e.get("sources"):
                err(w, "no source")
            check_sources(w, e.get("sources"))
    for e in rv["openings"]:
        w = f"review.openings.{e.get('title')}"
        if not YMD.match(e.get("date", "")) or not e["date"].startswith(str(rv["year"])):
            err(w, f"date must be YYYY-MM-DD in {rv['year']}")
        if e.get("cat") not in ("ex", "me", "fr", "ai", "vb"):
            err(w, f"bad cat {e.get('cat')}")
        if e.get("cat") in ("ex", "fr", "me") and not e.get("km") and e.get("full"):
            err(w, "counted in a total but has no km")
        if e.get("rank") and not (e.get("big") and e.get("label")):
            err(w, "a ranked entry needs big (its figure) and label (where its number sits on the map)")
    dates = [e["date"] for e in rv["openings"]]
    if dates != sorted(dates):
        err("review.openings", "must be in date order")


if __name__ == "__main__":
    main()
    check_review()
    if errors:
        print(f"{len(errors)} problem(s):")
        for e in errors:
            print("  -", e)
        sys.exit(1)
    print("Data OK")
    # Launch reminders: warnings only, they do not stop a deploy
    site = ROOT.parent
    left = [f for f in ["index.html", "robots.txt", "sitemap.xml"] if "YOUR-DOMAIN" in (site / f).read_text(encoding="utf-8")]
    if left:
        print("Reminder: replace YOUR-DOMAIN in " + ", ".join(left))
    cfg = (site / "assets/js/config.js").read_text(encoding="utf-8")
    for key in ["url", "email", "form", "cfToken", "tiles"]:
        if re.search(rf"^\s*{key}: '',", cfg, re.M):
            print(f"Reminder: set {key} in assets/js/config.js")
