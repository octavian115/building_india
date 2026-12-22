#!/usr/bin/env python3
"""Cut the sea out of the state shapes, so harbours, creeks and lagoons show as water.

DataMeet's state boundaries are administrative: they run around the outside of bays, so
Mumbai harbour, Thane creek or Chilika lake count as land. This takes the water from
OpenStreetMap (zoom 10 of the Protomaps build) and removes it from the states: the sea itself,
plus tidal creeks, river mouths and lagoons that join it and are wider than about 150 m.

Only the coast changes. The land borders with other countries stay exactly as DataMeet draws
them, including where they reach the sea (Sir Creek and the Sundarbans).

The outlines are also only good to about 600 m. Around the cities in DETAIL the shore itself is redrawn
from OpenStreetMap, so roads along it sit on land. That land is opened up in mask.json too.

    python3 scripts/cut_coast.py water.pmtiles data/geo/states.json data/geo/mask.json

Called by scripts/build_geo.sh, which makes water.pmtiles. Run it once per fresh states.json.
Needs: pip install shapely numpy pmtiles mapbox-vector-tile
"""
import gzip, json, sys
from multiprocessing import Pool

import mapbox_vector_tile
import numpy as np
import shapely
from pmtiles.reader import MmapSource, all_tiles
from shapely.geometry import box, shape

INLAND = {"water", "riverbank", "dock", "basin", "lake"}  # Protomaps kinds that can be a creek or lagoon
REACH = 40       # km inland that a creek or river mouth is followed
HALF = 0.075     # km: water narrower than twice this is left as land
MIN_WATER = 2.0  # km²: smaller pieces of water are left as land
MIN_LAND = 0.5   # km²: smaller islands left over by the cut are dropped
SMOOTH = 0.15    # km: detail of the new coastline
# Left as DataMeet draws them. The Rann of Kutch and Sir Creek: OpenStreetMap maps the salt flats there as sea,
# right across the border. The Sundarbans: the border with Bangladesh runs down the middle of a river.
RANN = (67.8, 23.35, 71.6, 24.8)
SUNDARBANS, BAND = (88.8, 21.4, 89.2, 22.4), 3  # only this many km either side of the outline
# Cities whose whole shoreline is redrawn: state and area. Keep areas well away from other countries.
DETAIL = {"Maharashtra": (72.7, 18.87, 73.06, 19.34)}  # Mumbai and its harbour
FINE_HALF, FINE_SMOOTH, FINE_WATER, FINE_LAND = 0.06, 0.03, 0.5, 0.1  # as HALF, SMOOTH, MIN_WATER and MIN_LAND, inside those areas
LON0, KX, KY = 82.0, 111.32, 110.8


def to_km(a):  # equal-area (sinusoidal) kilometres, good enough for widths and areas
    return np.column_stack([(a[:, 0] - LON0) * KX * np.cos(np.radians(a[:, 1])), a[:, 1] * KY])


def to_deg(a):
    lat = a[:, 1] / KY
    return np.column_stack([a[:, 0] / (KX * np.cos(np.radians(lat))) + LON0, lat])


def project(g):
    return shapely.make_valid(shapely.transform(g, to_km))


def polys(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon"]


def open_up(g, r):  # drop everything narrower than 2r
    return g.buffer(-r, quad_segs=2).buffer(r, quad_segs=2)


def tile_water(tile):
    (z, x, y), data = tile
    layer = mapbox_vector_tile.decode(gzip.decompress(data), default_options={"y_coord_down": True}).get("water")
    sea, inland = [], []
    if layer:
        n, size = 2 ** z, layer["extent"]

        def lonlat(a):
            return np.column_stack([(x + a[:, 0] / size) / n * 360 - 180,
                                    np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + a[:, 1] / size) / n))))])
        for q in layer["features"]:
            kind = q["properties"].get("kind")
            if "Polygon" in q["geometry"]["type"] and (kind == "ocean" or kind in INLAND):
                (sea if kind == "ocean" else inland).append(project(shapely.transform(shape(q["geometry"]), lonlat)))
    return sea, inland


def read_water(path):
    with open(path, "rb") as f, Pool() as pool:
        tiles = pool.map(tile_water, all_tiles(MmapSource(f)), chunksize=50)
    return shapely.union_all([g for s, _ in tiles for g in s]), [g for _, i in tiles for g in i]


