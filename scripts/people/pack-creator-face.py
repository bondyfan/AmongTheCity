"""Transfer a licensed V4 reference onto ATC's indexed skin, eyes and fibres.

Run in Blender with an unmodified-topology HG_Body open and pass two paths
after -- : the local face_proportions directory and the demo's people.json.
Writes only model-specific, limited and quantized ATC displacements.
"""
import gzip
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ASSETS = Path(__file__).resolve().parents[2] / 'public' / 'assets'
OUTPUT = ASSETS / 'creator' / 'morph'
# Wire indices are permanent. Positive means wider for eye spacing.
KEYS = """cheek_fullness cheek_zygomatic_bone cheek_zygomatic_proc
chin_dimple chin_height chin_size chin_width
ear_antihelix_shape ear_height ear_lobe_size ear_turn ear_width
Eye_Depth Eye_Distance Eye_Height eye_height eye_orbit_size eye_tilt eye_width
eyelid_fat_pad eyelid_rotation eyelid_shift_horizontal eyelid_shift_vertical
jaw_location_horizontal jaw_location_vertical jaw_width
muzzle_location_horizontal muzzle_location_vertical
lip_cupid_bow lip_height lip_location lip_offset lip_width
nose_angle nose_bridge_height nose_bridge_width nose_height nose_location
nose_nostril_flare nose_nostril_turn nose_tip_angle nose_tip_length nose_tip_size nose_tip_width
Eye_Scale browridge_center_size browridge_loc_horizontal browridge_loc_vertical
forehead_size temple_size""".split()


