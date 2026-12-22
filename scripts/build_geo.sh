#!/usr/bin/env bash
# Rebuild the map outlines in data/geo from DataMeet's state boundaries (CC BY 4.0),
# which follow India's official boundaries (Survey of India), including Ladakh and J&K.
# Source: https://github.com/datameet/maps (States/Admin2). Those shapes count harbours, creeks and lagoons as land,
# so the last step cuts the water out of states.json with OpenStreetMap (ODbL); mask.json keeps the
# official outline, plus the redrawn shore of the cities listed there.
# Needs Node.js (mapshaper), Python 3 with `pip install shapely numpy pmtiles mapbox-vector-tile`, and the
# pmtiles tool (https://github.com/protomaps/go-pmtiles/releases; set PMTILES=/path/to/pmtiles if it isn't on your PATH).
#
#   bash scripts/build_geo.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PMTILES="${PMTILES:-pmtiles}"
command -v "$PMTILES" >/dev/null || PMTILES="go-pmtiles"
command -v "$PMTILES" >/dev/null || { echo "Install the pmtiles tool first (see the top of this script)"; exit 1; }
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
# Coast: cut the sea, tidal creeks and lagoons out of the states, and redraw the shore around Mumbai
key=$(curl -fsSL https://build-metadata.protomaps.dev/builds.json | python3 -c 'import json,sys; print(json.load(sys.stdin)[-1]["key"])')
"$PMTILES" extract "https://build.protomaps.com/$key" "$tmp/water.pmtiles" --region=scripts/india-region.geojson --minzoom=10 --maxzoom=10
python3 scripts/cut_coast.py "$tmp/water.pmtiles" data/geo/states.json data/geo/mask.json
rm -rf "$tmp"
echo "Wrote data/geo/states.json and data/geo/mask.json"
