#!/usr/bin/env python3
"""Give every project its own page, so it can be found in search and shared as a link.

Run:  python3 scripts/build_pages.py
Writes 2026/index.html (the year in review, from data/review-2026.json) and <category>/<slug>/index.html for every expressway, metro system, freight corridor
and airport project (e.g. expressways/delhi-mumbai-expressway/), and a sitemap.xml that lists
them. Pages of sections the site no longer covers (RETIRED) become small pages that send
visitors to the home page, so old links and shares don't break. Each page is index.html with its own title, description and share tags (and card.png, its
share picture, from build_cards.py), a plain
text summary for search engines, and data-p="<id>" so the app opens that project.
The deploy workflow runs this before publishing; the pages are not kept in git.
The slug rule matches slugify() in assets/js/data.js.
"""
import html, json, re, shutil, sys, unicodedata
from pathlib import Path

try:  # share pictures need Pillow + fontTools (pip install pillow fonttools brotli); without them pages use the site picture
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import build_cards
except ImportError as e:
    build_cards = None
    print(f"warning: no project share pictures ({e}); pages will use assets/og-image.png", file=sys.stderr)

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
LBL = {"b": "Built", "u": "Under construction", "p": "Proposed"}
MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
# Pages that no longer exist forward to the home page: the Rail section (removed Dec 2026) and dropped airports.
RETIRED = {"rail": ["mumbai-ahmedabad-bullet-train", "delhi-meerut-namo-bharat", "delhi-alwar-namo-bharat",
                    "delhi-panipat-namo-bharat", "udhampur-srinagar-baramulla-rail-link", "sivok-rangpo-rail-line",
                    "rishikesh-karnaprayag-rail-line", "bairabi-sairang-line", "jiribam-imphal-rail-line",
                    "dimapur-kohima-rail-line", "kerala-semi-high-speed-line", "pune-nashik-semi-high-speed-line",
                    "delhi-varanasi-high-speed-rail"],
           # dropped from Airports in Dec 2026: Parandur was scrapped, Bengaluru's second airport has no site yet
           "airports": ["chennai-parandur-airport", "bengaluru-second-airport"]}


def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


def slugify(name):
    s = re.sub(r"\(.*?\)", " ", str(name))
    s = "".join(ch for ch in unicodedata.normalize("NFKD", s) if not unicodedata.combining(ch)).lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def md(s):
    if not s:
        return ""
    y, _, m = str(s).partition("-")
    return f"{MON[int(m[:2]) - 1]} {y}" if m else y


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=True)


def air_line(a):
    """The one-line status shown on an airport card (same rule as airLine() in assets/js/data.js)."""
    if a.get("headline"):
        return a["headline"]
    if a["status"] == "b":
        return ("New terminal opened " if a.get("kind") == "terminal" else "Opened ") + md(a.get("opened"))
    if a["status"] == "u":
        return "Under construction" + (f", opening {md(a['due'])}" if a.get("due") else "")
    return "Approved" + (f", opening {md(a['due'])}" if a.get("due") else "")


def projects():
    """Same order and fields the app uses (derive() in assets/js/data.js)."""
    meta, places = load("meta.json"), load("places.json")["places"]
    cats = meta["categories"]
    vids = {}
    if (DATA / "videos.json").exists():
        for v in load("videos.json")["items"]:
            vids.setdefault(v["project"], []).append(v)
    out = []
    for r in load("projects.json")["projects"]:
        ss = {s["status"] for s in r["segments"]}
        st = ss.pop() if len(ss) == 1 else "u"
        km = r.get("length_km")
        facts = [f"{km:,} km long" if km else "", f"{r['open_km']:,} km open" if r.get("open_km") and st == "u" else "",
                 f"cost {r['cost']}" if r.get("cost") else "", f"built by {r['agency']}" if r.get("agency") else "",
                 f"target {md(r.get('due'))}" if r.get("due") and st != "b" else ""]
        out.append(dict(id=r["id"], c=r["category"], n=r["name"], st=st, lb=r.get("label"), note=r.get("note") or "", more=r.get("details") or [], facts=[f for f in facts if f],
                        tl=r.get("timeline") or [], src=r.get("sources") or [], vids=vids.get(r["id"], [])))
    for m in load("metro.json")["systems"]:
        if m["city"] not in places:
            continue
        b, u, p, s = m.get("built_km", 0), m.get("uc_km", 0), m.get("proposed_km", 0), m.get("stations", 0)
        if m.get("lines"):
            b = sum(l["built_km"] for l in m["lines"]); u = sum(l["uc_km"] for l in m["lines"])
            p = sum(l["proposed_km"] for l in m["lines"]); s = sum(l["stations"] for l in m["lines"])
        st = "b" if b > 0 else "u" if u > 0 else "p"
        out.append(dict(id=m["id"], c="me", n=m["name"], st=st, note=m.get("note") or "", tl=[], src=m.get("sources") or [],
                        facts=[f"{b:g} km in service", f"{s} stations open", f"{u:g} km under construction", f"{p:g} km approved or proposed"]))
    for a in load("airports.json")["airports"]:
        out.append(dict(id=a["id"], c="ai", n=a["name"], st=a["status"], note=a.get("note") or "", tl=[], src=a.get("sources") or [],
                        facts=[f for f in [air_line(a), f"{a.get('capacity_mppa'):g} million passengers a year" if a.get("capacity_mppa") else "",
                                           f"cost {a['cost']}" if a.get("cost") else ""] if f]))
    photos = {x["project"]: x for x in load("photos.json")["items"]} if (DATA / "photos.json").exists() else {}
    seen = set()
    for p in out:
        p["photo"] = photos.get(p["id"])
        cs = cats[p["c"]]["slug"]
        sl = slugify(p["n"]) or p["id"]
        if cs + sl in seen:
            sl += "-" + p["id"]
        seen.add(cs + sl)
        p["cat"], p["catname"], p["path"] = cs, cats[p["c"]]["name"], f"{cs}/{sl}/"
    return out


