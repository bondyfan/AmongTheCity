"""Map-only names for existing ATF1 tiles. Run with atc-heavy and the LPIS ZIP in docs/CROPS.md."""
from collections import defaultdict, Counter
from hashlib import sha256
from pathlib import Path
from struct import unpack
import gzip
import json
import os
import runpy
import sys
import zipfile

if not os.environ.get('ATC_HEAVY_SLOT'):
    raise SystemExit('Run via atc-heavy')
source = runpy.run_path(str(Path(__file__).with_name('import.py')))
root = source['ROOT']
names, counts = {}, Counter()
codes = defaultdict(list)
packs = defaultdict(lambda: bytearray(b'ATF1'))
with zipfile.ZipFile(sys.argv[1]) as src:
    base = next(n[:-4] for n in src.namelist() if n.endswith('2026-08-01_epsg4258.shp'))
    with src.open(base+'.dbf') as dbf, src.open(base+'.shp') as shp:
        n, size, col = source['column'](dbf)
        shp.read(100)
        for index in range(1, n+1):
            row = dbf.read(size)
            seq, length = unpack('>II', shp.read(8))
            block = shp.read(length*2)
            if seq != index:
                raise ValueError('Mismatched geometry')
            name = row[col].strip().decode()
            kind = source['group'](name)
            if not kind or row[:1] == b'*' or len(block) <= 4:
                continue
            # Reuse the read-only encoder, including repeats across tile borders.
            parts = defaultdict(bytearray)
            if not source['encode'](block, kind, index, parts):
                continue
            counts[name] += 1
            code = names.setdefault(name, len(names))
            for key, record in parts.items():
                packs[key].extend(record)
                codes[key].append(code)

labels = {}
for (x,z), data in sorted(packs.items()):
    key = f'{x}_{z}'
    if gzip.decompress((root/'crops-2026'/(key+'.bin')).read_bytes()) != data:
        raise ValueError(f'ATF1 mismatch in {key}')
    labels[key] = [sha256(data).hexdigest(), codes[x,z]]
if len(labels) != len(json.loads((root/'crops-2026/index.json').read_text())['tiles']):
    raise ValueError('Different ATF1 tile count')
payload = dict(source='MZe ČR, LPIS 1. 8. 2026, PLOD_NAZE', names=list(names), tiles=labels)
out = root/'map-land'
out.mkdir(exist_ok=True)
(out/'labels.bin').write_bytes(gzip.compress(json.dumps(payload, ensure_ascii=False,
    separators=(',', ':')).encode(), mtime=0))
print(len(labels), 'matching packs,', len(names), 'names,', sum(counts.values()), 'parcels', counts.most_common(12))
