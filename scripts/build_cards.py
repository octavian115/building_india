#!/usr/bin/env python3
"""Share pictures (1200 x 630 PNG) for X, WhatsApp, LinkedIn and the rest.

Run:  python3 scripts/build_cards.py --site       # assets/og-image.png, the home page card (kept in git)
      python3 scripts/build_cards.py --sample dme # one project card in /tmp, to look at

build_pages.py calls card() for every project at deploy time and saves it as card.png
next to the project's page, so a link to /expressways/delhi-mumbai-expressway/ shows that
expressway: its name, status, how much is open and its route on the map.

Needs Pillow, fontTools and brotli (pip install pillow fonttools brotli): the fonts are the
site's own IBM Plex woff2 files, turned into TrueType once per run.
"""
import argparse, io, json, math, re, sys
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DATA, FONTS = ROOT / "data", ROOT / "assets/fonts"
W, H, S = 1200, 630, 2  # drawn at 2x, then scaled down so lines are smooth
BG, LAND, EDGE, INK, INK2, MUT = (0, 0, 0), (23, 25, 28), (52, 56, 62), (255, 255, 255), (214, 214, 214), (153, 153, 153)
ST = {"b": (127, 227, 165), "u": (255, 173, 92), "p": (152, 162, 173)}  # --b --u --p in site.css
LBL = {"b": "Built", "u": "Under construction", "p": "Proposed"}
CC = {"ex": (247, 168, 115), "me": (111, 201, 234), "fr": (243, 230, 124), "ai": (245, 144, 198)}  # CC in data.js
OTHER = (127, 163, 224)  # the pale blue the project maps use for other expressways
MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
MAP = (650, 30, 1170, 600)  # x0, y0, x1, y1 of the map panel


# ---------- fonts ----------
@lru_cache(None)
def font(name, size):
    """name: 'cond600', 'cond500', 'sans400', 'sans500', 'sans600'."""
    fam, wt = ("ibm-plex-sans-condensed", name[4:]) if name.startswith("cond") else ("ibm-plex-sans", name[4:])
    return ImageFont.truetype(io.BytesIO(_ttf(f"{fam}-latin-{wt}-normal.woff2")), size * S)


@lru_cache(None)
def _ttf(fname):
    from fontTools.ttLib import TTFont
    f = TTFont(str(FONTS / fname))
    f.flavor = None
    out = io.BytesIO()
    f.save(out)
    return out.getvalue()


# ---------- data ----------
def load(name):
    return json.loads((DATA / name).read_text(encoding="utf-8"))


@lru_cache(None)
def geo():
    land = [f["geometry"] for f in load("geo/states.json")["features"]]
    states = [(ring, LAND) for g in land for ring in _rings(g)] + [(ring, BG) for g in land for ring in _lagoons(g)]
    routes = {}
    for f in load("geo/routes.json")["features"]:
        p = f["properties"]
        lines = f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiLineString" else [f["geometry"]["coordinates"]]
        routes.setdefault(p["id"], []).append(("h" if p.get("pt") else p["s"], p.get("a", 0), lines))  # h: being built, partly open
    metro = {}
    for f in load("geo/metro.json")["features"]:
        p = f["properties"]
        if f["geometry"]["type"] not in ("LineString", "MultiLineString"):
            continue
        lines = f["geometry"]["coordinates"] if f["geometry"]["type"] == "MultiLineString" else [f["geometry"]["coordinates"]]
        metro.setdefault(p["sys"], []).append((p.get("s", "b"), p.get("colour") or "#ffffff", lines))
    return states, routes, metro


def _rings(g):
    if g["type"] == "Polygon":
        return [g["coordinates"][0]]
    if g["type"] == "MultiPolygon":
        return [poly[0] for poly in g["coordinates"]]
    return []


def _lagoons(g):  # water inside a state, such as Chilika lake
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    return [ring for poly in polys for ring in poly[1:]]


