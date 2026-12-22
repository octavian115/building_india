#!/usr/bin/env python3
"""Download the project photos listed in data/photos.json and make the two sizes the site shows.

Each entry names its original file and its reuse terms. For every project without a picture yet this
writes assets/photos/<id>.webp (project page, up to 1280 px wide) and assets/photos/<id>-s.webp (cards,
640 px). The pictures are kept in git, so the site never loads them from someone else's server.

    python3 scripts/fetch_photos.py            # only the missing ones
    python3 scripts/fetch_photos.py dme mpe    # these again

Pictures from PIB explainers and magazines sit inside a PDF; those were cut out by hand and are skipped.

One request at a time, with a pause. If a server says "too many requests" the script stops there and
prints how long to wait; run it again later and it carries on.
"""
import io
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/photos"
UA = "photo-fetch/1.0 (static site; a few openly licensed photos)"


def main():
    items = json.loads((ROOT / "data/photos.json").read_text(encoding="utf-8"))["items"]
    only = sys.argv[1:]
    todo = [p for p in items if (p["project"] in only if only else not (OUT / f"{p['project']}.webp").exists())]
    OUT.mkdir(parents=True, exist_ok=True)
    failed = 0
    for i, p in enumerate(todo):
        if p["original"].endswith(".pdf"):
            print(f"{p['project']}: from a PDF, cut the picture out of the page in 'source' by hand")
            continue
        if i:
            time.sleep(3)
        try:
            req = urllib.request.Request(p["original"], headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=90) as r:
                raw = r.read()
        except urllib.error.HTTPError as e:
            if e.code == 429:
                print(f"{p['project']}: too many requests, wait {e.headers.get('Retry-After', '?')} s. {len(todo) - i} left.")
                return 1
            print(f"{p['project']}: HTTP {e.code}")
            failed += 1
            continue
        except OSError as e:
            print(f"{p['project']}: {e}")
            failed += 1
            continue
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(raw))).convert("RGB")
        for name, w, q in ((f"{p['project']}.webp", 1280, 80), (f"{p['project']}-s.webp", 640, 76)):
            s = im.copy()
            s.thumbnail((w, 4000), Image.LANCZOS)
            s.save(OUT / name, "WEBP", quality=q, method=6)
        print(f"{p['project']}: {im.width}x{im.height}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