def reference(folder):
    mesh = bpy.data.objects['HG_Body'].data
    files = {f.stem.replace(' ', '_'): f for f in folder.glob('*/*.npz')}
    fields = np.zeros((len(mesh.vertices), len(KEYS), 3), dtype=np.float32)
    for k, key in enumerate(KEYS):
        with np.load(files[key]) as raw:
            i = raw['indices'].ravel()
            fields[i // 3, k, i % 3] = raw['relative_coordinates'].ravel()
    # From Blender to the game's standing frame. Keep eye travel and
    # overlapping socket adjustments inside the lids' useful range.
    fields = fields[:, :, [0, 2, 1]] * [-1, 1, 1]
    fields[:, 12:15] *= np.array([.32, -.55, .50])[:, None]
    fields[:, 44] *= .34
    fields[:, 16:23] *= .72
    mesh.calc_loop_triangles()
    uv = np.array([(*v.uv, 0.) for v in mesh.uv_layers.active.data])
    corners = np.array([t.loops[:] for t in mesh.loop_triangles])
    vi = np.array([v.vertex_index for v in mesh.loops])
    a, b, c = uv[corners].transpose(1, 0, 2)
    keep = (np.abs(np.cross(b-a, c-a)[:, 2]) > 1e-12) & (a[:, 0] < .51) & (a[:, 1] > .43)
    corners = corners[keep]
    tree = BVHTree.FromPolygons(uv.tolist(), corners.tolist(), all_triangles=True)

    def sample(coords):
        hits = [tree.find_nearest((u, v, 0.)) for u, v in coords]
        pts = np.array([h[0][:2] for h in hits])
        ix = corners[[h[2] for h in hits]]
        a, b, c = uv[ix, :2].transpose(1, 0, 2)
        mat = np.stack((b-a, c-a), axis=2)
        w = np.linalg.solve(mat, (pts-a)[:, :, None])[:, :, 0]
        weights = np.column_stack((1-w.sum(1), w))
        weights[[h[3] > .005 for h in hits]] = 0
        return np.einsum('ij,ijkm->ikm', weights, fields[vi[ix]])
    return sample


def meshes(name):
    base = ASSETS / 'people' / 'hg'
    parts = [('.near.bin', b'HGN1', 4, 1)]
    if (base / (name+'.street.bin')).exists():
        parts.extend([('.street.bin', b'HGS1', 4, 1), ('.bin', b'HGL1', 640, 1)])
    else:
        parts.append(('.bin', b'HGB1', 640, 2))
    for suffix, signature, at, levels in parts:
        buf = gzip.decompress((base / (name+suffix)).read_bytes())
        assert buf[:4] == signature
        for _ in range(levels):
            n, count = struct.unpack_from('<II', buf, at)
            at += 8
            xyz = np.frombuffer(buf, '<i2', n*3, at).reshape(-1, 3)
            uv = np.frombuffer(buf, '<u2', n*2, at+n*6).reshape(-1, 2)
            feature = np.frombuffer(buf, 'i1', n, at+n*14)
            tri = np.frombuffer(buf, '<u2', count, at+n*23).reshape(-1, 3)
            yield xyz, uv, feature, tri
            at += n*23+count*2
        assert at == len(buf)


def attachments(xyz, uv, feature, tri, skin):
    # Move each tapered pair strip with its root. Linking the entire strip
    # also keeps lash thickness and the portrait's secondary strands intact.
    tree = KDTree(len(skin))
    for i in skin:
        tree.insert(xyz[i], int(i))
    tree.balance()
    strip = (feature == 2) & (uv[:, 0] == 26500) & (uv[:, 1] == 55900)
    linked = []
    def attach(i, length):
        _, root, distance = tree.find(xyz[i])
        if distance < .012:
            linked.append((i, length, root))
    for i in np.flatnonzero((feature == 2) & ~strip):
        attach(i, 1)
    # Ordered triangles a,b,c and c,b,d for every adjacent pair.
    starts = tri[strip[tri[:, 0]]][::2, 0].astype(int)
    for group in np.split(starts, np.flatnonzero(np.diff(starts) != 2)+1):
        if group.size:
            attach(group[0], group.size*2+2)
    return np.asarray(linked, dtype='<u2').reshape(-1, 3)


def transfer(sample, span, raw, uv, feature, tri):
    xyz = raw / 16000
    u, v = uv.T / 65535
    skin = np.flatnonzero((feature == 1) & (u > .5))
    eyes = (feature == 1) & (u > .375) & (u < .5) & (v < .25)
    indices = np.r_[skin, np.flatnonzero(eyes)]
    delta = np.zeros((len(indices), len(KEYS), 3))
    face = delta[:len(skin)]
    face[:] = sample(np.column_stack((u[skin]-.5, 1-v[skin]*span/.75)))
    # UV seams have independent indices at the same physical position.
    _, first, remap = np.unique(raw[skin], axis=0, return_index=True, return_inverse=True)
    face[:] = face[first[remap.ravel()]]
    for sign in (-1, 1):
        eye = np.flatnonzero(eyes[indices] & (xyz[indices, 0]*sign > 0))
        if not len(eye):
            continue
        points = xyz[indices[eye]]
        center = (points.min(0)+points.max(0))*.5
        # Fit translations and a uniform scale to the socket, never shear
        # an iris to match an eyelid. Lids retain their own controls.
        rim = (face[:, 12, 2] > .00295) & (xyz[skin, 0]*sign > 0)
        if not rim.any():
            raise ValueError('Missing socket landmarks')
        delta[eye, 12:15] = np.median(face[rim, 12:15], axis=0)
        offsets = xyz[skin[rim]]-center
        scale = np.clip(np.sum(offsets*face[rim, 44])/np.sum(offsets**2), .04, .16)
        delta[eye, 44] = (points-center)*scale + (face[rim, 44]-offsets*scale).mean(0)
    # 0.05 mm precision relative to the immutable ATC base, independent of
    # animation. A lightweight fingerprint rejects stale exported layouts.
    quantized = np.rint(delta*20000).clip(-127, 127).astype('i1')
    check = raw[[0, len(raw)//2, -1]].tobytes()
    record = bytearray(struct.pack('<H', len(raw))+check)
    active = np.zeros(len(raw), dtype=bool)
    counts = []
    for col in quantized.transpose(1, 0, 2):
        changed = np.any(col, axis=1)
        ix = indices[changed]
        active[ix] = True
        counts.append(len(ix))
        record += struct.pack('<H', len(ix)) + ix.astype('<u2').tobytes() + col[changed].tobytes()
    links = attachments(xyz, uv, feature, tri, skin)
    links = links[active[links[:, 2]]]
    record += struct.pack('<H', len(links)) + links.tobytes()
    return record, min(counts), len(links)


def main(folder, people):
    sample = reference(folder)
    OUTPUT.mkdir(exist_ok=True)
    for person in json.loads(people.read_text())['models']:
        name = 'hg_'+person['n'].lower()
        data = bytearray(b'HGF1')
        report = []
        for mesh in meshes(name):
            record, count, links = transfer(sample, person['span'], *mesh)
            data.extend(record)
            report.append((count, links))
        assert len(report) == 3 and report[0][0] > 0
        path = OUTPUT/(name+'.bin')
        packed = gzip.compress(data, compresslevel=6, mtime=0)
        print(name, len(packed), report, flush=True)
        if not path.exists() or packed != path.read_bytes():
            tmp = path.with_suffix('.tmp')
            tmp.write_bytes(packed)
            tmp.replace(path)


if __name__ == '__main__':
    main(*map(Path, sys.argv[sys.argv.index('--')+1:]))
