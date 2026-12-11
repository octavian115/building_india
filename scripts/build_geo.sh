#!/usr/bin/env bash
# Rebuild the map outlines in data/geo from DataMeet's state boundaries (CC BY 4.0),
# which follow India's official boundaries (Survey of India), including Ladakh and J&K.
# Source: https://github.com/datameet/maps (States/Admin2). Needs Node.js (mapshaper) and Python 3.
#
#   bash scripts/build_geo.sh
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
base=https://raw.githubusercontent.com/datameet/maps/master/States
for e in shp dbf shx prj; do curl -fsSL "$base/Admin2.$e" -o "$tmp/Admin2.$e"; done
# States: drop specks under 1 km², simplify to about 600 m, rename to the names the site uses
npx -y mapshaper "$tmp/Admin2.shp" -filter-islands min-area=1km2 -simplify interval=600 \
  -each 'st_nm = ST_NM.replace(/ & /g, " and ").replace(/^Andaman and Nicobar$/, "Andaman and Nicobar Islands")' \
  -filter-fields st_nm \
  -o data/geo/states.json format=geojson precision=0.001
# India outline (all states merged), used to dim everything outside India on the base map
npx -y mapshaper data/geo/states.json -dissolve \
  -o "$tmp/outline.json" format=geojson precision=0.001
python3 - "$tmp/outline.json" data/geo/mask.json <<'PY'
import json, sys
g = json.load(open(sys.argv[1]))
geom = g["features"][0]["geometry"] if "features" in g else g["geometries"][0]
polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]]
holes = [p[0][::-1] for p in polys]  # every outer ring of India becomes a hole
json.dump({"type": "Feature", "properties": {"about": "Everything outside India's official boundary. Built by scripts/build_geo.sh from DataMeet (CC BY 4.0)."},
           "geometry": {"type": "Polygon", "coordinates": [world] + holes}}, open(sys.argv[2], "w"), separators=(",", ":"))
PY
rm -rf "$tmp"
echo "Wrote data/geo/states.json and data/geo/mask.json"
