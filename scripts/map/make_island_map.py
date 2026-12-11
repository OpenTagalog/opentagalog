"""Builds the simplified island-group map used on the Help page.

Input:  Natural Earth "Admin 1 - States, Provinces" (10m), public domain, https://www.naturalearthdata.com/
        file ne_10m_admin_1_states_provinces.zip (extract it, point DATA at the .shp without extension).
Output: website/opentagalog/src/lib/ph-islands.json with one SVG path per island group (Luzon, Visayas, Mindanao).

Usage:  pip install pyshp shapely
        python scripts/map/make_island_map.py path/to/ne_10m_admin_1_states_provinces

Provinces are grouped by the region names in the data, following the official island groups
(the MIMAROPA and Bicol regions belong to the Luzon group). Tiny islets are dropped and the outline simplified.
"""
import json
import math
import sys
from pathlib import Path

import shapefile
from shapely.geometry import shape
from shapely.ops import unary_union

DATA = sys.argv[1]
OUT = Path(__file__).resolve().parents[2] / "website/opentagalog/src/lib/ph-islands.json"

GROUPS = {
    "luzon": ["Ilocos", "Cordillera", "Cagayan Valley", "Central Luzon", "CALABARZON", "MIMAROPA", "Bicol", "National Capital"],
    "visayas": ["Western Visayas", "Central Visayas", "Eastern Visayas"],
    "mindanao": ["Zamboanga Peninsula", "Northern Mindanao", "Davao", "SOCCSKSARGEN", "Dinagat Islands", "Autonomous Region in Muslim Mindanao"],
}
# Where Tagalog is the mother tongue (draft, from Wikipedia's article on the Tagalog language: Metro Manila, Aurora, Bataan,
# Batangas, Bulacan, Cavite, Laguna, Nueva Ecija, Quezon and Rizal, plus Marinduque and Mindoro).
TAGALOG_REGION_PREFIXES = ["National Capital", "CALABARZON"]
TAGALOG_PROVINCES = ["Aurora", "Bataan", "Bulacan", "Nueva Ecija", "Marinduque", "Mindoro Occidental", "Mindoro Oriental"]
MIN_AREA = 0.004  # square degrees; drops very small islets
TOLERANCE = 0.012  # degrees; outline simplification
WIDTH = 480

reader = shapefile.Reader(DATA)
fields = [f[0] for f in reader.fields[1:]]
parts = {g: [] for g in GROUPS}
tagalog_parts = []
for sr in reader.shapeRecords():
    rec = dict(zip(fields, sr.record))
    if rec["admin"] != "Philippines":
        continue
    if rec["name"] in TAGALOG_PROVINCES or any(str(rec["region"]).startswith(p) for p in TAGALOG_REGION_PREFIXES):
        tagalog_parts.append(shape(sr.shape.__geo_interface__))
    for group, prefixes in GROUPS.items():
        if any(str(rec["region"]).startswith(p) for p in prefixes):
            parts[group].append(shape(sr.shape.__geo_interface__))
            break
    else:
        raise SystemExit(f"unassigned region: {rec['region']}")

merged = {g: unary_union(ps).buffer(0) for g, ps in parts.items()}
tagalog_area = unary_union(tagalog_parts).buffer(0)
minx = min(m.bounds[0] for m in merged.values())
miny = min(m.bounds[1] for m in merged.values())
maxx = max(m.bounds[2] for m in merged.values())
maxy = max(m.bounds[3] for m in merged.values())
k = math.cos(math.radians((miny + maxy) / 2))  # keep shapes from looking stretched
scale = WIDTH / ((maxx - minx) * k)
height = round((maxy - miny) * scale)

def project(x, y):
    return ((x - minx) * k * scale, (maxy - y) * scale)

def path(geom):
    polys = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
    d = []
    for p in polys:
        if p.area < MIN_AREA:
            continue
        p = p.simplify(TOLERANCE, preserve_topology=True)
        if p.is_empty:
            continue
        for ring in [p.exterior]:
            pts = [project(x, y) for x, y in ring.coords]
            d.append("M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + "Z")
    return "".join(d)

def label_point(geom):
    polys = list(geom.geoms) if geom.geom_type == "MultiPolygon" else [geom]
    biggest = max(polys, key=lambda p: p.area)
    pt = biggest.representative_point()
    x, y = project(pt.x, pt.y)
    return {"x": round(x), "y": round(y)}

result = {
    "width": WIDTH,
    "height": height,
    "groups": {g: path(m) for g, m in merged.items()},
    "tagalog": path(tagalog_area),
    "labels": {g: label_point(m) for g, m in merged.items()},
}
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
print({g: len(d) for g, d in result["groups"].items()}, "size", OUT.stat().st_size, "bytes", "view", WIDTH, height)
