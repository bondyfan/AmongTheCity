"""Read-only surveys of pool footprints. See docs/POOLS.md for the source dates."""
import json
import math
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlencode

import osmium as osm
from shapely import LineString, Point, Polygon, get_parts, make_valid, polygonize, set_precision, union_all
from shapely.affinity import scale

GAME = Path('public/data/regions/cz')
ZURL = 'https://ags.cuzk.gov.cz/arcgis/rest/services/ZABAGED_POLOHOPIS/MapServer/107/query?'
KEYS = [('leisure','swimming_pool'), ('water','swimming_pool'), ('amenity','swimming_pool')]
# In these three partial overlaps the ZABAGED perimeter follows the visible
# rim and the OSM perimeter runs across the paving (ortho review, 2026-12-21).
PREFER_STATE = {
    'w51012312': 'z13659385389645824',
    'w981543359': 'z13753062132809728',
    'w1083949083': 'z37798818808332288',
}


def project(lon,lat):
    return (lon-15.7560881)*71648.57483619842, (50.0317084-lat)*111230.7183815363


def polygons(shape):
    if not shape.is_valid:
        shape = make_valid(shape)
    for p in get_parts(shape):
        if p.geom_type == 'Polygon' and p.area > .3:
            yield p
        elif p.geom_type == 'MultiPolygon':
            yield from polygons(p)


def osm_data(path):
    # Resolve only the ways and vertices used by basins. A country-wide node
    # location table would be much larger than the game data being collected.
    pts, ways, rels = {}, {}, {}
    points = []
    for e in osm.FileProcessor(path).with_filter(osm.filter.TagFilter(*KEYS)):
        tags = dict(e.tags)
        if e.is_node():
            points.append(('n'+str(e.id), Point(project(e.location.lon,e.location.lat)),tags))
        elif e.is_way():
            ways[e.id] = (tags,[n.ref for n in e.nodes])
        elif e.is_relation():
            rels[e.id] = (tags,[(m.ref,m.role) for m in e.members if m.type=='w'])
    members = {w for _,refs in rels.values() for w,_ in refs}
    print('OSM ways, relations, nodes',len(ways),len(rels),len(points),flush=True)
    for w in osm.FileProcessor(path,osm.osm.WAY).with_filter(osm.filter.IdFilter(members)):
        if w.id not in ways:
            ways[w.id] = (None,[n.ref for n in w.nodes])
    ids = {n for _,refs in ways.values() for n in refs}
    for n in osm.FileProcessor(path,osm.osm.NODE).with_filter(osm.filter.IdFilter(ids)):
        pts[n.id] = project(n.location.lon,n.location.lat)
    if ids-pts.keys() or members-ways.keys():
        raise ValueError('Incomplete extract')
    for rid,(tags,refs) in rels.items():
        def parts(inner):
            segments = [LineString([pts[n] for n in ways[w][1]]) for w,role in refs if (role=='inner')==inner]
            return union_all(list(get_parts(polygonize(segments))))
        shape = parts(False).difference(parts(True))
        if shape.is_empty:
            raise ValueError(f'No closed outer ring in relation {rid}')
        yield 'r'+str(rid),shape,tags
    for wid,(tags,refs) in ways.items():
        if not tags:
            continue
        if len(refs)<4 or refs[0]!=refs[-1]:
            print('non-area way',wid,len(refs))
            continue
        yield 'w'+str(wid),Polygon([pts[n] for n in refs]),tags
    yield from points


