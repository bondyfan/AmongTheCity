"""Offline geometry pass for scripts/survey-piers.mjs. Coordinates in game metres."""
import json
import math
import sys
from shapely import LineString, Point, Polygon, STRtree, union_all, set_precision
from shapely.ops import nearest_points

source = json.load(sys.stdin)


def polygons(shape):
    if shape.geom_type == "Polygon":
        if shape.area > .4:
            yield shape
    elif hasattr(shape, "geoms"):
        for child in shape.geoms:
            yield from polygons(child)


def combine(items):
    return union_all(list(items), grid_size=.01)


def coord(p):
    return [round(a, 2) for a in p]


def outline(ring):
    return [coord(p) for p in list(ring.coords)[:-1]]


def waterbody(w):
    return Polygon(w["o"], w.get("i") or []).buffer(0)


def axis(p):
    pts = p.minimum_rotated_rectangle.exterior.coords
    return max(((b[0]-a[0], b[1]-a[1]) for a,b in zip(pts,pts[1:])), key=lambda d: math.hypot(*d))


def surface(t):
    return t.get("surface") or t.get("material") or ""


def width(t):
    try:
        return max(.85, min(8, float(t["width"].rstrip(" m").replace(",", "."))))
    except (ValueError, KeyError):
        if t.get("mooring") or t.get("highway") or t.get("leisure") == "marina":
            return 2.15
        return 1.65 if t.get("floating") == "yes" else 1.48


# Remove actual bridge decks and buildings. Leave the sailing line open,
# even where two outlines from different surveys no longer agree.
water = combine(waterbody(w) for w in source["water"])
obstacles = combine([
    *(Polygon(p).buffer(.12) for p in source["buildings"]),
    *(LineString(p).buffer((w or 2)*.5, cap_style="flat") for p,w in source["roads"]),
    *(LineString(p).buffer(2.6) for p in source["channels"]),
])
bank = water.boundary
margin = water.buffer(1.65, quad_segs=3)
approach = water.buffer(.96, quad_segs=3)
shapes, records = [], []
for f in source["features"]:
    paths = f["paths"]
    if f["area"]:
        # Even/odd nesting also handles disjoint outers and islands in holes.
        shape = Polygon()
        for ring in paths:
            shape = shape.symmetric_difference(Polygon(ring).buffer(0))
    elif len(paths[0]) > 1:
        shape = LineString(paths[0]).buffer(width(f["t"])/2, cap_style="flat", join_style="mitre", mitre_limit=1.6)
    else:
        # A point gives neither an axis nor a length. Only use isolated points
        # on an unambiguous bank and never turn one into a long breakwater.
        pt = Point(paths[0][0])
        if pt.distance(bank) > 3 or any(pt.distance(p) < 3 for p in shapes):
            continue
        a, b = nearest_points(approach.boundary, pt)[0], nearest_points(water.buffer(-2).boundary, pt)[0]
        if a.distance(b) > 5 or a.distance(b) < 1:
            continue
        shape = LineString([a,b]).buffer(.69, cap_style="flat")
    shapes.append(shape)
    records.append(f)

index = STRtree(shapes)
# Union at junctions before laying planks, especially T heads and marina
# fingers. Only extend a whole connected deck, never each individual jetty.
# Preserve short, mapped onshore platforms and their open wells. Limit
# approaches on long line features to the immediate shore.
aprons = combine(s for f,s in zip(records,shapes) if f["area"])
parts = combine(shapes).intersection(margin.union(aprons.intersection(water.buffer(5)))).difference(obstacles)
entry_zone = approach.boundary.difference(obstacles.buffer(.8))
dry = water.buffer(.45).union(obstacles.buffer(.4))
pieces = list(polygons(parts))
nearby = STRtree(pieces)
# When a mapped path terminates on a pier, its last metres are the
# gangway. A normal pavement would extend straight out into the air.
access = {}
for path,w in source["footways"]:
    for reverse in [False, True]:
        road = LineString(path[::-1] if reverse else path)
        end = Point(road.coords[0])
        candidates = nearby.query(end, predicate="dwithin", distance=.28)
        if not len(candidates) or not water.contains(end):
            continue
        crossings = road.intersection(approach.boundary)
        if crossings.is_empty:
            continue
        shore = nearest_points(end,crossings)[1]
        run = road.project(shore)
        if not .9 < run < 16 or run > end.distance(shore)+.65:
            continue
        for k in candidates:
            core = pieces[k].buffer(-.27)
            if core.is_empty:
                continue
            tip = nearest_points(core,end)[0]
            link = LineString([shore,tip]).buffer(max(.81,min(1.3,(w or 1.8)*.5)),cap_style="flat")
            if link.intersects(obstacles):
                continue
            access.setdefault(k,[]).append((link,path,reverse,run))