@lru_cache(None)
def records():
    places = load("places.json")["places"]
    out = {}
    for r in load("projects.json")["projects"]:
        out[r["id"]] = dict(r, kind=r["category"])
    for m in load("metro.json")["systems"]:
        out[m["id"]] = dict(m, kind="me", place=places.get(m["city"]))
    for a in load("airports.json")["airports"]:
        out[a["id"]] = dict(a, kind="ai")
    return out


def md(s):
    if not s:
        return ""
    y, _, m = str(s).partition("-")
    return f"{MON[int(m[:2]) - 1]} {y}" if m else y


def money(s):
    """IBM Plex has no rupee sign, so write Rs: "Rs 96,547 cr"."""
    return re.sub(r"₹\s*", "Rs ", s or "")


def num(x):
    return f"{x:,.0f}" if abs(x - round(x)) < .05 else f"{x:,.1f}"


# ---------- map ----------
class View:
    """Equirectangular view of a lon/lat box, fitted into the map panel (in 2x pixels)."""

    def __init__(self, box, panel=MAP, pad=0.08):
        x0, y0, x1, y1 = (v * S for v in panel)
        lo0, la0, lo1, la1 = box
        self.k = math.cos(math.radians((la0 + la1) / 2))
        w, h = (lo1 - lo0) * self.k, la1 - la0
        sc = min((x1 - x0) * (1 - 2 * pad) / max(w, 1e-6), (y1 - y0) * (1 - 2 * pad) / max(h, 1e-6))
        self.sc, self.cx, self.cy = sc, (x0 + x1) / 2, (y0 + y1) / 2
        self.lo, self.la = (lo0 + lo1) / 2, (la0 + la1) / 2

    def __call__(self, lon, lat):
        return (self.cx + (lon - self.lo) * self.k * self.sc, self.cy - (lat - self.la) * self.sc)


def bbox(lines):
    xs = [p[0] for ln in lines for p in ln]
    ys = [p[1] for ln in lines for p in ln]
    return min(xs), min(ys), max(xs), max(ys)


def grow(box, min_span):
    """Make a box at least min_span degrees on each side, and the panel's shape, so short projects show their region."""
    lo0, la0, lo1, la1 = box
    cx, cy = (lo0 + lo1) / 2, (la0 + la1) / 2
    k = math.cos(math.radians(cy))
    pw, ph = MAP[2] - MAP[0], MAP[3] - MAP[1]
    h = max(la1 - la0, min_span, (lo1 - lo0) * k * ph / pw)
    w = h * pw / ph / k
    return cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2


INDIA = (68.0, 6.5, 97.5, 37.2)


def draw_land(d, v):
    for ring, fill in geo()[0]:
        pts = [v(*p) for p in ring]
        if len(pts) > 2:
            d.polygon(pts, fill=fill, outline=EDGE, width=S)


def draw_line(d, pts, colour, width, dashed=False, dash=(5, 3)):
    if len(pts) < 2:
        return
    if not dashed:
        d.line(pts, fill=colour, width=width, joint="curve")
        for p in (pts[0], pts[-1]):
            r = width / 2
            d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=colour)
        return
    on, off, carry, draw = dash[0] * width, dash[1] * width, 0.0, True
    for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
        seg = math.hypot(xb - xa, yb - ya)
        t = 0.0
        while t < seg:
            step = min((on if draw else off) - carry, seg - t)
            if draw:
                a, b = t / seg, (t + step) / seg
                d.line([(xa + (xb - xa) * a, ya + (yb - ya) * a), (xa + (xb - xa) * b, ya + (yb - ya) * b)], fill=colour, width=width)
            carry += step
            t += step
            if carry >= (on if draw else off) - 1e-9:
                carry, draw = 0.0, not draw


