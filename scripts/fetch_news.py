#!/usr/bin/env python3
"""Collect new updates that mention a tracked project and add them to data/news.json.

Sources (see FEEDS):
  - News On AIR, the public broadcaster's full news feed.
  - Google News searches for openings, trials and approvals in India. Google News carries
    PIB releases and the papers; each link is turned into the publisher's own address.
  PIB's own RSS (pib.gov.in/RssMain.aspx) has returned an error page since Dec 2026, so it
  is no longer read directly.

A headline is matched to a project by keywords: the project's name parts, plus "<city> metro"
for metro systems and "<city> airport" for airports, plus any "keywords" list on the project
in projects.json / metro.json / airports.json.

Run:  python3 scripts/fetch_news.py            # write data/news.json
      python3 scripts/fetch_news.py --dry-run  # only print matches

The scheduled GitHub workflow runs this daily and opens a pull request, so a
person reads each new item before it goes live. Delete wrong matches in the PR.
"""
import argparse, email.utils, html, json, re, sys, urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
UA = "Mozilla/5.0 (compatible; building-india-news-refresh)"
GN = "https://news.google.com/rss/search?hl=en-IN&gl=IN&ceid=IN:en&q="
# Searches of the last 2 days; the daily run overlaps by a day so nothing falls between runs.
SEARCHES = [
    "expressway (opened OR opens OR inaugurated OR inaugurates OR stretch)",
    "expressway (deadline OR delay OR completion OR progress)",
    "metro (inaugurated OR opens OR opened OR CMRS OR \"trial run\")",
    "metro line (approved OR approval OR deadline OR delay)",
    "airport (inaugurated OR opens OR \"commercial flights\" OR terminal)",
    "\"freight corridor\"",
    "\"ring road\" (opened OR opens OR inaugurated)",
    "NHAI (opened OR inaugurated OR completed)",
]
FEEDS = [("News On AIR", "https://newsonair.gov.in/rss-feeds/")] + \
        [("Google News", GN + urllib.parse.quote(q + " when:2d")) for q in SEARCHES]
STOP = {"the", "and", "of", "line", "project", "corridor", "expressway", "metro", "railway", "rail",
        "airport", "international", "economic", "high", "speed", "new", "dedicated", "freight",
        "road", "ring", "outer", "greenfield", "link", "terminal", "highway", "elevated"}
KEEP = 80  # newest items kept in news.json
NOT_INDIA = re.compile(r"\b(Pakistan|Bangladesh|Dhaka|Karachi|Lahore|Rawalpindi|Sri Lanka|Nepal|Serbia|China|"
                       r"Dubai|Saudi|Egypt|Kuwait|Sydney|Calgary|Colorado|Texas)\b", re.I)


def projects():
    out = []
    for fname, key in (("projects.json", "projects"), ("metro.json", "systems"), ("airports.json", "airports")):
        for p in json.loads((DATA / fname).read_text(encoding="utf-8"))[key]:
            words = list(dict.fromkeys(w for w in re.split(r"[^A-Za-z]+", p["name"]) if len(w) > 3 and w.lower() not in STOP))
            kws = [k.lower() for k in p.get("keywords", [])]
            # the name without its brackets, and what is in them, as whole phrases: "jammu ring road"
            for part in [re.sub(r"\s*\(.*?\)", "", p["name"])] + re.findall(r"\(([^)]+)\)", p["name"]):
                if len(part.split()) >= 2 and "–" not in part and "," not in part:
                    kws.append(part.lower().strip())
            if key == "systems":  # "Bengaluru metro", "Delhi metro"
                city = re.sub(r"\s*NCR$", "", p.get("city_name") or p.get("city") or "")
                if city:
                    kws.append(city.lower() + " metro")
            if key == "airports":  # "Jewar airport", "Leh airport"
                for c in re.findall(r"\(([^)]+)\)", p["name"]) + [re.split(r"\s+(?:International\s+)?Airport", p["name"])[0]]:
                    if c.lower() not in STOP and len(c) > 3:
                        kws.append(c.lower() + " airport")
            out.append((p["id"], p["name"], [w.lower() for w in words], kws))
    return out