def zabaged(root):
    # ArcGIS limits a page to 2,000 features. Use a stable order and check
    # the number of unique records against the independent count.
    def query(**params):
        url = ZURL+urlencode(dict(f='json',where="podtypob_k='BA'",**params))
        data = json.loads(subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','60',url]))
        if 'error' in data:
            raise ValueError(data['error'])
        return data

    cache = root/'zabaged.json'
    if not cache.exists():
        total = query(returnCountOnly='true')['count']
        found = {}
        for start in range(0,total,2000):
            page = query(outSR=4326,outFields='fid_zbg,Shape_Area',orderByFields='OBJECTID',
                         resultRecordCount=2000,resultOffset=start,returnGeometry='true')
            for f in page['features']:
                found[f['attributes']['fid_zbg']] = f['geometry']['rings']
        if not total or len(found)!=total:
            raise ValueError('Incomplete ZABAGED query')
        cache.write_text(json.dumps(found))
    for fid,rings in json.loads(cache.read_text()).items():
        shape = Polygon()
        for ring in rings:
            part = Polygon([project(*p) for p in ring])
            shape = shape.symmetric_difference(make_valid(part))
        yield 'z'+fid,shape,{}


def kind(tags,p):
    if tags.get('location')=='indoor' or tags.get('indoor')=='yes':
        return 'indoor'
    if tags.get('location')=='roof' or tags.get('roof:pool')=='yes':
        return 'roof'
    if tags.get('location')=='overground' or tags.get('above_ground')=='yes':
        return 'raised'
    if tags.get('location') in ('underground','surface') or tags.get('above_ground')=='no':
        return 'flush'
    # A model choice only. The map often has no depth or construction type.
    return 'raised' if p.area < 30 and p.area*4*math.pi/p.length**2>.90 else 'flush'


def point_shape(point,tags):
    def dimension(name,default):
        try:
            n = float(tags.get(name,'').removesuffix(' m'))
            if 1 <= n <= 80:
                return n
        except ValueError:
            pass
        return default
    length = dimension('length',dimension('diameter',4))
    width = dimension('width',min(4,length))
    return scale(point.buffer(1,quad_segs=5),length/2,width/2)


def merge(records,tiles):
    groups = defaultdict(list)
    result = []
    tally = Counter()

    def bins(shape,pad=0):
        x,z,X,Z = shape.bounds
        for i in range(math.floor((x-pad)/50),math.floor((X+pad)/50)+1):
            for j in range(math.floor((z-pad)/50),math.floor((Z+pad)/50)+1):
                yield i,j

    def add(key,p,tags,mode=None):
        ref = p.representative_point()
        tile = f'{math.floor(ref.x/4800)}_{math.floor(ref.y/4800)}'
        if tile not in tiles:
            tally['off grid'] += 1
            return
        near = {n for cell in bins(p,2) for n in groups[cell]}
        for n in sorted(near):
            old_key,old,info = result[n]
            if p.distance(old)>1.5:
                continue
            overlap = p.intersection(old).area
            if PREFER_STATE.get(old_key)==key and overlap>.20*min(p.area,old.area):
                for cell in bins(old):
                    groups[cell].remove(n)
                for cell in bins(p):
                    groups[cell].append(n)
                info.update(key=key,tile=tile)
                result[n] = (key,p,info)
                tally['w']-=1
                tally['w duplicate']+=1
                tally['z']+=1
                return
            # A large state polygon may combine multiple adjacent OSM basins.
            # Keep the more detailed outlines, including mapped islands.
            if (overlap > .46*min(p.area,old.area) or
                (key[0]=='n' and (old.distance(ref)<1.5 or overlap>.05*p.area)) or
                (key[0]=='a' and p.distance(old)<.6)):
                tally[key[0]+' duplicate']+=1
                if key[0]=='n' and tags.get('access')=='private':
                    info['private']=True
                return
        info = dict(key=key,kind=mode or kind(tags,p),tile=tile)
        if tags.get('access')=='private':
            info['private']=True
        for cell in bins(p):
            groups[cell].append(len(result))
        result.append((key,p,info))
        tally[key[0]]+=1

    nodes = []
    for key,g,tags in records:
        if key.startswith('n'):
            nodes.append((key,g,tags))
            continue
        shapes = list(polygons(g))
        if not shapes:
            raise ValueError('Empty pool '+key)
        for i,p in enumerate(shapes):
            add(key+(f'.{i}' if i else ''),p,tags,tags.get('model'))
    for key,g,tags in nodes:
        add(key,point_shape(g,tags),tags)
    print('Survey',dict(tally))
    out = []
    for key,p,info in result:
        p = set_precision(p.simplify(.055),.1)
        if p.is_empty or p.geom_type!='Polygon':
            raise ValueError('Check rounded polygon '+key)
        info['o'] = list(p.exterior.coords)[:-1]
        if p.interiors:
            info['i'] = [list(h.coords)[:-1] for h in p.interiors]
        out.append(info)
    print('Locations',Counter(f['kind'] for f in out))
    return out


if __name__=='__main__':
    root = Path(sys.argv[1])
    path = Path(sys.argv[2])
    inputs = list(osm_data(path))
    inputs.extend(zabaged(root))
    for j,f in enumerate(json.loads(Path('scripts/pools/brozany.json').read_text())):
        inputs.append(('a'+str(j),Polygon(f['o']),f))
    manifest = json.loads((GAME/'manifest.json').read_text())
    tiles = {str(t['tx'])+'_'+str(t['tz']) for t in manifest['tiles']}
    out = merge(inputs,tiles)
    (root/'survey.json').write_text(json.dumps(out,separators=(',',':')))
