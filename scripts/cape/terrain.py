"""Resample USGS terrain and ESA WorldCover on the game grid. See README."""
import gzip
import json
import sys
from pathlib import Path
import numpy as np
import rasterio
from rasterio.features import rasterize, shapes
from rasterio.transform import Affine
from scipy import ndimage as nd
from shapely.geometry import LineString, shape, box
from PIL import Image

root = Path(sys.argv[1])
pack = root/'pack'
spec = json.loads((root/'frame.json').read_text())
for path in (pack,root/'grids/terrain',root/'grids/canopy'):
    path.mkdir(parents=True,exist_ok=True)
span, tile = 14400,4800
z0 = spec['offset']['z']
X = np.arange(-span,span+1,10)
Z = X+z0
xx,zz = X[None,::2],Z[::2,None]

def sample(name,x,z):
    # Both inputs have north-up geographic pixels. NAD83 / WGS84 differences
    # are below one pixel here. Read only the source window in memory.
    with rasterio.open(root/(name+'.tif')) as src:
        lat = spec['origin']['lat']-(z-z0)/spec['mPerLat']
        lon = spec['origin']['lon']+x/spec['mPerLon']
        i = np.floor((lon-src.bounds.left)/src.res[0]).astype(int)
        j = np.floor((src.bounds.top-lat)/src.res[1]).astype(int)
        grid = src.read(1,window=((j.min(),j.max()+1),(i.min(),i.max()+1)))
        return grid[np.ix_(j-j.min(),i-i.min())]

cover = sample('cover',X,Z)
dem = sample('dem',X[::2],Z[::2])
# Separate water from low-lying dry ground, including the two big lagoons.
# Sea and boats share these positive depths. Bathymetry is illustrative.
wet = nd.gaussian_filter((cover==80).astype('f'),.82)[::2,::2]>.5
roads = [LineString(r['p']).buffer(max(3,r['w']/2)) for r in spec['roads'] if not r.get('br')]
def mask(objects,res=20):
    n = span*2//res+1
    transform = Affine.translation(-span-res/2,z0-span-res/2)*Affine.scale(res,res)
    return rasterize(objects,(n,n),transform=transform,all_touched=True).astype(bool)

paved = mask(roads)
wet &= ~paved
h = np.clip(nd.gaussian_filter(np.clip(dem,0,20),.77),.74,16)
h[paved] = np.maximum(1.75,h[paved])
# Constant-height slabs beneath custom geometry, with gentle access slopes.
clear = np.zeros_like(wet)
for x,z,w,d,y,margin in spec['pads']:
    dist = np.maximum(abs(xx-x)-w/2,abs(zz-z)-d/2)
    a = np.clip(1-dist/margin,0,1)
    h = h*(1-a)+a*y
    wet[dist<=20] = False
    clear |= dist<10
depth = nd.distance_transform_edt(wet)
# Open Atlantic is connected to the eastern boundary.
labels,_ = nd.label(wet)
atlantic = labels==labels[span//20,-1]
depth = np.where(atlantic,np.minimum(25.5,depth*.69),np.minimum(2.2,depth*.48))
h[wet] = -depth[wet]
height = np.rint(h*10).astype('<i2')
# Vegetation heights and gaps are modelled by land-cover class.
rng = np.random.default_rng(39)
canopy = np.zeros_like(cover)
for kind,lo,hi,density in [(10,28,58,.81),(20,14,24,.4),(95,14,23,.68),(90,14,18,.055)]:
    sel=(cover==kind)&(rng.random(cover.shape)<density)
    canopy[sel]=rng.integers(lo,hi,sel.sum())
canopy[np.repeat(np.repeat(clear | wet | paved,2,axis=0),2,axis=1)[:len(Z),:len(X)]]=0
for tx,tz in spec['tiles']:
    for name,g,n in [('terrain',height,240),('canopy',canopy,480)]:
        i,j=(tx+3)*n,(tz+43)*n
        part=g[j:j+n+1,i:i+n+1]
        assert part.shape==(n+1,n+1)
        part.tofile(root/'grids'/name/f'{tx}_{tz}.bin')
sea=np.zeros((*h.shape,2),dtype='u1')
sea[:,:,0]=np.rint(depth*10)
sea[:,:,1]=np.where(atlantic & (depth<2.1),90,0)
(pack/'sea.atg').write_bytes(gzip.compress(sea.tobytes(),mtime=0))
(pack/'sea.json').write_text(json.dumps(dict(x0=-span,z0=z0-span,w=h.shape[1],h=h.shape[0],res=20,packed=True)))
# Cartographic silhouettes, split before simplification so islands stay dry.
water=[]
tr=Affine.translation(-span-10,z0-span-10)*Affine.scale(20,20)
for geom,v in shapes(wet.astype('u1'),mask=wet,transform=tr):
    poly=shape(geom).buffer(0)
    if poly.area<6500: continue
    for part in getattr(poly,'geoms',[poly]):
        if not part.interiors:
            slices=[part]
        else:
            slices=[]
            for x in range(-span,span,1600):
                cut=part.intersection(box(x,z0-span-10,x+1600,z0+span+10))
                slices.extend(getattr(cut,'geoms',[cut]))
        for s in slices:
            if s.area<5000 or s.geom_type!='Polygon': continue
            water.append(dict(o=list(s.simplify(18).exterior.coords)[:-1],t='water'))
(root/'water.json').write_text(json.dumps(water))
# Clip the beach into one-chunk sections. The multi-kilometre original
# beach polygon would disappear whenever its home chunk streamed out.
shore = span - 20 * np.argmax(~wet[:,::-1],axis=1)
shore = np.rint(nd.gaussian_filter1d(shore.astype(float),1.1)).astype(int)
beaches = []
for j in range(0,len(shore)-1,6):
    p = [(int(shore[i]),int(Z[i*2])) for i in range(j,j+7)]
    if max(x for x,z in p)-min(x for x,z in p)>250: continue
    beaches.append([[x-36,z] for x,z in p]+[[x+26,z] for x,z in reversed(p)])
(root/'beaches.json').write_text(json.dumps(beaches))
# Far terrain is a thematic map of the same pixels, not an aerial photograph.
palette=np.zeros((256,3),dtype='u1')
for idx,col in {10:[66,98,57],20:[113,126,69],30:[146,151,87],40:[162,150,78],
                50:[167,162,152],60:[209,190,144],80:[44,87,96],90:[107,115,62],
                95:[70,98,58]}.items():
    palette[idx]=col
surface=palette[cover]
# Carry mottled stands of trees and the road network beyond the high-detail
# streaming window. Keep trunks and individual shadows in the near mesh.
light=rng.normal(0,11,size=cover.shape).astype('f')
light+=nd.gaussian_filter(light,2.1)*5
light-=canopy*.27
surface=np.clip(surface+light[:,:,None],0,255).astype('u1')
surface[cover==80]=[45,84,86]
surface[mask(roads,10)]=[125,127,122]
for x,z,w,d,y,margin in spec['pads']:
    inside=(abs(X[None,:]-x)<w*.41)&(abs(Z[:,None]-z)<d*.44)
    surface[inside]=[158,158,150]
Image.fromarray(surface).resize((2048,2048)).save(pack/'coast.jpg',quality=90)
print('Elevation', h.min(),h.max(),'water samples',wet.sum(),'canopy samples',np.count_nonzero(canopy))
