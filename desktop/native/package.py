"""Package a per-user Windows installation and its pinned game data."""
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlretrieve
import zipfile

root = Path(__file__).resolve().parents[2]
launcher = root / 'desktop/native/launcher'
target = Path(sys.argv[1]).resolve()
build = int(os.environ['GITHUB_RUN_NUMBER'])
tag = os.environ.get('GITHUB_REF_NAME', '')
if not re.fullmatch('native-test-[0-9]{8}-r[0-9]+', tag):
    tag = 'native-test-20261228-r3'
node = 'node-v22.22.3-win-x64'
expected = '6c8d54f635feff4df76c2ca80f45332eb2ff57d25226edce36592e51a177ee33'
files = ['index.html', 'package.json', 'server-config.js', 'server-city/races/course.js',
         'js', 'css', 'libs', 'desktop/native/node_modules', 'tests/three-alias.mjs',
         'tests/native-webgpu/check.mjs','tests/native-webgpu/menu.mjs', 'public/icons/city-512.png', 'public/data/ground',
         'public/data/regions/cz']
files += ['public/assets/'+part for part in ('creator','people','stores','miru','miru-ultra',
          'brozanska-ultra','sounds','voices','flight','spaceflight','loading','menu','last-train')]
files += [p.relative_to(root).as_posix() for p in (root/'desktop/native').glob('*.mjs')
          if p.name!='prepare-art.mjs' and not p.name.endswith('.test.mjs')]
files.append('desktop/native/package.json')


def sha(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


with tempfile.TemporaryDirectory() as work:
    folder = Path(work)
    runtime = folder/'node.zip'
    urlretrieve('https://nodejs.org/dist/v22.22.3/'+node+'.zip', runtime)
    if sha(runtime) != expected:
        raise ValueError('Unexpected Node runtime')
    data = target.parent/'City.zip'
    entries = {}
    pack = (folder/'city.pack').open('wb')
    with zipfile.ZipFile(data, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=3) as z:
        with zipfile.ZipFile(runtime) as archive:
            for src,dst in [('node.exe','node.exe'),('LICENSE','LICENSE.node.txt')]:
                z.writestr(dst,archive.read(node+'/'+src))
        for name in files:
            base = root/name
            for path in sorted(base.rglob('*')) if base.is_dir() else [base]:
                if path.is_dir() or path.name in ('.DS_Store','.package-lock.json'):
                    continue
                rel=path.relative_to(root).as_posix()
                if '/webgpu/dist/' in rel and '/dist/win32-x64/' not in rel:
                    continue
                if '/webgpu/build/' in rel:
                    continue
                if path.suffix=='.node' and path.name.startswith('node-web-audio-api.') and 'win32-x64' not in path.name:
                    continue
                if path.is_symlink():
                    raise ValueError(path)
                if rel.startswith('public/'):
                    key = rel[6:]
                    local = True
                    match = re.search(r'/data/regions/cz/[^/]+/(-?\d+)_(-?\d+)\.',key)
                    if match and max(abs(int(i)) for i in match.groups()) > 2:
                        local = False
                    if local:
                        entries[key] = [pack.tell(),path.stat().st_size]
                        with path.open('rb') as f:
                            shutil.copyfileobj(f,pack)
                    else:
                        entries[key] = [-1,path.stat().st_size,sha(path)]
                else:
                    z.write(path,rel)
        pack.close()
        z.write(folder/'city.pack','city.pack')
        z.writestr('city.json',json.dumps(entries,separators=(',',':')))
        print('Local assets',sum(v[0]>=0 for v in entries.values()),'indexed',len(entries))
        for suffix in ['win32-x64/dawn.node','win32-x64/dxcompiler.dll','win32-x64/SDL3.dll','win32-x64/sdl.node',
                       'win32-x64-msvc/skia.win32-x64-msvc.node']:
            if not any(n.endswith(suffix) for n in z.namelist()):
                raise ValueError('Missing runtime '+suffix)
        z.writestr('DATA.txt','Podkladová data ČÚZK · © přispěvatelé OpenStreetMap\nhttps://www.openstreetmap.org/copyright\n')
    res=json.loads((root/'desktop/windows/winres.json').read_text())
    res['RT_GROUP_ICON']['APP']['0000']='../../../public/icons/city-512.png'
    res['RT_VERSION']['#1']['0000']['info']['0409'].update(
        FileDescription='Among The City | Native WebGPU', OriginalFilename='AmongTheCity.exe')
    (launcher/'winres.json').write_text(json.dumps(res))
    subprocess.run(['go','run','github.com/tc-hib/go-winres@v0.3.3','make','--in','winres.json',
                    '--arch','amd64'],check=True,cwd=launcher)
    # The installed launcher never downloads or extracts its own game files.
    flags=f'-H=windowsgui -s -w -X main.version={build}'
    app=folder/'AmongTheCity.exe'
    subprocess.run(['go','build','-p=1','-trimpath','-buildvcs=false','-ldflags',flags,
                    '-o',str(app),'.'],env={**os.environ,'GOOS':'windows','GOARCH':'amd64',
                    'CGO_ENABLED':'0'},check=True,cwd=launcher)
    subprocess.run(['node',str(root/'desktop/native/prepare-art.mjs')],cwd=folder,check=True)
    with zipfile.ZipFile(data,'a',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
        z.write(app,app.name)
        z.write(folder/'welcome.jpg','welcome.jpg')
        expanded=sum(item.file_size for item in z.infolist())
    icon=(root/'public/icons/city-512.png').read_bytes()
    (folder/'city.ico').write_bytes(struct.pack('<HHHBBBBHHII',0,1,1,0,0,0,0,1,32,len(icon),22)+icon)
    (folder/'setup.iss').write_text((root/'desktop/native/setup.iss').read_text(encoding='utf-8'),encoding='utf-8-sig')
    iscc=shutil.which('ISCC.exe') or r'C:\Program Files (x86)\Inno Setup 6\ISCC.exe'
    subprocess.run([iscc,'/Qp',f'/DBuild={build}',f'/DTag={tag}',f'/DExpanded={expanded}',
                    f'/DDigest={sha(data)}',f'/DMegabytes={round(data.stat().st_size/1e6)}','setup.iss'],
                   cwd=folder,check=True)
    shutil.copyfile(folder/'AmongTheCity-Native.exe',target)
    meta=dict(tag=tag,build=build,bytes=target.stat().st_size,sha256=sha(target),
              dataBytes=data.stat().st_size,dataSha256=sha(data))
    (target.parent/'windows-release.json').write_text(json.dumps(meta))
    print(target.name,json.dumps(meta))
