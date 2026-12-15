#!/usr/bin/env bash
# Cut each city in data/cities.json out of the latest Protomaps OpenStreetMap build, at zooms 10-15
# (zoom 15 is the only level that keeps almost every building). Output: data/cities/<id>.pmtiles,
# about 10-30 MB each. The deploy workflow runs this; run it yourself to try the 3D view locally.
# Needs the pmtiles tool: https://github.com/protomaps/go-pmtiles/releases (or `go install github.com/protomaps/go-pmtiles@latest`).
set -euo pipefail
cd "$(dirname "$0")/.."
PMTILES="${PMTILES:-pmtiles}"
command -v "$PMTILES" >/dev/null || PMTILES="go-pmtiles"
KEY=$(curl -fsSL https://build-metadata.protomaps.dev/builds.json | python3 -c 'import json,sys; print(json.load(sys.stdin)[-1]["key"])')
echo "Protomaps build: $KEY"
mkdir -p data/cities
python3 -c 'import json; [print(c["id"], ",".join(map(str, c["bbox"]))) for c in json.load(open("data/cities.json"))["cities"]]' |
while read -r id bbox; do
  "$PMTILES" extract "https://build.protomaps.com/$KEY" "data/cities/$id.pmtiles" --bbox="$bbox" --minzoom=10 --maxzoom=15
  ls -lh "data/cities/$id.pmtiles"
done