connected = []
trim = []
for k, p in enumerate(pieces):
    wet = p.intersection(water)
    if wet.area < .5:
        continue
    core = p.buffer(-.39)
    if core.is_empty:
        core = p.buffer(-.19)
    if core.is_empty:
        continue
    land = core.difference(dry)
    if k in access:
        for link,path,reverse,run in access[k]:
            if p.union(link).geom_type != "Polygon":
                continue
            p = p.union(link)
            trim.append((path,reverse,run,link.representative_point()))
    elif land.is_empty:
        end, start = nearest_points(core, entry_zone)
        # No invented crossings to distant floating pontoons. A short ramp
        # corrects for simplification of the game's shore and reaches dry soil.
        if start.distance(end) > 10:
            continue
        link = LineString([start,end]).buffer(.66, cap_style="flat")
        if link.intersects(obstacles) or any(i!=k and link.intersection(pieces[i]).area > .02 for i in nearby.query(link)):
            continue
        p = p.union(link)
        if p.geom_type != "Polygon":
            continue
    connected.append(p)

# Close overlaps between neighbouring gangways too. Keep the final outlines
# and all contacts at the same centimetre precision as the supplement.
decks = []
for p in polygons(combine(connected)):
    ids = sorted(int(i) for i in index.query(p) if p.intersection(shapes[i]).area > .06)
    if not ids:
        continue
    land = p.buffer(-.21).difference(dry)
    if land.is_empty:
        continue
    start = max(polygons(land), key=lambda a:a.area, default=land).representative_point()
    p = set_precision(p, .01)
    if p.geom_type != "Polygon" or not p.is_valid:
        continue
    wet = p.intersection(water)
    if wet.area < .5:
        continue
    deep = wet.buffer(-.24)
    sample = (wet if deep.is_empty else deep).representative_point()
    dx,dz = axis(shapes[max(ids,key=lambda i: shapes[i].area)])
    if (sample.x-start.x)*dx + (sample.y-start.y)*dz < 0:
        dx,dz = -dx,-dz
    tags = [records[i]["t"] for i in ids]
    material = next((surface(t) for t in tags if surface(t)), "")
    floating = any(t.get("floating")=="yes" for t in tags)
    urban = p.area > 125 or any(t.get("mooring") in ("ferry","yes") or t.get("leisure")=="marina" for t in tags)
    if material == "metal":
        kind = "metal"
    elif material in ("concrete","paved") or (not material and urban and not floating):
        kind = "concrete"
    else:
        kind = "wood"
    deck = dict(ids=sorted(records[i]["id"] for i in ids), o=outline(p.exterior),
                bank=coord(start.coords[0]), wet=coord(sample.coords[0]),
                angle=round(math.atan2(dz,dx),6), material=kind)
    if floating:
        deck["floating"] = True
    if p.interiors:
        deck["i"] = [outline(h) for h in p.interiors]
    decks.append(deck)

cuts = {}
accepted = STRtree([Polygon(d["o"],d.get("i")) for d in decks])
for path,reverse,run,mid in trim:
    if len(accepted.query(mid, predicate="intersects")):
        key = ",".join(str(round(x*10)) for p in (path[0],path[-1]) for x in p)
        cuts.setdefault(key,[0,0])[int(reverse)] = round(run-.06,2)
json.dump(dict(decks=sorted(decks, key=lambda a:(a["ids"],a["bank"])), cuts=cuts), sys.stdout)