def describe(p):
    first = re.split(r"(?<=[.!?])\s", p["note"].strip())[0] if p["note"] else ""
    d = f"{p['n']}: {(p.get('lb') or LBL[p['st']]).lower()}, " + ", ".join(p["facts"][:3]) + "."
    if first and len(d) + len(first) < 300:
        d += " " + first
    return d


def photo(p):
    """The project's photo with its credit, for readers and crawlers without JavaScript."""
    x = p.get("photo")
    if not x:
        return ""
    return (f'<figure class="lead"><img src="assets/photos/{p["id"]}.webp" srcset="assets/photos/{p["id"]}-s.webp 640w, assets/photos/{p["id"]}.webp 1280w" sizes="(max-width:900px) 94vw, 600px" alt="{esc(p["n"])}: {esc(x["caption"])}" width="1280" height="800">'
            f'<figcaption>{esc(x["caption"])}. Photo: {esc(x["by"])}. <a href="{esc(x["license_url"])}">{esc(x["license"])}</a>. '
            f'<a href="{esc(x["source"])}">Source</a></figcaption></figure>')


def head(tpl, url, name, desc, alt=None, base="../../"):
    """index.html with a page's own address, title, description and share tags. alt: words for its card.png, if it has one."""
    title = f"{name} · India Under Construction"
    h = tpl
    h = h.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n<base href="{base}">', 1)
    h = re.sub(r"<title>.*?</title>", f"<title>{esc(title)}</title>", h, count=1, flags=re.S)
    h = re.sub(r'(<meta name="description" content=")[^"]*', lambda m: m.group(1) + esc(desc), h, count=1)
    h = re.sub(r'(<meta property="og:title" content=")[^"]*', lambda m: m.group(1) + esc(name), h, count=1)
    h = re.sub(r'(<meta property="og:description" content=")[^"]*', lambda m: m.group(1) + esc(desc), h, count=1)
    h = h.replace('<meta property="og:type" content="website">', '<meta property="og:type" content="article">', 1)
    h = re.sub(r'(<meta property="og:url" content=")[^"]*', lambda m: m.group(1) + esc(url), h, count=1)
    h = re.sub(r'(<link rel="canonical" href=")[^"]*', lambda m: m.group(1) + esc(url), h, count=1)
    if alt:  # the page's own picture (made by build_cards.py), so a shared link shows what it is about
        h = re.sub(r'(<meta property="og:image" content=")[^"]*', lambda m: m.group(1) + esc(url + "card.png"), h, count=1)
        h = re.sub(r'(<meta property="og:image:alt" content=")[^"]*',
                   lambda m: m.group(1) + esc(alt), h, count=1)
    return re.sub(r'<meta name="claude:search"[^>]*>\n?', "", h, count=1)


def fill(h, body):
    return re.sub(r'(<main id="main"[^>]*>).*?(</main>)', lambda m: m.group(1) + body + m.group(2), h, count=1, flags=re.S)


def links(sources):
    return ", ".join(f'<a href="{esc(s["url"])}">{esc(s["label"])}</a>' for s in sources)


def review_page(tpl, site, rv, card=False):
    """2026/: the year in review, as plain text for search engines; assets/js/review.js draws the full page."""
    y = rv["year"]
    h = head(tpl, f"{site}/{y}/", f"{y} in review: what India opened", f"{rv['lede']} Every opening on one map, month by month, with sources.",
             f"{y} in review: the expressways, freight corridors, metros and airports India opened, on a map" if card else None, "../")
    h = h.replace("<body>", f'<body data-s="{y}">', 1)
    rows = "".join(f'<li>{_dmy(e["date"])}: <b>{esc(e["title"])}</b>. {esc(e["text"])} ({links(e["sources"])})</li>' for e in rv["openings"])
    late = "".join(f'<li><b>{esc(e["title"])}</b>, promised {esc(e["was"])}, now: {esc(e["now"])}. {esc(e["text"])} ({links(e["sources"])})</li>' for e in rv["late"])
    nxt = "".join(f'<li>{esc(e["when"])}: <b>{esc(e["title"])}</b>. {esc(e["text"])} ({links(e["sources"])})</li>' for e in rv["next"])
    return fill(h, f'<div class="wrap band"><h1>{y} in review</h1><p>{esc(rv["lede"])}</p><h2>Month by month</h2><ul>{rows}</ul>'
                   f"<h2>What didn't open on time</h2><ul>{late}</ul><h2>What to watch in {y + 1}</h2><ul>{nxt}</ul></div>")