def straight(r):
    """A project's route as straight lines between its towns, for one OSM has no shape for yet."""
    places = load("places.json")["places"]
    out = []
    for sg in r.get("segments", []):
        pts = [[places[v]["lon"], places[v]["lat"]] for v in sg["via"] if v in places]
        if len(pts) > 1:
            out.append((sg["status"], 1, [pts]))
    return out


def routes_layer(img, v, focus=None, others=True, glow=True, parts=None):
    """Every expressway and freight corridor; `focus` (a project id) lit in status colours on top,
    drawn from `parts` when given (see straight())."""
    _, routes, _ = geo()
    routes = dict(routes)
    if focus and parts:
        routes[focus] = parts
    d = ImageDraw.Draw(img)
    if others:
        for pid, parts in routes.items():
            if pid == focus:
                continue
            for s, a, lines in parts:
                col = OTHER if focus else ST["u" if s == "h" else s]
                if focus and (s == "p" or a):
                    continue
                for ln in lines:
                    draw_line(d, [v(*p) for p in ln], col if not focus else tuple(int(c * .55) for c in col),
                              int((2.2 if focus else 2.6) * S), dashed=(s == "p" and not focus))
    if not focus or focus not in routes:
        return
    parts = sorted(routes[focus], key=lambda x: "puhb".index(x[0]))  # built on top
    if glow:
        g = Image.new("RGBA", img.size, (0, 0, 0, 0))
        gd = ImageDraw.Draw(g)
        for s, a, lines in parts:
            for ln in lines:
                draw_line(gd, [v(*p) for p in ln], (255, 255, 255, 110), 16 * S)
        img.alpha_composite(g.filter(ImageFilter.GaussianBlur(9 * S)))
        d = ImageDraw.Draw(img)
    for s, a, lines in parts:
        for ln in lines:
            pts = [v(*p) for p in ln]
            draw_line(d, pts, (0, 0, 0), 9 * S)
            if s == "h":  # partly open: green showing between orange dashes
                draw_line(d, pts, ST["b"], 6 * S)
                draw_line(d, pts, ST["u"], 6 * S, dashed=True, dash=(.9, .7))
                continue
            draw_line(d, pts, ST[s], 6 * S, dashed=(s == "p"))


def pin(d, xy, colour, r=11):
    x, y = xy
    d.ellipse((x - r * 2.2 * S, y - r * 2.2 * S, x + r * 2.2 * S, y + r * 2.2 * S), outline=(*colour, 255), width=2 * S)
    d.ellipse((x - r * S, y - r * S, x + r * S, y + r * S), fill=colour, outline=(0, 0, 0), width=3 * S)


def inset(img, box, avoid=()):
    """A small India locator in a corner of the map, with a frame where the main map is looking.
    Goes in the corner with fewest of the `avoid` points (the project's own line, in 2x pixels)."""
    w, h = 120, 128
    corners = [(MAP[2] - w - 4, MAP[3] - h - 4), (MAP[2] - w - 4, MAP[1] + 4), (MAP[0] + 90, MAP[3] - h - 4)]
    def hits(c):
        return sum(1 for x, y in avoid if c[0] * S - 20 * S <= x <= (c[0] + w) * S + 20 * S and c[1] * S - 20 * S <= y <= (c[1] + h) * S + 20 * S)
    cx, cy = min(corners, key=hits)
    panel = (cx, cy, cx + w, cy + h)
    v = View(INDIA, panel, pad=0.04)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([c * S for c in panel], radius=10 * S, fill=(0, 0, 0, 215), outline=(60, 63, 68, 255), width=S)
    for ring, _ in geo()[0]:
        pts = [v(*p) for p in ring]
        if len(pts) > 2:
            d.polygon(pts, fill=(70, 74, 80), outline=(70, 74, 80))
    (x0, y1), (x1, y0) = v(box[0], box[1]), v(box[2], box[3])
    d.rectangle((x0, y0, x1, y1), outline=INK, width=2 * S)


