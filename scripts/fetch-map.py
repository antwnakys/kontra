"""Builds src/world/athens/map.json: streets and buildings around Syntagma.

The data is OpenStreetMap data (ODbL), read from Overture Maps, which publishes
it as files that need no account. Run this only to refresh the map:

    pip install pyarrow shapely
    python scripts/fetch-map.py

All coordinates in the result are metres from the centre: x = east, z = south.
"""

import json
import math
import os
import sys
from pathlib import Path

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import pyarrow.parquet as pq
import shapely
from shapely import affinity
from shapely.geometry import Point, Polygon, box
from shapely.ops import substring, unary_union

RELEASE = "2026-12-16.0"
CENTRE = (23.7348, 37.9755)  # Syntagma square
METRES_PER_LAT = 110990.0
METRES_PER_LON = 111320.0 * math.cos(math.radians(CENTRE[1]))
# The part you can drive in: left, top, right, bottom.
PLAY = box(-480, -470, 480, 450)
TILE = 120

OUTPUT = Path(__file__).parent.parent / "src/world/athens/map.json"
CACHE = Path(os.environ.get("MAP_CACHE", Path(__file__).parent / ".map-cache"))

ROAD_WIDTH = {
    "trunk": 14, "primary": 14, "secondary": 11, "tertiary": 9, "unclassified": 7,
    "residential": 7, "living_street": 6, "service": 4.5,
}
FLOOR_HEIGHT = 3.2
GREEN = {"park", "garden", "grass", "wood", "forest", "scrub", "heath", "orchard", "greenfield"}
PAVED = {"plaza", "pedestrian"}


def load(theme, kind):
    """Downloads one Overture layer for our area, or reuses the saved copy."""
    saved = CACHE / f"{kind}.parquet"
    if not saved.exists():
        half = (560 / METRES_PER_LON, 520 / METRES_PER_LAT)
        s3 = fs.S3FileSystem(
            anonymous=True, region="us-west-2", proxy_options=os.environ.get("HTTPS_PROXY")
        )
        data = ds.dataset(
            f"overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={kind}/",
            filesystem=s3, format="parquet",
        )
        inside = (
            (pc.field("bbox", "xmin") < CENTRE[0] + half[0])
            & (pc.field("bbox", "xmax") > CENTRE[0] - half[0])
            & (pc.field("bbox", "ymin") < CENTRE[1] + half[1])
            & (pc.field("bbox", "ymax") > CENTRE[1] - half[1])
        )
        CACHE.mkdir(parents=True, exist_ok=True)
        pq.write_table(data.to_table(filter=inside), saved)
    rows = pq.read_table(saved).to_pylist()
    for row in rows:
        row["shape"] = to_metres(shapely.from_wkb(row["geometry"]))
        row["name"] = (row.get("names") or {}).get("primary")
    # Keep only OpenStreetMap, so that one license covers the whole file.
    return [r for r in rows if r["sources"][0]["dataset"] == "OpenStreetMap"]


def to_metres(shape):
    moved = affinity.translate(shape, -CENTRE[0], -CENTRE[1])
    return affinity.scale(moved, METRES_PER_LON, -METRES_PER_LAT, origin=(0, 0))


def polygons(shape):
    """Every polygon inside a shape, whatever kind of collection it is."""
    if shape.geom_type == "Polygon":
        return [shape] if shape.area > 0.3 else []
    return [p for part in getattr(shape, "geoms", []) for p in polygons(part)]


def flat(coordinates):
    return [round(value, 1) for point in coordinates for value in point[:2]]


def seeded(shape):
    """A number from 0 to 1 that is always the same for the same building."""
    c = shape.centroid
    return math.modf(abs(math.sin(c.x * 12.9898 + c.y * 78.233)) * 43758.5453)[0]


def build_roads(segments):
    """Splits streets at every junction, so that they form a network."""
    nodes, edges = {}, []
    for segment in segments:
        width = ROAD_WIDTH.get(segment["class"])
        skip = segment["subclass"] in ("parking_aisle", "driveway")
        if segment["subtype"] != "road" or width is None or skip:
            continue
        if any((rule["value"] or 0) < 0 for rule in segment["level_rules"] or []):
            continue  # tunnels
        one_way = any(
            rule["access_type"] == "denied"
            and (rule["when"] or {}).get("heading") == "backward"
            and not (rule["when"] or {}).get("mode")
            for rule in segment["access_restrictions"] or []
        )
        joints = sorted(segment["connectors"], key=lambda c: c["at"])
        for start, end in zip(joints, joints[1:]):
            line = substring(segment["shape"], start["at"], end["at"], normalized=True)
            keys = [start["connector_id"], end["connector_id"]]
            if not PLAY.contains(line):
                # Cut streets at the edge of the map; the cut end becomes a dead end.
                first, last = Point(line.coords[0]), Point(line.coords[-1])
                keys = [key if PLAY.contains(point) else f"{key}-{segment['id']}-cut"
                        for key, point in zip(keys, (first, last))]
                line = line.intersection(PLAY)
            if line.geom_type != "LineString" or line.length < 1:
                continue
            line = line.simplify(0.3)
            ids = [nodes.setdefault(key, len(nodes)) for key in keys]
            edges.append({
                "from": ids[0], "to": ids[1], "name": segment["name"] or "",
                "width": width, "oneWay": one_way, "points": flat(line.coords), "line": line,
            })
    return edges


