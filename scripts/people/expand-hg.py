"""Stage the second HG catalogue from private local converter output.

python3 scripts/people/expand-hg.py SOURCE BASELINE DEST
SOURCE contains plan.json, info/ and converted hg/, hg-motion/ files.
BASELINE contains the original manifest and tiles. DEST is an asset
staging directory. Generate face controls separately against this layout.
"""
import gzip
import json
import re
import shutil
import struct
import sys
from pathlib import Path

from PIL import Image

NAMES = dict(zip(
    'Adela Amalie Beata Eliska Karolina Klara Kristyna Marketa Natalie Sona Vera Zdenka Ales Antonin Jiri Krystof Lukas Matej Stepan Tomas Vaclav Vilem Vitek Vojtech Zdenek'.split(),
    'Adéla Amálie Beáta Eliška Karolína Klára Kristýna Markéta Natálie Soňa Věra Zdeňka Aleš Antonín Jiří Kryštof Lukáš Matěj Štěpán Tomáš Václav Vilém Vítek Vojtěch Zdeněk'.split()
))


def split_lods(path, out):
    data = gzip.decompress(path.read_bytes())
    # HGB1 header, 53 rest joints, then two indexed meshes.
    assert data[:4] == b'HGB1'
    at = 4 + 53 * 12
    n, count = struct.unpack_from('<II', data, at)
    end = at + 8 + n * 23 + count * 2
    far_n, far_count = struct.unpack_from('<II', data, end)
    assert end + 8 + far_n * 23 + far_count * 2 == len(data)
    assert 0 < far_count < count and 0 < far_n < n <= 65535
    for target, payload in [(out, b'HGL1'+data[4:at]+data[end:]),
                            (out.with_suffix('.street.bin'), b'HGS1'+data[at:end])]:
        target.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))


def expand(source, baseline, dest):
    bank = json.loads((baseline/'manifest.json').read_text())
    plan = json.loads((source/'plan.json').read_text())
    assert len(bank['avatars']) == 20 and len(plan) == 100
    out = dest/'people/hg'
    motion = dest/'people/hg-motion'
    for folder in (out, motion):
        folder.mkdir(exist_ok=True, parents=True)
    atlas = Image.new('RGBA', (2560, 2304))
    with Image.open(baseline/'tiles.webp') as original:
        assert original.size == (2560, 1024)
        atlas.paste(original, (0, 0))
    seen = {e['id'] for e in bank['avatars']}
    for slot, p in enumerate(plan):
        name = p['name']
        key = 'hg_' + name.lower()
        info = json.loads((source/'info'/(name+'.json')).read_text())
        assert info['n'] == name and info['id'] == slot
        assert re.fullmatch('hg_[a-z]{1,9}', key) and key not in seen
        seen.add(key)
        split_lods(source/'hg'/(key+'.bin'), out/(key+'.bin'))
        shutil.copyfile(source/'hg-motion'/(key+'.bin'), motion/(key+'.bin'))
        for ext in ('.near.bin', '.webp'):
            shutil.copyfile(source/'hg'/(key+ext), out/(key+ext))
        x, y = slot % 10 * 256, 1024 + slot // 10 * 128
        with Image.open(out/(key+'.webp')) as tex:
            assert tex.size == (2048, 1024)
            atlas.paste(tex.resize((256, 128), Image.Resampling.LANCZOS), (x, y))
        _, look, top, bottom, hair, _ = p['cast']
        style = 'smart' if look.startswith('Office/') or look.endswith(('Dress', 'Presentation')) else (
            'sport' if look.endswith(('Golf Day', 'Weekend_Warrior', 'Relaxed Fit')) else 'casual')
        shade = p['shade']
        tone = 0 if shade < 4 else 1 if shade < 6 else 2 if shade < 8 else 3
        years = p['age']
        age = 'young' if years < 29 else 'old' if years >= 60 else 'adult'
        bank['avatars'].append(dict(
            id=key, name=NAMES.get(name, name), hg=True, family='hg', sex=p['gender'][0],
            kind='adult', age=age, ageYears=years, tone=tone, build=p['build'], style=style,
            creator=True, headSwap=False, height=round(info['height'], 3),
            top=int(top, 16), bottom=int(bottom, 16), hair=int(hair, 16),
            skin=[0xe6b59b, 0xc98e72, 0xa3694c, 0x73432f][tone],
            hairstyle=info['hair'], outfit=look.split('/')[-1], dress=info['dress'], faceSpan=info['span'],
            file='hg/'+key+'.bin', street='hg/'+key+'.street.bin', atlas='hg/'+key+'.webp',
            detail='hg/'+key+'.near.bin', tile=[x, y, 256, 128]))
    atlas.save(out/'tiles.webp', quality=89, method=4)
    bank['far'].update(w=atlas.width, h=atlas.height)
    (out/'manifest.json').write_text(json.dumps(bank, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    expand(*map(Path, sys.argv[1:]))