def _dmy(s):
    y, m, d = s.split("-")
    return f"{int(d)} {MON[int(m) - 1]} {y}"


def page(tpl, site, p, card=False):
    h = head(tpl, f"{site}/{p['path']}", p["n"], describe(p), f"{p['n']}: {(p.get('lb') or LBL[p['st']]).lower()}, on a map" if card else None)
    h = h.replace("<body>", f'<body data-p="{esc(p["id"])}">', 1)
    tl = "".join(f"<li>{esc(t.get('date'))}: {esc(t.get('text'))}</li>" for t in p["tl"])
    src = "".join(f'<li><a href="{esc(s["url"])}">{esc(s["label"])}</a></li>' for s in p["src"])
    vd = "".join(f'<li><a href="https://www.youtube.com/watch?v={esc(v["youtube"])}">{esc(v["title"])}</a> ({esc(v["channel"])}, {esc(v["date"])})</li>'
                 for v in p.get("vids", []))
    body = (f'<div class="wrap band"><p class="crumb"><a href="#{p["cat"]}">{esc(p["catname"])}</a></p><h1>{esc(p["n"])}</h1>' + (photo(p) if p["c"] == "ai" else "") +
            f'<p>{p.get("lb") or LBL[p["st"]]} · {esc(" · ".join(p["facts"]))}</p>' + (f'<p>{esc(p["note"])}</p>' if p["note"] else "")
            + "".join(f'<h3>{esc(d["title"])}</h3><p>{esc(d["text"])}</p>' for d in p.get("more", []))
            + (f"<h2>Timeline</h2><ul>{tl}</ul>" if tl else "")
            + (f"<h2>On the ground</h2><ul>{vd}</ul>" if vd else "") + (photo(p) if p["c"] != "ai" else "") + (f"<h2>Sources</h2><ul>{src}</ul>" if src else "") + "</div>")
    return fill(h, body)


def forward(site):
    """A page that sends an old address to the home page (no search listing)."""
    return ('<!DOCTYPE html>\n<html lang="en-IN"><head><meta charset="utf-8"><meta name="robots" content="noindex">'
            f'<title>Moved · India Under Construction</title><link rel="canonical" href="{esc(site)}/">'
            '<meta http-equiv="refresh" content="0; url=../../"><script>location.replace("../../")</script></head>'
            '<body><p>This page has moved. <a href="../../">Go to India Under Construction</a>.</p></body></html>\n')


def main():
    tpl = (ROOT / "index.html").read_text(encoding="utf-8")
    site = re.search(r"url:\s*'([^']+)'", (ROOT / "assets/js/config.js").read_text(encoding="utf-8")).group(1).rstrip("/")
    ps = projects()
    cats = {p["cat"] for p in ps}
    for c in cats | set(RETIRED):  # start clean so renamed projects leave no stale pages
        if (ROOT / c).is_dir():
            shutil.rmtree(ROOT / c)
    cards = 0
    for p in ps:
        d = ROOT / p["path"]
        d.mkdir(parents=True, exist_ok=True)
        ok = False
        if build_cards:
            try:
                build_cards.card(p["id"], site, d / "card.png")
                ok, cards = True, cards + 1
            except Exception as e:  # noqa: BLE001  one bad picture should not stop the deploy
                print(f"warning: no share picture for {p['id']}: {e}", file=sys.stderr)
        (d / "index.html").write_text(page(tpl, site, p, card=ok), encoding="utf-8")
    rv = load("review-2026.json")
    d = ROOT / str(rv["year"])
    if d.is_dir():
        shutil.rmtree(d)
    d.mkdir()
    ok = False
    if build_cards:
        try:
            build_cards.review_card(site, d / "card.png")
            ok = True
        except Exception as e:  # noqa: BLE001
            print(f"warning: no share picture for {rv['year']}: {e}", file=sys.stderr)
    (d / "index.html").write_text(review_page(tpl, site, rv, card=ok), encoding="utf-8")
    for c, slugs in RETIRED.items():
        for sl in slugs:
            d = ROOT / c / sl
            d.mkdir(parents=True, exist_ok=True)
            (d / "index.html").write_text(forward(site), encoding="utf-8")
    urls = [f"{site}/", f"{site}/{rv['year']}/"] + [f"{site}/{p['path']}" for p in ps] + [f"{site}/llms.txt"]
    sm = '<?xml version="1.0" encoding="UTF-8"?>\n<!-- Made by scripts/build_pages.py: the home page, the year in review, every project page and llms.txt. -->\n'
    sm += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"  <url><loc>{esc(u)}</loc></url>\n" for u in urls) + "</urlset>\n"
    (ROOT / "sitemap.xml").write_text(sm, encoding="utf-8")
    print(f"Wrote {len(ps)} project pages ({cards} with their own share picture) in {', '.join(sorted(cats))}/ and sitemap.xml")


if __name__ == "__main__":
    main()
