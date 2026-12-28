"""Convert the private V4 export to the local game bank (NumPy and Pillow).

Run under atc-heavy from the repo root, passing the V4 directory as argv[1].
Only selected joints, skinned draw buffers and packed game atlases leave the
converter. The selection, colours and creator eligibility live in manifest.json.
"""
import gzip
import io
import json
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

OUTPUT = Path('public/assets/people/hg')
SIDES = ('.L', '.R')
FINGERS = ('thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky')
AXES = np.array([-1, 1, -1])


def skeleton(rest):
    # Keep both wrists, the individual finger chains used by fist.js, the
    # clavicles and the ball of each foot. Collapse palm helpers into the hand.
    names = ['spine', 'spine.001', 'spine.002', 'spine.003', 'neck', 'head', 'jaw']
    for side in SIDES:
        names += [k + side for k in ('shoulder', 'upper_arm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'toe')]
        names += [f'{f}.0{i}{side}' for f in FINGERS for i in range(1, 4)]
    index = {name: i for i, name in enumerate(names)}
    points = np.array([rest[k][0] for k in names])
    points[0] = (points[index['thigh.L']] + points[index['thigh.R']]) / 2
    return index, points


def assign(weights, joints, rows, ids, values):
    q = np.rint(values * 255).astype(int)
    q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
    assert q.min() >= 0 and q.max() <= 255
    weights[rows] = q
    joints[rows] = ids


def fingers(source, info, level, rows, uv, xyz, normal, weights, joints, index):
    # V4's crowd palette combined the digits with the wrist. Recover each
    # finger's four influences from the matching LOD and UV seam splits.
    prefix = 'g%dq%d_' % (next(i for i, o in enumerate(info['geo']) if o['typ'] == 'body'), level)
    get = lambda key: source[prefix + key]
    points, loops = get('pos'), get('vi')
    # Body islands occupy 3/8 of the atlas width, with distinct UVs for
    # each digit. Match by UV even when a skirt masks part of the torso.
    rows = rows[np.abs(xyz[rows, 0]) > .30]
    xy = np.clip(get('uv'), .0015, .9985)
    xy[:, 1] = 1 - (1 - xy[:, 1]) * 768 / 1024
    xy[:, 0] *= .75
    u, v = np.rint(xy * 65535).astype('int64').T
    keys = (np.rint(u * .5).astype('int64') << 16) + v
    order = np.argsort(keys)
    search = keys[order]
    target = uv[rows].astype('int64')
    key = (target[:, 0] << 16) + target[:, 1]
    result = np.searchsorted(search, key).clip(max=len(search) - 1)
    match = search[result] == key
    original = loops[order[result[match]]]
    rows = rows[match]
    def bone(name):
        while name and name not in index:
            name = info['rest'][name][2]
        return index.get(name, 0)
    lookup = np.array([bone(k) for k in info['rest']])
    ids = lookup[get('idx')[original]]
    values = get('wt')[original]
    digits = [i for k, i in index.items() if k.startswith(FINGERS)]
    hand = (np.isin(ids, digits) & (values > 0)).any(1)
    hand &= np.abs(xyz[rows] - points[original]).max(1) < .13
    idx = rows[hand]
    assert len(idx) > 10, (info['i'], level, len(idx))
    # Leave a little of the relaxed curl. The game closes the rest when gripping.
    xyz[idx] = .21 * xyz[idx] + .79 * points[original[hand]]
    normal[idx] = .21 * normal[idx] + .79 * get('norm')[original[hand]]
    w = values[hand]
    assign(weights, joints, idx, ids[hand], w / w.sum(1, keepdims=True))


def fit_layers(name, xyz, uv, tag):
    # Leave clearance between layers for the game poses. Keep the seams
    # and numbering of the vertices used by the separate motion data.
    x, y, z = xyz.T
    if name == 'Zoey':
        coat = (tag == 125) & (uv[:, 0] >= 24576) & (uv[:, 1] >= 32768)
        front = np.clip((z - .035) / .07, 0, 1) * np.clip((.205 - abs(x)) / .07, 0, 1)
        z[coat] += (.012 * front * np.exp(-((y - 1.314) / .115)**2))[coat]
    collar = {'Ben': 1.376, 'Clara': 1.418, 'Michael': 1.355}.get(name)
    if collar:
        shirt = (tag == 125) & (uv[:, 0] >= 24576)
        front = np.exp(-((y - collar) / .049)**2 - (x / .085)**2) * np.clip((z + .02) / .045, 0, 1)
        z[shirt] += .012 * front[shirt]
        # The top of the shirt follows the torso, but the neck can lean
        # forward. Taper just the hidden part of the neck below the collar.
        covered = (tag == 26) & (y < collar + .023)
        taper = front * np.clip((collar + .023 - y) / .024, 0, 1)
        z[covered] -= .015 * taper[covered]
        x[covered] *= 1 - .12 * taper[covered]


def geometry(person, level, data, source, info, index, points, remap, speech, origin_y, source_path):
    desc = person['levels'][level]
    def get(key, size=3):
        at, count, fmt = desc[key]
        return np.frombuffer(data, fmt, count, at).reshape(-1, size).copy()
    xyz, normal, uv = get('pos'), get('nor') / 127., get('uv', 2)
    ao, tag, _ = get('ao').T
    tri, ids, weights = get('tri'), get('ids', 4), get('wt', 4)
    joints = remap[ids]
    fingers(source, info, level, np.flatnonzero(tag == 26), uv, xyz, normal, weights, joints, index)
    fit_layers(person['n'], xyz, uv, tag)
    x, y, z = xyz.T
    hip = points[0]
    # The demo's 84 dress controls address its own sampled cloth simulation.
    # Bind the skirt to the pelvis and both thighs for arbitrary game poses.
    cloth = ((ids >= 18) & (weights > 0)).any(1)
    if cloth.any():
        left = np.clip(.5 + x[cloth] / .34, 0, 1)
        swing = np.clip((hip[1] + .055 - y[cloth]) / .27, 0, 1)
        swing *= swing * (3 - 2 * swing)
        assign(weights, joints, cloth, [0, index['thigh.L'], index['thigh.R'], 0],
               np.column_stack((1 - swing, left * swing, (1 - left) * swing, swing * 0)))
    for side in SIDES:
        # Straighten the splayed export feet in bind space. Retargeting already
        # straightens the leg segments, but deliberately preserves foot yaw.
        ankle = points[index['foot' + side]]
        tip = points[index['toe' + side]]
        d = tip - ankle
        a = -np.arctan2(d[0], d[2])
        c, s = np.cos(a), np.sin(a)
        turn = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
        influence = ((joints == index['foot' + side]) * weights).sum(1) / 255.
        ix = np.flatnonzero(influence > 0)
        xyz[ix] += ((xyz[ix] - ankle) @ (turn.T - np.eye(3))) * influence[ix, None]
        normal[ix] += (normal[ix] @ (turn.T - np.eye(3))) * influence[ix, None]
        shoe = ix[tag[ix] == 158]
        toe = np.clip((xyz[shoe, 2] - ankle[2] - .085) / .064, 0, 1)
        assign(weights, joints, shoe, [index['foot' + side], index['toe' + side], 0, 0],
               np.column_stack((1 - toe, toe, toe * 0, toe * 0)))
    # Project V4's talking controls to the game's jaw hinge. No source
    # expression data or control shapes are shipped.
    if level == 0:
        rig = np.fromfile(source_path / 'assets' / (person['n'] + 'Rig.bin'), 'u1').reshape(2, len(xyz), 4)
        ctrl = rig[0].astype(int) - (person['bones'] + 24)
        move = np.sum(speech[np.maximum(ctrl, 0)] * rig[1] * (ctrl >= 0), axis=1) / 255
        jaw = np.clip(-move / np.maximum(6., (z - points[index['jaw'], 2]) * 190.), 0, .85)
    else:
        jaw = .38 * np.clip((points[5, 1] - y) / .02, 0, 1) * np.clip((z - .04) / .04, 0, 1)
    face = (jaw > .005) & (tag == 26) & (y > person['eye'][1] - .128) & (y < person['eye'][1] - .025)
    if face.any():
        w = jaw[face]
        assign(weights, joints, face, [5, 6, 0, 0], np.column_stack((1 - w, w, w * 0, w * 0)))
    # Atlas coordinates count from the top. Fibre UVs in the demo relied on
    # an override in its custom shader. Give them the correct pigment here.
    uv[:, 1] = 65535 - uv[:, 1]
    uv[tag >= 235] = [26500, 55900]
    feature = np.where(tag == 125, 0, np.where(tag >= 191, 2, 1))
    shade = .28 + .72 * ao / 255.
    shade[tag == 235] *= 1.12
    shade[tag >= 241] *= .52
    shade[tag == 252] *= .23
    # 1/16000 m positions retain even the tapered hair ends.
    xyz -= [hip[0], origin_y, hip[2]]
    xyz *= AXES
    normal *= AXES
    normal /= np.maximum(1e-6, np.linalg.norm(normal, axis=1, keepdims=True))
    assert np.abs(xyz).max() < 2.047 and len(xyz) < 65536 and tri.max() < len(xyz)
    assert joints.max() < len(index) and np.all(weights.sum(1) == 255)
    return b''.join([struct.pack('<II', len(xyz), tri.size), np.rint(xyz * 16000).astype('<i2').tobytes(),
                     uv.astype('<u2').tobytes(), np.rint(normal * 127).astype('i1').tobytes(),
                     np.rint(np.minimum(1, shade) * 255).astype('u1').tobytes(), feature.astype('u1').tobytes(),
                     joints.astype('u1').tobytes(), weights.tobytes(), tri.astype('<u2').tobytes()])


def save(name, binary, quality=None):
    if quality:
        stream = io.BytesIO()
        binary.save(stream, format='WEBP', quality=quality, method=4)
        data = stream.getvalue()
    else:
        data = gzip.compress(binary, compresslevel=6, mtime=0)
    file = OUTPUT / name
    if not file.exists() or file.read_bytes() != data:
        tmp = file.with_suffix(file.suffix + '.tmp')
        tmp.write_bytes(data)
        tmp.replace(file)


if __name__ == '__main__':
    source_path = Path(sys.argv[1])
    bank = json.loads((OUTPUT / 'manifest.json').read_text())
    demo = json.loads((source_path / 'assets/people.json').read_text())
    speech = np.array(demo['expressions'])[:, 5, 1]
    # This source contains the original twenty. Preserve the streamed
    # bank's additional rows when refreshing the first four.
    atlas = Image.open(OUTPUT / 'tiles.webp').convert('RGBA') if len(bank['avatars']) > 20 else Image.new('RGBA', (2560, 1024))
    assert atlas.size == (bank['far']['w'], bank['far']['h'])
    assert len(bank['avatars']) >= len(demo['models']) == 20
    for slot, (entry, person) in enumerate(zip(bank['avatars'], demo['models'])):
        name, key = person['n'], entry['id']
        assert key == 'hg_' + name.lower() and slot == person['id']
        assert entry['tile'] == [slot % 5 * 512, slot // 5 * 256, 512, 256]
        data = (source_path / 'assets' / (name + '.bin')).read_bytes()
        with np.load(source_path / 'prace/raw' / (name + '.npz')) as source:
            info = json.loads(str(source['meta']))
            index, points = skeleton(info['rest'])
            remap = np.zeros(person['bones'], dtype='u1')
            remap[:18] = [index[k] for k in demo['bones'][:18]]
            at, count, fmt = person['levels'][0]['pos']
            origin_y = np.frombuffer(data, fmt, count, at)[1::3].min()
            levels = [geometry(person, i, data, source, info, index, points, remap, speech, origin_y, source_path)
                      for i in range(3)]
            for side in SIDES:
                tip, ankle = points[index['toe' + side]], points[index['foot' + side]]
                tip[2] = ankle[2] + np.linalg.norm((tip - ankle)[[0, 2]])
                tip[0] = ankle[0]
            points -= [points[0, 0], origin_y, points[0, 2]]
            rig = (points * AXES).astype('<f4').tobytes()
            save(key + '.bin', b'HGB1' + rig + levels[1] + levels[2])
            save(key + '.near.bin', b'HGN1' + levels[0])
        tex = Image.open(source_path / 'assets' / (name + '.jpg')).convert('RGBA')
        # The blue channel in the extra atlas stores coverage for hair cards.
        coverage = Image.open(source_path / 'assets' / (name + 'N.jpg')).getchannel('B')
        cards = tex.crop((896, 768, 1024, 1024))
        cards.putalpha(coverage.crop((896, 768, 1024, 1024)).point(lambda a: min(255, a * 4)))
        tex.paste(cards, (896, 768))
        save(key + '.webp', tex, quality=91)
        atlas.paste(tex.resize((512, 256), Image.Resampling.LANCZOS), (slot % 5 * 512, slot // 5 * 256))
        print(key, len(index), [len(g) for g in levels], flush=True)
    save('tiles.webp', atlas, quality=89)
