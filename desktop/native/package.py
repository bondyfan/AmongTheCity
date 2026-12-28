"""Build the single-file x64 tester from the checked-out game and npm ci."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlretrieve
import zipfile

root = Path(__file__).resolve().parents[2]
launcher = root / 'desktop/native/launcher'
target = Path(sys.argv[1]).resolve()
node = 'node-v22.22.3-win-x64'
expected = '6c8d54f635feff4df76c2ca80f45332eb2ff57d25226edce36592e51a177ee33'
files = ['index.html', 'package.json', 'server-config.js', 'server-city/races/course.js',
         'js', 'css', 'libs', 'desktop/native/node_modules', 'tests/three-alias.mjs',
         'tests/native-webgpu/check.mjs', 'public/icons/city-512.png', 'public/data/ground',
         'public/data/regions/cz']
files += ['public/assets/'+part for part in ('creator','people','stores','miru','miru-ultra',
          'brozanska-ultra','sounds','voices','flight','spaceflight')]
files += [str(p.relative_to(root)) for p in (root/'desktop/native').glob('*.mjs')]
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
    data = folder/'payload.zip'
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
                z.write(path,path.relative_to(root).as_posix())
        for suffix in ['win32-x64/dawn.node','win32-x64/dxcompiler.dll','win32-x64/SDL3.dll','win32-x64/sdl.node',
                       'win32-x64-msvc/skia.win32-x64-msvc.node']:
            if not any(n.endswith(suffix) for n in z.namelist()):
                raise ValueError('Missing runtime '+suffix)
        z.writestr('DATA.txt','Podkladová data ČÚZK · © přispěvatelé OpenStreetMap\nhttps://www.openstreetmap.org/copyright\n')
    res=json.loads((root/'desktop/windows/winres.json').read_text())
    res['RT_GROUP_ICON']['APP']['0000']='../../../public/icons/city-512.png'
    res['RT_VERSION']['#1']['0000']['info']['0409'].update(
        FileDescription='Among The City | Native WebGPU', OriginalFilename=target.name)
    (launcher/'winres.json').write_text(json.dumps(res))
    subprocess.run(['go','run','github.com/tc-hib/go-winres@v0.3.3','make','--in','winres.json',
                    '--arch','amd64'],check=True,cwd=launcher)
    flags=f'-H=windowsgui -s -w -X main.hash={sha(data)} -X main.size={data.stat().st_size}'
    subprocess.run(['go','build','-p=1','-trimpath','-buildvcs=false','-ldflags',flags,
                    '-o',str(target),'.'],env={**os.environ,'GOOS':'windows','GOARCH':'amd64',
                    'CGO_ENABLED':'0'},check=True,cwd=launcher)
    with target.open('ab') as out, data.open('rb') as src:
        shutil.copyfileobj(src,out,1024*1024)
    print(target.name, target.stat().st_size, sha(target))