# ---------- text ----------
def wrap(d, text, f, width, max_lines):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= width:
            cur = t
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    if len(lines) > max_lines:
        return None
    return lines


def title(d, text, x, y, width, sizes=(76, 66, 58, 50, 44)):
    """The name in the biggest size that fits on two lines (three, small, for the longest names)."""
    for lines_max, szs in ((2, sizes), (3, (40, 36, 32))):
        for sz in szs:
            f = font("cond600", sz)
            lines = wrap(d, text, f, width * S, lines_max)
            if lines and all(d.textlength(l, font=f) <= width * S for l in lines):
                break
        else:
            continue
        break
    lh = sz * 1.06
    for i, l in enumerate(lines):
        d.text((x * S, (y + i * lh) * S), l, font=f, fill=INK)
    return y + len(lines) * lh


def chip(d, x, y, text, colour):
    f = font("sans600", 22)
    tw = d.textlength(text, font=f) / S
    d.rounded_rectangle((x * S, y * S, (x + tw + 34) * S, (y + 42) * S), radius=21 * S, fill=tuple(int(c * .22) for c in colour),
                        outline=colour, width=2 * S)
    d.text(((x + 17) * S, (y + 21) * S), text, font=f, fill=colour, anchor="lm")
    return x + tw + 34


def brand(d, site):
    x, y = 64, 548
    d.rounded_rectangle((x * S, y * S, (x + 40) * S, (y + 40) * S), radius=9 * S, fill=INK)
    d.polygon([((x + a) * S, (y + b) * S) for a, b in ((8, 29), (17, 11), (22, 21), (26, 15), (32, 29))], fill=BG)
    d.text(((x + 54) * S, (y + 20) * S), "India Under Construction", font=font("cond600", 28), fill=INK, anchor="lm")
    host = re.sub(r"^https?://", "", site or "").rstrip("/")
    if host:
        tx = x + 54 + d.textlength("India Under Construction", font=font("cond600", 28)) / S + 14
        d.text((tx * S, (y + 21) * S), host, font=font("sans400", 20), fill=MUT, anchor="lm")


def stat(d, x, y, big, small, colour=INK):
    fb = font("cond600", 54)
    d.text((x * S, y * S), big, font=fb, fill=colour)
    w = d.textlength(big, font=fb) / S
    d.text(((x + w + 10) * S, (y + 40) * S), small, font=font("sans500", 22), fill=INK2, anchor="ls")


def bar(d, x, y, width, parts):
    """parts: [(fraction, colour)], drawn left to right on a dark track."""
    d.rounded_rectangle((x * S, y * S, (x + width) * S, (y + 12) * S), radius=6 * S, fill=(38, 40, 44))
    at = x
    for frac, col in parts:
        w = max(0, min(frac, 1)) * width
        if w > 0.5:
            d.rounded_rectangle((at * S, y * S, (at + w) * S, (y + 12) * S), radius=6 * S, fill=col)
            at += w


# ---------- cards ----------
def canvas():
    img = Image.new("RGBA", (W * S, H * S), BG + (255,))
    return img, ImageDraw.Draw(img)


def map_layer():
    """A transparent layer for the map; fade_in() lays it on the card, fading out under the text."""
    img = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def fade_in(card, layer, x0=600, x1=720):
    mask = Image.new("L", (W * S, H * S), 255)
    md_ = ImageDraw.Draw(mask)
    md_.rectangle((0, 0, x0 * S, H * S), fill=0)
    for x in range(x0 * S, x1 * S):
        md_.line((x, 0, x, H * S), fill=round(255 * (x - x0 * S) / ((x1 - x0) * S)))
    a = layer.getchannel("A")
    layer.putalpha(Image.composite(a, Image.new("L", a.size, 0), mask))
    card.alpha_composite(layer)
    return ImageDraw.Draw(card)


