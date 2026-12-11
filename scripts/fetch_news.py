#!/usr/bin/env python3
"""Collect new official updates that mention a tracked project and add them to data/news.json.

Sources are RSS feeds of official and public-broadcaster news (see FEEDS).
A headline is matched to a project by keywords: the project's name parts plus any
"keywords" list on the project in projects.json / metro.json / airports.json.

Run:  python3 scripts/fetch_news.py            # write data/news.json
      python3 scripts/fetch_news.py --dry-run  # only print matches

The scheduled GitHub workflow runs this daily and opens a pull request, so a
person reads each new item before it goes live. Delete wrong matches in the PR.
"""
import argparse, email.utils, json, re, sys, urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
FEEDS = [
    # Press Information Bureau, all-India English releases
    ("PIB", "https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3"),
    # All India Radio news (public broadcaster)
    ("News On AIR", "https://newsonair.gov.in/feed/"),
]
STOP = {"the", "and", "of", "line", "project", "corridor", "expressway", "metro", "railway", "rail",
        "airport", "international", "economic", "high", "speed", "new", "dedicated", "freight"}
KEEP = 80  # newest items kept in news.json


def projects():
    out = []
    for fname, key in (("projects.json", "projects"), ("metro.json", "systems"), ("airports.json", "airports")):
        for p in json.loads((DATA / fname).read_text(encoding="utf-8"))[key]:
            words = [w for w in re.split(r"[^A-Za-z]+", p["name"]) if len(w) > 3 and w.lower() not in STOP]
            kws = [k.lower() for k in p.get("keywords", [])]
            out.append((p["id"], p["name"], [w.lower() for w in words], kws))
    return out


def match(title, plist):
    t = title.lower()
    best = None
    for pid, name, words, kws in plist:
        if any(k in t for k in kws) or (name.lower() in t):
            return pid
        hits = sum(1 for w in words if re.search(r"\b" + re.escape(w) + r"\b", t))
        if hits >= 2 and (best is None or hits > best[1]):
            best = (pid, hits)
    return best[0] if best else None


def read_feed(url):
    req = urllib.request.Request(url, headers={"User-Agent": "building-india-news-refresh"})
    with urllib.request.urlopen(req, timeout=60) as r:
        root = ET.fromstring(r.read())
    for it in root.iter("item"):
        title = (it.findtext("title") or "").strip()
        link = (it.findtext("link") or "").strip()
        pub = it.findtext("pubDate")
        try:
            d = email.utils.parsedate_to_datetime(pub).date().isoformat() if pub else date.today().isoformat()
        except (TypeError, ValueError):
            d = date.today().isoformat()
        if title and link.startswith("https://"):
            yield d, title, link


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    plist = projects()
    news = json.loads((DATA / "news.json").read_text(encoding="utf-8"))
    seen = {n["url"] for n in news["items"]}
    added = []
    for label, url in FEEDS:
        try:
            for d, title, link in read_feed(url):
                pid = match(title, plist)
                if pid and link not in seen:
                    added.append({"date": d, "project": pid, "title": title, "url": link, "source": label})
                    seen.add(link)
        except Exception as e:  # noqa: BLE001  one bad feed should not stop the others
            print(f"warning: {label} feed failed: {e}", file=sys.stderr)
    for n in added:
        print(f"+ {n['date']} [{n['project']}] {n['title']}")
    if a.dry_run or not added:
        print(f"{len(added)} new item(s){' (dry run)' if a.dry_run else ''}")
        return
    news["items"] = sorted(news["items"] + added, key=lambda n: n["date"], reverse=True)[:KEEP]
    news["updated"] = date.today().isoformat()
    (DATA / "news.json").write_text(json.dumps(news, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(added)} new item(s) written")


if __name__ == "__main__":
    main()
