#!/usr/bin/env python3
"""Check data/vande_bharat.json against Wikipedia's lists of Vande Bharat services.

New routes start every few months. This script reads the Wikipedia articles
"Vande Bharat Express" and "Vande Bharat Sleeper Express", collects every linked
article about one service (e.g. "Yesvantpur–Madgaon Vande Bharat Express"), and
compares them with the Wikipedia links on our routes. The differences go into the
"watch" block of data/vande_bharat.json:

  new_on_wikipedia   services Wikipedia lists that we don't have yet: add them
                     (timetable from NTES or IRCTC, launch date from PIB), or, if
                     one is not running (an old route, a plan), move it to "ignore"
  not_on_wikipedia   our routes Wikipedia no longer links: check whether they stopped

The file is only rewritten when a list changes, so the daily refresh opens a
pull request only when there is something to look at.

Run:  python3 scripts/check_vande_bharat.py            # update the watch block
      python3 scripts/check_vande_bharat.py --dry-run  # only print
"""
import argparse, json, re, sys, urllib.parse, urllib.request
from pathlib import Path

FILE = Path(__file__).resolve().parent.parent / "data" / "vande_bharat.json"
API = "https://en.wikipedia.org/w/api.php"
PAGES = ["Vande Bharat Express", "Vande Bharat Sleeper Express"]
# one service: "<place>–<place> Vande Bharat (Sleeper) Express"
SERVICE = re.compile(r"^.+[–-].+ Vande Bharat (Sleeper )?Express$")
UA = "building-india-data-refresh (https://github.com/octavian115/building_india)"


def api(**params):
    params.update(format="json", formatversion="2")
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def links(page):
    """Every article linked from a page (follows continuation)."""
    out, cont = [], {}
    while True:
        j = api(action="query", titles=page, prop="links", plnamespace=0, pllimit="max", redirects=1, **cont)
        for p in j["query"]["pages"]:
            out += [l["title"] for l in p.get("links", [])]
        if "continue" not in j:
            return out
        cont = j["continue"]


def canonical(titles):
    """Map each title to the article it redirects to, so two spellings of one service match."""
    out = {}
    titles = sorted(set(titles))
    for i in range(0, len(titles), 50):
        j = api(action="query", titles="|".join(titles[i:i + 50]), redirects=1)
        q = j["query"]
        step = {n["from"]: n["to"] for n in q.get("normalized", [])}
        redir = {r["from"]: r["to"] for r in q.get("redirects", [])}
        for t in titles[i:i + 50]:
            n = step.get(t, t)
            out[t] = redir.get(n, n)
    return out


def ours(data):
    """Wikipedia article titles linked from our routes."""
    out = {}
    for r in data["routes"]:
        for s in r.get("sources", []):
            m = re.match(r"https://en\.wikipedia\.org/wiki/([^#?]+)$", s["url"])
            if m:
                out[urllib.parse.unquote(m.group(1)).replace("_", " ")] = r["id"]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    data = json.loads(FILE.read_text(encoding="utf-8"))
    watch = data.setdefault("watch", {})
    ignore = set(watch.get("ignore", []))
    try:
        listed = {t for p in PAGES for t in links(p) if SERVICE.match(t)}
        have = ours(data)
        canon = canonical(list(listed) + list(have))
    except Exception as e:  # noqa: BLE001  a Wikipedia hiccup should not fail the whole refresh
        print(f"warning: could not read Wikipedia: {e}", file=sys.stderr)
        return
    listed_c = {canon[t] for t in listed}
    have_c = {canon[t]: rid for t, rid in have.items()}
    new = sorted(t for t in listed_c - set(have_c) if t not in ignore)
    gone = sorted(have_c[t] for t in set(have_c) - listed_c)
    for t in new:
        print("+ on Wikipedia, not in our data:", t)
    for rid in gone:
        print("- our route, no longer linked on Wikipedia:", rid)
    if not new and not gone:
        print(f"Vande Bharat: all {len(listed_c)} services on Wikipedia are tracked or ignored")
    if a.dry_run or (watch.get("new_on_wikipedia", []) == new and watch.get("not_on_wikipedia", []) == gone):
        return
    watch["new_on_wikipedia"], watch["not_on_wikipedia"] = new, gone
    text = FILE.read_text(encoding="utf-8")
    block = json.dumps(watch, ensure_ascii=False, indent=1).replace("\n", "\n ")
    # replace only the watch block, so the rest of the hand-formatted file stays as it is
    text = re.sub(r'\n "watch": \{.*?\n \},?\n', "\n", text, flags=re.S)
    text = text.replace('\n "stations": {', f'\n "watch": {block},\n "stations": {{', 1)
    FILE.write_text(text, encoding="utf-8")
    json.loads(text)  # still valid JSON
    print("watch block updated")


if __name__ == "__main__":
    main()