def finish(img, path):
    out = img.convert("RGB").resize((W, H), Image.LANCZOS)
    path.parent.mkdir(parents=True, exist_ok=True)
    out.save(path, "PNG", optimize=False)


def head(d, kind, where):
    col = CC[kind]
    d.rounded_rectangle((64 * S, 52 * S, 70 * S, 82 * S), radius=3 * S, fill=col)
    label = {"ex": "EXPRESSWAY", "me": "METRO", "fr": "FREIGHT CORRIDOR", "ai": "AIRPORT"}[kind]
    f = font("sans600", 20)
    d.text((84 * S, 67 * S), label, font=f, fill=col, anchor="lm")
    if where:
        lw = d.textlength(label, font=f) / S
        rest = font("sans400", 20)
        txt = where
        while d.textlength(txt, font=rest) / S > 520 - lw - 20 and len(txt) > 4:
            txt = txt[:-2].rstrip(", ") + "…" if not txt.endswith("…") else txt[:-3].rstrip(", ") + "…"
        d.text(((84 + lw + 14) * S, 67 * S), txt, font=rest, fill=MUT, anchor="lm")


def status_of(r):
    if r["kind"] in ("ex", "fr"):
        ss = {s["status"] for s in r["segments"]}
        return ss.pop() if len(ss) == 1 else "u"
    if r["kind"] == "me":
        b, u = r.get("_b", 0), r.get("_u", 0)
        return "b" if b > 0 else "u" if u > 0 else "p"
    return r["status"]


def linear_card(r, site, out):
    img, d = canvas()
    _, routes, _ = geo()
    st = status_of(r)
    parts = routes.get(r["id"]) or straight(r)
    box = grow(bbox([ln for _, _, ls in parts for ln in ls]), 0.8) if parts else INDIA
    v = View(box)
    m, md_ = map_layer()
    draw_land(md_, v)
    routes_layer(m, v, focus=r["id"], parts=parts)
    d = fade_in(img, m)
    if box != INDIA and (box[2] - box[0]) < 14:
        inset(img, box, [v(*q) for _, _, ls in parts for ln in ls for q in ln])
        d = ImageDraw.Draw(img)
    head(d, r["kind"], ", ".join(r.get("_states", [])))
    y = title(d, r["name"], 64, 104, 560)
    x = chip(d, 64, y + 18, r.get("label") or LBL[st], ST["b" if r.get("label") else st])
    if r.get("verified"):
        d.text(((x + 16) * S, (y + 39) * S), "Checked " + _dmy(r["verified"]), font=font("sans400", 20), fill=MUT, anchor="lm")
    y += 92
    km, open_km = r.get("length_km"), r.get("open_km")
    if st == "b":
        stat(d, 64, y, f"{num(km)} km" if km else "Open", "open to traffic" if km else "")
    elif open_km:
        stat(d, 64, y, f"{num(open_km)} km", f"of {num(km)} km open")
        bar(d, 64, y + 74, 520, [(open_km / km, ST["b"]), (1 - open_km / km, ST["u"] if st == "u" else ST["p"])])
    elif r.get("progress") and st == "u":
        stat(d, 64, y, f"{r['progress']:g}%", f"built · {num(km)} km" if km else "built")
        bar(d, 64, y + 74, 520, [(r["progress"] / 100, ST["u"])])
    else:
        stat(d, 64, y, f"{num(km)} km" if km else LBL[st], "planned" if st == "p" else "being built")
    bits = []
    if r.get("due") and st != "b":
        bits.append("Target " + md(r["due"]))
    if r.get("cost"):
        bits.append(money(r["cost"]))
    if r.get("agency"):
        bits.append(r["agency"])
    if bits:
        d.text((64 * S, (y + 104) * S), "  ·  ".join(bits), font=font("sans400", 22), fill=INK2)
    brand(d, site)
    finish(img, out)


def _dmy(s):
    y, m, dd = s.split("-")
    return f"{int(dd)} {MON[int(m) - 1]} {y}"