def tidal_water(sea, inland):
    """The sea, and every creek, river mouth and lagoon that joins it."""
    reach = shapely.simplify(sea, 1).buffer(REACH, quad_segs=4)
    shapely.prepare(reach)
    # a hair of overlap closes the seams between tiles
    near = [shapely.simplify(g, .03).buffer(.03, quad_segs=1) for g in inland if g.area > .02 and reach.intersects(g)]
    touch = shapely.simplify(sea, .3).buffer(.3, quad_segs=2)
    shapely.prepare(touch)
    return [shapely.intersection(p, reach) for p in polys(shapely.union_all(near)) if touch.intersects(p)]


def fine_shore(area, water):
    """Everything in the area that is not water, in finer detail than the rest of the coast."""
    around = area.buffer(2)
    near = shapely.union_all([shapely.intersection(g, around) for g in water if around.intersects(g)])
    land = shapely.difference(area.buffer(1), shapely.union_all([p for p in polys(open_up(near, FINE_HALF)) if p.area >= FINE_WATER]))
    land = shapely.intersection(shapely.simplify(land, FINE_SMOOTH), area)
    return shapely.union_all([p for p in polys(land) if p.area >= FINE_LAND])


def widen_mask(path, shores):
    """Let the redrawn shores show through the mask; the rest of the official outline stays as it is."""
    mask = json.load(open(path))
    world, *holes = mask["geometry"]["coordinates"]
    for shore in shores:
        shore = shapely.transform(shore, to_deg)
        touching = [h for h in holes if shape({"type": "Polygon", "coordinates": [h]}).intersects(shore)]
        merged = shapely.union_all([shapely.make_valid(shape({"type": "Polygon", "coordinates": [h]})) for h in touching] + [shore])
        holes = [h for h in holes if h not in touching]
        holes += [[[round(x, 4), round(y, 4)] for x, y in p.exterior.coords] for p in polys(merged)]
    mask["geometry"]["coordinates"] = [world, *holes]
    json.dump(mask, open(path, "w"), separators=(",", ":"))


def main(water_path, states_path, mask_path):
    data = json.load(open(states_path))
    states = [project(shape(f["geometry"])) for f in data["features"]]
    sea, inland = read_water(water_path)
    creeks = tidal_water(sea, inland)
    outline = shapely.union_all(states).boundary
    border = shapely.intersection(outline, project(box(*SUNDARBANS))).buffer(BAND)
    keep = shapely.union_all([project(shapely.segmentize(box(*RANN), .1)), border])

    shores = []
    for f, land in zip(data["features"], states):
        around = shapely.simplify(land, .5).buffer(2, quad_segs=2)
        shapely.prepare(around)
        if not around.intersects(sea):
            continue
        water = shapely.union_all([shapely.intersection(g, around) for g in (sea, *creeks) if around.intersects(g)])
        water = shapely.simplify(shapely.difference(open_up(water, HALF), keep), SMOOTH)
        # real inlets only: skip the thin slivers where two drawings of an open beach disagree
        inside = shapely.intersection(water, land)
        inlets = [p for p in polys(open_up(inside, HALF)) if p.area >= MIN_WATER]
        if not inlets:
            continue
        cut = shapely.intersection(shapely.union_all(inlets).buffer(.3), water)
        left = shapely.difference(land, cut)
        # keep the small islands that were already there, drop crumbs made by the cut
        small = shapely.union_all([p for p in polys(land) if p.area < 2 * MIN_LAND])
        parts = [p for p in polys(left) if p.area >= MIN_LAND or (p.area > 0 and p.intersects(small))]
        name = f["properties"]["st_nm"]
        if name in DETAIL:
            area = project(shapely.segmentize(box(*DETAIL[name]), .02))
            shores.append(fine_shore(area, [sea, *creeks]))
            parts = polys(shapely.union_all([shapely.difference(shapely.MultiPolygon(parts), area), shores[-1]]))
        geom = shapely.transform(shapely.MultiPolygon(parts), to_deg)
        geom = shapely.make_valid(shapely.set_precision(geom, 1e-4))
        f["geometry"] = json.loads(shapely.to_geojson(shapely.MultiPolygon(polys(geom))), parse_float=lambda v: round(float(v), 4))
        print(f"{name}: {land.area - sum(p.area for p in parts):,.0f} km² of water cut out")
    widen_mask(mask_path, shores)
    json.dump(data, open(states_path, "w"), separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main(*sys.argv[1:4])
