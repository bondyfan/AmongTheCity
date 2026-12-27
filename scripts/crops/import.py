"""Extract only crop groups and geometry from the public LPIS EPSG:4258 ZIP."""
from collections import Counter, defaultdict
from pathlib import Path
from struct import iter_unpack, pack, unpack, unpack_from
import gzip
import json
import math
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[2] / 'public/data/regions/cz'
GRID = json.loads((ROOT / 'manifest.json').read_text())
TILE = 9600
YEAR = 2026


def group(name):
    """IDs shared with calendar.js. Zero leaves the existing cover intact."""
    s = name.lower()
    winter = 'ozim' in s
    if s.startswith(('pšenice', 'ječmen', 'oves', 'žito', 'tritikale', 'triticale')):
        if s.startswith('ječmen') and winter:
            return 3
        return 1 if winter else 2
    if s.startswith('řepka'):
        return 4 if winter else 5
    if s.startswith('kukuřice'):
        return 7 if 'siláž' in s else 6
    if s.startswith('mák setý'):
        return 9 if winter else 8
    if s.startswith('slunečnice'):
        return 10
    if s.startswith(('cukrovka', 'řepa ')):
        return 11
    if s.startswith('brambor'):
        return 12
    if s.startswith(('sója', 'hrách', 'bob ', 'lupina', 'fazol', 'vikev')):
        return 13
    if s.startswith(('vojtěška', 'jetel', 'jetelotravní', 'vojtěškotravní')):
        return 14
    if s.startswith(('hořčice', 'ředkev olejná')):
        return 15
    if s.startswith(('čirok', 'proso')):
        return 16
    if s.startswith(('svazenka', 'pohanka', 'len setý')):
        return 17
    return 0


def column(dbf):
    n, header, size = unpack_from('<IHH', dbf.read(32), 4)
    descriptors = dbf.read(header-32)
    pos = 1
    for i in range(0, header-33, 32):
        length = descriptors[i+16]
        if descriptors[i:i+11].rstrip(b'\0') == b'PLOD_NAZE':
            return n, size, slice(pos, pos+length)
        pos += length
    raise ValueError('Missing PLOD_NAZE')


def project(lon, lat):
    return (round((lon-GRID['origin']['lon'])*GRID['mPerLon']*2),
            round((GRID['origin']['lat']-lat)*GRID['mPerLat']*2))


def simplify(ring):
    # Half-metre lattice. Only remove points along a straight run, preserving
    # right-angle turns, holes and narrow buffer strips.
    out = []
    for p in ring:
        if out and p == out[-1]:
            continue
        if len(out) >= 2:
            (x,z),(a,b) = out[-2:]
            dx, dz = p[0]-x, p[1]-z
            if (a-x)*dx+(b-z)*dz >= 0 and (a-p[0])*dx+(b-p[1])*dz <= 0 and \
                    ((a-x)*dz-(b-z)*dx)**2 <= .49*(dx*dx+dz*dz):
                out.pop()
        out.append(p)
    if out and out[0] == out[-1]:
        out.pop()
    return out


def encode(block, kind, index, packs):
    shape, _, _, _, _, parts, count = unpack_from('<IddddII', block)
    assert shape == 5
    start = [*unpack_from('<%dI' % parts,block,44),count]
    pts = [project(*p) for p in iter_unpack('<dd',block[44+4*parts:])]
    rings = [simplify(pts[a:b]) for a,b in zip(start,start[1:])]
    rings = [r for r in rings if len(r) >= 3]
    if not rings:
        return False
    xs,zs = zip(*(p for ring in rings for p in ring))
    # Continuous row direction across every tile, estimated from the boundary.
    edges = ((b[0]-a[0],b[1]-a[1]) for r in rings for a,b in zip(r,r[1:]+r[:1]))
    dx,dz = max(edges,key=lambda v:v[0]*v[0]+v[1]*v[1])
    angle = round(math.atan2(dz,dx)*256/math.pi) % 256
    seed = ((index*2654435761) >> 24) & 255
    tag = pack('<BBBH',kind,angle,seed,len(rings))
    # Signed quarter-tile-relative coordinates are avoided for large parcels.
    # First vertex is absolute, subsequent vertices are signed 16-bit deltas.
    record = bytearray(tag)
    for r in rings:
        record.extend(pack('<Iii',len(r),*r[0]))
        for a,b in zip(r,r[1:]):
            record.extend(pack('<hh',b[0]-a[0],b[1]-a[1]))
    for z in range(min(zs)//(2*TILE),max(zs)//(2*TILE)+1):
        for x in range(min(xs)//(2*TILE),max(xs)//(2*TILE)+1):
            packs[x,z].extend(record)
    return True


def extract(path):
    counts, skipped, packs = Counter(), Counter(), defaultdict(lambda:bytearray(b'ATF1'))
    with zipfile.ZipFile(path) as src:
        base = next(n[:-4] for n in src.namelist() if n.endswith(f'{YEAR}-08-01_epsg4258.shp'))
        assert src.read(base+'.cpg').strip() == b'UTF-8'
        with src.open(base+'.dbf') as dbf, src.open(base+'.shp') as shp:
            n,size,col = column(dbf)
            assert unpack_from('<I',shp.read(100),32)[0] == 5
            for index in range(1,n+1):
                row = dbf.read(size)
                seq,length = unpack('>II',shp.read(8))
                block = shp.read(length*2)
                assert index == seq
                name = row[col].strip().decode()
                kind = group(name)
                if kind and row[:1]!=b'*' and len(block)>4 and encode(block,kind,index,packs):
                    counts[kind]+=1
                else:
                    skipped[name]+=1
            assert not shp.read(1)
    print(n, counts, sum(counts.values()), 'kept;', skipped.most_common(35))
    out = ROOT / f'crops-{YEAR}'
    out.mkdir(exist_ok=True)
    for (x,z),records in sorted(packs.items()):
        (out/f'{x}_{z}.bin').write_bytes(gzip.compress(records,compresslevel=5,mtime=0))
    manifest = dict(year=YEAR,tile=TILE,records=n,counts=counts,tiles=sorted(packs))
    (out/'index.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')


if __name__ == '__main__':
    extract(sys.argv[1])