def metro_card(r, site, out):
    img, d = canvas()
    _, _, metro = geo()
    b = u = p = s = 0
    if r.get("lines"):
        for l in r["lines"]:
            b += l["built_km"]; u += l["uc_km"]; p += l["proposed_km"]; s += l["stations"]
    else:
        b, u, p, s = r.get("built_km", 0), r.get("uc_km", 0), r.get("proposed_km", 0), r.get("stations", 0)
    r["_b"], r["_u"] = b, u
    st = status_of(r)
    lines = metro.get(r["id"], [])
    if lines:
        box = grow(bbox([ln for _, _, ls in lines for ln in ls]), 0.18)
    else:
        pl = r.get("place") or {}
        lon, lat = pl.get("lon", 78), pl.get("lat", 22)
        box = grow((lon, lat, lon, lat), 1.0)
    v = View(box)
    m, d = map_layer()
    draw_land(d, v)
    order = {"p": 0, "u": 1, "b": 2}
    for ls, col, coords in sorted(lines, key=lambda x: order.get(x[0], 2)):
        c = _hex(col)
        for ln in coords:
            pts = [v(*q) for q in ln]
            if ls == "b":
                draw_line(d, pts, (0, 0, 0), 9 * S)
            draw_line(d, pts, c if ls != "p" else tuple(int(x * .7) for x in c), (6 if ls == "b" else 4) * S, dashed=(ls != "b"))
    if not lines and r.get("place"):
        pin(d, v(r["place"]["lon"], r["place"]["lat"]), ST[st])
    d = fade_in(img, m)
    inset(img, box, [v(*q) for _, _, ls in lines for ln in ls for q in ln])
    d = ImageDraw.Draw(img)
    head(d, "me", r.get("area") or "")
    y = title(d, r["name"], 64, 104, 560)
    x = chip(d, 64, y + 18, "Open" if st == "b" else LBL[st], ST[st])
    y += 92
    if b:
        stat(d, 64, y, f"{num(b)} km", f"in service · {s} stations")
        tot = b + u + p
        bar(d, 64, y + 74, 520, [(b / tot, ST["b"]), (u / tot, ST["u"]), (p / tot, ST["p"])])
        more = [f"{num(u)} km being built" if u else "", f"{num(p)} km planned" if p else ""]
    elif u:
        stat(d, 64, y, f"{num(u)} km", "under construction")
        more = [f"{num(p)} km planned" if p else ""]
    else:
        stat(d, 64, y, f"{num(p)} km", "approved or proposed")
        more = []
    more = [m for m in more if m]
    if more:
        d.text((64 * S, (y + 104) * S), "  ·  ".join(more), font=font("sans400", 22), fill=INK2)
    brand(d, site)
    finish(img, out)


def _hex(c):
    c = c.lstrip("#")
    if len(c) == 3:
        c = "".join(x * 2 for x in c)
    try:
        return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return INK


def airport_line(a):
    if a.get("headline"):
        return a["headline"]
    if a["status"] == "b":
        return ("New terminal opened " if a.get("kind") == "terminal" else "Opened ") + md(a.get("opened"))
    if a["status"] == "u":
        return "Under construction" + (f", opening {md(a['due'])}" if a.get("due") else "")
    return "Approved" + (f", opening {md(a['due'])}" if a.get("due") else "")


