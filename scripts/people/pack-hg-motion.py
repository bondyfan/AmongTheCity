"""Bake optional near-only motion weights against the HGN1 game mesh.

Run after convert-hg.py under the same gate with the same V4 input folder.
No Blender content library, raw meshes or original shape keys are copied.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

base = Path('public/assets/people/hg')
out = base.parent / 'hg-motion'
out.mkdir(exist_ok=True)
source = Path(sys.argv[1]) / 'assets'
demo = json.loads((source / 'people.json').read_text())

# Six short actions on 120 shared face guides in hundredths of a millimetre.
# The jaw already has its own sound-driven hinge on the game skeleton.
expr = np.asarray(demo['expressions'])[:, [0, 1, 2, 3, 4, 7]]
delta = np.rint(expr * [-100, 100, -100]).astype('<i2')
assert delta.shape == (120, 6, 3)

for person in demo['models']:
    name = person['n']
    key = 'hg_' + name.lower()
    data = gzip.decompress((base / (key + '.near.bin')).read_bytes())
    n = struct.unpack_from('<I', data, 4)[0]
    assert data[:4] == b'HGN1' and n == person['levels'][0]['verts']
    points = np.frombuffer(data, '<i2', n * 3, 12).reshape(n, 3) / 16000
    attribute = lambda offset: np.frombuffer(data, 'u1', n * 4, 12 + n * offset).copy().reshape(n, 4)
    joints, weights = attribute(15), attribute(19)
    guide, blend = np.fromfile(source / (name + 'Rig.bin'), 'u1').reshape(2, n, 4)
    raw = (source / (name + '.bin')).read_bytes()
    tags = np.frombuffer(raw, 'u1', 3*n, person['levels'][0]['ao'][0]).reshape(n, 3)[:, 1]
    start = person['bones']
    fibres = np.isin(tags, [217, 235]) & ((guide >= start) & (blend > 0)).any(1)
    face = (guide[:, 0] >= start + 24)
    ids = guide.astype(int) - start + 53
    ids[guide < start] = 5
    # Keep one influence for speech on vertices shared with the jaw.
    jaw = (weights * (joints == 6)).sum(1)
    rows = np.flatnonzero(face & (jaw > 0))
    blend[rows, 3] = 0
    part = blend[rows, :3].astype(float)
    part *= ((255 - jaw[rows]) / part.sum(1))[:, None]
    part = np.rint(part).astype(int)
    part[np.arange(len(part)), part.argmax(1)] += 255 - jaw[rows].astype(int) - part.sum(1)
    blend[rows, :3] = part
    ids[rows, 3] = 6
    blend[rows, 3] = jaw[rows]
    active = fibres | face
    joints[active] = ids[active]
    weights[active] = blend[active]
    # Preserve the three original pelvis/thigh influences. Duplicate them
    # by height so the spring only displaces the free part of the hem.
    dress = start == 106
    if dress:
        cloth = ((guide >= 18) & (guide < start) & (blend > 0)).any(1)
        height = points[cloth, 1]
        level = np.clip((height.max() - height) / np.ptp(height), 0, 1)
        band = np.floor(level * 6).astype(int)
        for i, bone in enumerate([0, 11, 34]):
            select = cloth.copy()
            select[cloth] = band > 0
            for col in range(4):
                mask = select & (joints[:, col] == bone)
                joints[mask, col] = 197 + 3 * (band[mask[cloth]] - 1) + i
        active |= cloth
    assert joints.max() < (215 if dress else 197) and (weights.sum(1) == 255).all()
    # The format is tied to this vertex order. Check three landmarks on read.
    samples = points[[0, n // 2, -1]].astype('<f4')
    header = struct.pack('<4sHHf', b'HGM1', n, int(dress), person['flex'])
    packed = header + samples.tobytes() + delta.tobytes() + joints.tobytes() + weights.tobytes()
    (out / (key + '.bin')).write_bytes(gzip.compress(packed, compresslevel=6, mtime=0))
    print(key, n, fibres.sum(), face.sum(), dress)