def building_style(row, area):
    kind, name = row["class"], row["name"] or ""
    x, z = row["shape"].centroid.coords[0]
    if "Βουλή των Ελλήνων" in name or kind == "parliament":
        return "landmark", 19
    if "Ζάππειο" in name:
        return "neoclassical", 12
    if kind in ("church", "cathedral", "chapel"):
        return "church", 16 if kind == "cathedral" else 8
    old_town = x < -60 and z > 60  # Plaka
    floors = row["num_floors"]
    chance = seeded(row["shape"])
    if not floors:
        if area < 40:
            floors = 1
        elif old_town:
            floors = 2 + int(chance * 2)
        else:
            floors = 5 + int(chance * 4)
    height = row["height"] or floors * FLOOR_HEIGHT + 1
    if kind in ("university", "museum", "library", "government"):
        return "neoclassical", max(height, 11)
    if floors <= 3:
        return "neoclassical", height
    return ("office" if chance > 0.78 else "flats"), height


def build_buildings(rows):
    result, shapes = [], []
    for row in rows:
        for shape in polygons(row["shape"]):
            shape = Polygon(shape.exterior).simplify(0.4).buffer(0)
            if shape.geom_type != "Polygon" or shape.area < 12 or not PLAY.intersects(shape):
                continue
            shape = shapely.geometry.polygon.orient(shape)
            style, height = building_style(row, shape.area)
            result.append({
                "style": style, "height": round(height, 1),
                "points": flat(shape.exterior.coords[:-1]),
            })
            shapes.append(shape)
    return result, shapes


def cut_into_tiles(layers):
    """Splits the ground into squares, so the game can skip what is out of view."""
    tiles = []
    left, top, right, bottom = (int(v) for v in PLAY.bounds)
    for x in range(left, right, TILE):
        for z in range(top, bottom, TILE):
            square = box(x, z, min(x + TILE, right), min(z + TILE, bottom))
            tile = {}
            for name, shape in layers.items():
                parts = polygons(shapely.intersection(shape, square))
                tile[name] = [
                    [flat(ring.coords[:-1]) for ring in (part.exterior, *part.interiors)]
                    for part in parts
                ]
            tiles.append(tile)
    return tiles


def main():
    segments = load("transportation", "segment")
    land_use, land = load("base", "land_use"), load("base", "land")
    things = load("base", "infrastructure")
    roads = build_roads(segments)
    buildings, footprints = build_buildings(load("buildings", "building"))
    solid = shapely.make_valid(unary_union(footprints))

    road = unary_union([r["line"].buffer(r["width"] / 2) for r in roads])
    road = shapely.simplify(road.difference(solid), 0.25)
    walk_lines = [
        s["shape"].buffer(3) for s in segments if s["class"] == "pedestrian"
    ]
    areas = [row for row in land_use + land if "Polygon" in row["shape"].geom_type]
    stone = unary_union(walk_lines + [r["shape"].buffer(0) for r in areas if r["class"] in PAVED])
    stone = shapely.simplify(stone.difference(unary_union([road, solid])), 0.25)
    green = unary_union([r["shape"].buffer(0) for r in areas if r["class"] in GREEN])
    green = shapely.simplify(green.difference(unary_union([road, solid, stone])), 0.25)
    pavement = PLAY.difference(unary_union([road, stone, green]))

    crossings = [
        {"points": flat((line.coords[0], line.coords[-1]))}
        for s in segments
        if s["subclass"] == "crosswalk" and PLAY.contains(line := s["shape"]) and line.length < 30
    ]
    trees = [
        flat([row["shape"].coords[0]]) for row in land
        if row["class"] == "tree" and PLAY.contains(row["shape"])
        and not road.contains(row["shape"]) and not solid.contains(row["shape"])
    ]
    result = {
        "license": "© OpenStreetMap contributors, ODbL 1.0, via Overture Maps " + RELEASE,
        "bounds": [int(v) for v in PLAY.bounds],
        "roads": [{k: v for k, v in r.items() if k != "line"} for r in roads],
        "buildings": buildings,
        "crossings": crossings,
        "trees": trees,
        "tiles": cut_into_tiles(
            {"road": road, "stone": stone, "green": green, "pavement": pavement}
        ),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    print(f"{len(roads)} streets, {len(buildings)} buildings, {len(trees)} trees, "
          f"{len(crossings)} crossings, {OUTPUT.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    sys.exit(main())