def airport_card(r, site, out):
    img, d = canvas()
    st = r["status"]
    box = grow((r["lon"], r["lat"], r["lon"], r["lat"]), 7.0)
    v = View(box)
    m, d = map_layer()
    draw_land(d, v)
    routes_layer(m, v, focus="__none__")
    d = ImageDraw.Draw(m)
    for o in load("airports.json")["airports"]:
        if o["id"] != r["id"]:
            x, y = v(o["lon"], o["lat"])
            d.ellipse((x - 5 * S, y - 5 * S, x + 5 * S, y + 5 * S), fill=tuple(int(c * .6) for c in CC["ai"]))
    pin(d, v(r["lon"], r["lat"]), ST[st])
    d = fade_in(img, m)
    inset(img, box, [v(r["lon"], r["lat"])])
    d = ImageDraw.Draw(img)
    head(d, "ai", r.get("state_name", ""))
    y = title(d, r["name"], 64, 104, 560)
    chip(d, 64, y + 18, LBL[st] if st != "b" else "Open", ST[st])
    y += 92
    d.text((64 * S, y * S), airport_line(r), font=font("cond600", 44), fill=INK)
    bits = [f"{r['capacity_mppa']:g} million passengers a year" if r.get("capacity_mppa") else "", money(r.get("cost"))]
    bits = [b for b in bits if b]
    if bits:
        d.text((64 * S, (y + 66) * S), "  ·  ".join(bits), font=font("sans400", 22), fill=INK2)
    brand(d, site)
    finish(img, out)


def card(pid, site, out, states=None):
    """Draw the card for one project id (expressway, freight, metro system or airport) to `out`."""
    r = dict(records()[pid])
    meta = load("meta.json")["states"]
    if r["kind"] in ("ex", "fr"):
        places = load("places.json")["places"]
        codes = []
        for s in r["segments"]:
            for v in s["via"]:
                c = (places.get(v) or {}).get("state")
                if c and c not in codes:
                    codes.append(c)
        r["_states"] = [meta[c]["name"] if isinstance(meta.get(c), dict) else meta.get(c, c) for c in codes]
        linear_card(r, site, out)
    elif r["kind"] == "me":
        metro_card(r, site, out)
    else:
        c = r.get("state")
        r["state_name"] = meta[c]["name"] if isinstance(meta.get(c), dict) else meta.get(c, c or "")
        airport_card(r, site, out)


def site_card(site, out):
    img, d = canvas()
    v = View(INDIA, (MAP[0] - 20, 14, MAP[2] + 10, 616), pad=0.02)
    draw_land(d, v)
    routes_layer(img, v, focus=None)
    d = ImageDraw.Draw(img)
    places = load("places.json")["places"]
    for m in load("metro.json")["systems"]:
        pl = places.get(m["city"])
        if pl:
            x, y = v(pl["lon"], pl["lat"])
            d.ellipse((x - 6 * S, y - 6 * S, x + 6 * S, y + 6 * S), fill=CC["me"], outline=BG, width=2 * S)
    for a in load("airports.json")["airports"]:
        x, y = v(a["lon"], a["lat"])
        d.rectangle((x - 4 * S, y - 4 * S, x + 4 * S, y + 4 * S), fill=CC["ai"], outline=BG, width=S)
    for i, l in enumerate(("India Under", "Construction")):
        d.text((64 * S, (44 + i * 80) * S), l, font=font("cond600", 84), fill=INK)
    body = "Every expressway, metro line, freight corridor and new airport India is building, on one map, with sources."
    for i, l in enumerate(wrap(d, body, font("sans400", 30), 540 * S, 4)):
        d.text((64 * S, (236 + i * 44) * S), l, font=font("sans400", 30), fill=INK2)
    x, y = 64, 410
    for s in "bup":
        d.rounded_rectangle((x * S, (y - 3) * S, (x + 30) * S, (y + 3) * S), radius=3 * S, fill=ST[s])
        d.text(((x + 42) * S, y * S), LBL[s], font=font("sans400", 24), fill=INK2, anchor="lm")
        x += 42 + d.textlength(LBL[s], font=font("sans400", 24)) / S + 34
    x, y = 64, 456
    for lab, col, sq in (("Metro cities", CC["me"], False), ("New airports and terminals", CC["ai"], True)):
        if sq:
            d.rectangle(((x + 9) * S, (y - 6) * S, (x + 21) * S, (y + 6) * S), fill=col)
        else:
            d.ellipse(((x + 8) * S, (y - 7) * S, (x + 22) * S, (y + 7) * S), fill=col)
        d.text(((x + 42) * S, y * S), lab, font=font("sans400", 24), fill=INK2, anchor="lm")
        x += 42 + d.textlength(lab, font=font("sans400", 24)) / S + 34
    brand(d, site)
    finish(img, out)


