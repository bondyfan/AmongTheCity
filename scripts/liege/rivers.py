"""Close clipped riverbanks OUTSIDE the playable grid, then clip to the grid."""
import json
from pathlib import Path
import sys
import shapely as sh

src, dest = map(Path, sys.argv[1:3])
dest.mkdir()
# Sixteen full tiles and a narrow collar. Coordinates are WGS84 like the input.
clip = sh.box(5.398, 50.539, 5.672, 50.713)


def polygons(members):
    pieces = []
    for m in members:
        pieces.append(sh.LineString([(p['lon'], p['lat']) for p in m['geometry']]))
    if not pieces:
        return []
    out = []
    for line in sh.get_parts(sh.line_merge(sh.MultiLineString(pieces))):
        if line.is_closed:
            polygon = sh.Polygon(line)
        else:
            # Meuse, Ourthe and Albert Canal. The two cut ends are both
            # beyond the SAME edge. Never bridge two banks across the city.
            a, b = sh.Point(line.coords[0]), sh.Point(line.coords[-1])
            if sh.LineString([a,b]).intersects(clip):
                raise ValueError(f'Cannot close banks {a} {b}')
            polygon = sh.Polygon(line.coords)
        out.append(sh.make_valid(polygon).intersection(clip))
    return out


def clipped(e):
    sides = e['members']
    outer = polygons([m for m in sides if m['role'] != 'inner'])
    inner = polygons([m for m in sides if m['role'] == 'inner'])
    water = sh.union_all(outer).difference(sh.union_all(inner))
    for poly in sh.get_parts(water):
        if poly.geom_type != 'Polygon' or poly.is_empty:
            continue
        def member(ring, role):
            return dict(type='way', role=role, geometry=[dict(lon=x, lat=y) for x,y in ring.coords])
        rings = [member(poly.exterior, 'outer')] + [member(h, 'inner') for h in poly.interiors]
        yield dict(e, members=rings)


for file in src.glob('*.json'):
    target = dest/file.name
    if file.name == '_routes.json':
        target.write_bytes(file.read_bytes())
        continue
    tile = json.loads(file.read_bytes())
    result = []
    for e in tile['elements']:
        if e['type']=='relation' and e['tags'].get('natural')=='water':
            result.extend(clipped(e))
        else:
            result.append(e)
    target.write_text(json.dumps(dict(tile,elements=result),separators=(',',':'),ensure_ascii=False))