def match(title, plist):
    t = title.lower()
    if NOT_INDIA.search(title):
        return None
    best, phrase = None, None
    for pid, name, words, kws in plist:
        for k in kws + [name.lower()]:
            if k in t and (phrase is None or len(k) > len(phrase[1])):
                phrase = (pid, k)  # the longest phrase wins: "navi mumbai airport" over "mumbai airport"
        hits = sum(1 for w in words if re.search(r"\b" + re.escape(w) + r"\b", t))
        if hits >= 2 and (best is None or hits > best[1]):
            best = (pid, hits)
    if phrase:
        return phrase[0]
    return best[0] if best else None


def get(url, data=None, headers=None):
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, **(headers or {})})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def when(s):
    """pubDate as YYYY-MM-DD. RFC 822 ("Thu, 17 Dec 2026 22:58:23 GMT") or News On AIR's "18-12-2026 | 08:52 pm"."""
    s = (s or "").strip()
    m = re.match(r"(\d{2})-(\d{2})-(\d{4})", s)
    if m:
        return f"{m[3]}-{m[2]}-{m[1]}"
    try:
        # times are GMT; add IST's 5:30 so a late-evening Indian story keeps its Indian date
        return (email.utils.parsedate_to_datetime(s) + timedelta(hours=5, minutes=30)).date().isoformat()
    except (TypeError, ValueError):
        return date.today().isoformat()


def publisher_url(link):
    """Turn a news.google.com/rss/articles/<id> link into the publisher's own address.
    Falls back to the Google link (which also opens the story) if Google changes its format."""
    if "news.google.com" not in link:
        return link
    try:
        gid = link.split("/articles/")[1].split("?")[0]
        page = get("https://news.google.com/articles/" + gid).decode("utf-8", "replace")
        sg = re.search(r'data-n-a-sg="([^"]+)"', page)[1]
        ts = re.search(r'data-n-a-ts="([^"]+)"', page)[1]
        inner = ["garturlreq", [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None, None, 0, 1],
                                "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0], gid, int(ts), sg]
        body = "f.req=" + urllib.parse.quote(json.dumps([[["Fbv4je", json.dumps(inner), None, "generic"]]]))
        out = get("https://news.google.com/_/DotsSplashUi/data/batchexecute", body.encode(),
                  {"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"}).decode("utf-8", "replace")
        url = json.loads(json.loads(out.split("\n\n", 1)[1])[0][2])[1]
        return url if url.startswith("https://") else link
    except Exception:  # noqa: BLE001
        return link


def read_feed(label, url):
    root = ET.fromstring(get(url))
    for it in root.iter("item"):
        title = html.unescape((it.findtext("title") or "").strip())
        link = (it.findtext("link") or "").strip()
        source = label
        src = it.find("source")
        if src is not None and src.text:  # Google News: "Headline - Publisher"
            source = src.text.strip()
            title = re.sub(r"\s+-\s+" + re.escape(source) + r"$", "", title)
        if title and link.startswith("https://"):
            yield when(it.findtext("pubDate")), title, link, source


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    plist = projects()
    news = json.loads((DATA / "news.json").read_text(encoding="utf-8"))
    seen = {n["url"] for n in news["items"]}
    seen_titles = {n["title"].lower() for n in news["items"]}
    oldest = (date.today() - timedelta(days=14)).isoformat()  # Google search can surface old stories
    added, failed = [], 0
    for label, url in FEEDS:
        try:
            n = 0
            for d, title, link, source in read_feed(label, url):
                n += 1
                pid = match(title, plist)
                if not pid or d < oldest or link in seen or title.lower() in seen_titles:
                    continue
                link = publisher_url(link)
                if link in seen:
                    continue
                added.append({"date": d, "project": pid, "title": title, "url": link, "source": source})
                seen.add(link)
                seen_titles.add(title.lower())
            print(f"{label}: {n} headlines read", file=sys.stderr)
        except Exception as e:  # noqa: BLE001  one bad feed should not stop the others
            failed += 1
            print(f"warning: {label} feed failed: {e}", file=sys.stderr)
    if failed == len(FEEDS):
        sys.exit("error: every news feed failed")  # fail the run so it shows up in Actions
    for n in added:
        print(f"+ {n['date']} [{n['project']}] {n['title']} ({n['source']})")
    if a.dry_run or not added:
        print(f"{len(added)} new item(s){' (dry run)' if a.dry_run else ''}")
        return
    news["items"] = sorted(news["items"] + added, key=lambda n: n["date"], reverse=True)[:KEEP]
    news["updated"] = date.today().isoformat()
    (DATA / "news.json").write_text(json.dumps(news, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(added)} new item(s) written")


if __name__ == "__main__":
    main()