def review_card(site, out):
    """2026/: the year's openings in green over the expressways that were already open (same picture as reviewMap() in review.js)."""
    rv, recs = load("review-2026.json"), records()
    O = rv["openings"]
    whole = [e for e in O if e["cat"] == "ex" and e.get("full")]
    metro = [e for e in O if e["cat"] == "me"]
    fresh = {e["project"] for e in whole} | {"dak", "haridwarspur"}
    img, d = canvas()
    v = View(INDIA, (MAP[0] - 20, 14, MAP[2] + 10, 616), pad=0.02)
    draw_land(d, v)
    for new in (False, True):
        for pid, parts in geo()[1].items():
            if (pid in fresh) != new or recs.get(pid, {}).get("kind") != "ex":
                continue
            for s, _, lines in parts:
                for ln in lines if s == "b" else []:
                    draw_line(d, [v(*p) for p in ln], ST["b"] if new else (93, 99, 107), (5 if new else 2) * S)
    for e in O:
        for ln in e.get("line", []):
            draw_line(d, [v(*p) for p in ln], ST["b"], 5 * S)
    places = load("places.json")["places"]
    for pid in {e["project"] for e in metro}:
        pl = places[recs[pid]["city"]]
        x, y = v(pl["lon"], pl["lat"])
        d.ellipse((x - 7 * S, y - 7 * S, x + 7 * S, y + 7 * S), fill=ST["b"], outline=BG, width=2 * S)
    air = [recs[e["project"]] for e in O if e["cat"] == "ai"]
    for a in air:
        x, y = v(a["lon"], a["lat"])
        d.rectangle((x - 7 * S, y - 7 * S, x + 7 * S, y + 7 * S), fill=INK, outline=BG, width=2 * S)
    d.text((64 * S, 40 * S), f"{rv['year']} in review", font=font("cond600", 92), fill=INK)
    d.text((64 * S, 152 * S), "What India opened this year", font=font("sans400", 32), fill=INK2)
    kinds = {a["id"]: a["kind"] for a in load("airports.json")["airports"]}  # records() replaces kind with the category
    new = sum(1 for a in air if kinds[a["id"]] == "new")
    freight = next(e["big"] for e in O if e["cat"] == "fr")
    rows = [(f"{num(round(sum(e['km'] for e in whole)))} km", "of expressway"), (f"{num(round(sum(e['km'] for e in metro)))} km", "of metro"),
            (freight, "of freight corridors finished"), (str(new), f"new airports, {len(air) - new} new terminals")]
    for i, (big, small) in enumerate(rows):
        stat(d, 64, 222 + i * 74, big, small, ST["b"])
    brand(d, site)
    finish(img, out)


def site_url():
    return re.search(r"url:\s*'([^']+)'", (ROOT / "assets/js/config.js").read_text(encoding="utf-8")).group(1).rstrip("/")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", action="store_true", help="write assets/og-image.png")
    ap.add_argument("--sample", nargs="*", help="project ids to draw into /tmp/card-<id>.png")
    a = ap.parse_args()
    if a.site:
        site_card(site_url(), ROOT / "assets/og-image.png")
        print("Wrote assets/og-image.png")
    for pid in a.sample or []:
        card(pid, site_url(), Path(f"/tmp/card-{pid}.png"))
        print(f"Wrote /tmp/card-{pid}.png")
    if not a.site and a.sample is None:
        ap.print_help()
        sys.exit(1)


if __name__ == "__main__":
    main()
