#!/usr/bin/env python3
"""Refresh India's income per person from the World Bank API into data/macro.json.

Indicator NY.GNP.PCAP.CD = GNI per capita, Atlas method (current US$), the
measure the World Bank uses to sort countries into income groups.

Run:  python3 scripts/fetch_worldbank.py
The income-group thresholds change every 1 July. They are not in this API;
update income.thresholds_fy27 (and umic_line) by hand from
https://datahelpdesk.worldbank.org/knowledgebase/articles/906519 when they do.
"""
import json, sys, urllib.request
from datetime import date
from pathlib import Path

URL = ("https://api.worldbank.org/v2/country/IND/indicator/NY.GNP.PCAP.CD"
       "?format=json&per_page=100&date=2000:2030")
MACRO = Path(__file__).resolve().parent.parent / "data" / "macro.json"


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "building-india-data-refresh"})
    with urllib.request.urlopen(req, timeout=60) as r:
        payload = json.load(r)
    rows = [(int(x["date"]), round(x["value"])) for x in payload[1] if x.get("value") is not None]
    if not rows:
        sys.exit("World Bank returned no values; leaving macro.json unchanged")
    rows.sort()
    macro = json.loads(MACRO.read_text(encoding="utf-8"))
    inc = macro["income"]
    old = inc["india_gni_pc"]["value"], inc["india_gni_pc"]["year"]
    inc["series"] = [[y, v] for y, v in rows]
    inc["series_approx"] = False
    y, v = rows[-1]
    inc["india_gni_pc"].update({"value": v, "year": y})
    macro["updated"] = date.today().isoformat()
    MACRO.write_text(json.dumps(macro, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"GNI per capita: {old[0]} ({old[1]}) -> {v} ({y}); {len(rows)} years written")


if __name__ == "__main__":
    main()
