"""Survey, never auto-place. All dimensions below use the game's metre grid."""
import json
import math
import subprocess
import sys
import time
from pathlib import Path

import cv2 as cv
import numpy as np
from shapely import LineString, Point, Polygon, STRtree

PIXEL = 0.15
SIZE = 500
PAD = 8
ORIGIN = 1250, -5050
WMS = "https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer"
cv.setNumThreads(2)


def photo(path, x, z):
    if not path.exists():
        def lon(v):
            return 15.7560881 + v / 71648.57483619842

        def lat(v):
            return 50.0317084 - v / 111230.7183815363

        box = ','.join('%.7f' % a for a in [lon(x), lat(z + 516), lon(x + 516), lat(z)])
        url = (WMS + '?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=0&STYLES=&CRS=CRS:84'
               + '&BBOX=' + box + '&WIDTH=3440&HEIGHT=3440&FORMAT=image/jpeg')
        subprocess.run(['curl', '-fsSL', '--retry', '2', '--max-time', '60', url, '-o', path], check=True)
        time.sleep(0.5)
    im = cv.imread(str(path))
    if im is None or im.shape[:2] != (3440, 3440):
        raise ValueError(f'Bad WMS response {path}')
    return im


def obstacles(site):
    houses = [Polygon(f['o'], f.get('i', [])).buffer(0) for f in site['buildings']]
    blocked = [p.buffer(.20) for p in houses]
    for layer in ['water', 'paved']:
        blocked.extend(Polygon(f['o']).buffer(.4) for f in site[layer])
    for layer in ['barriers', 'roads', 'rails']:
        blocked.extend(LineString(f['p']).buffer(f.get('w', .1)/2 + .25)
                       for f in site[layer] if len(f['p']) >= 2 and not f.get('tun'))
    return STRtree(houses), STRtree(blocked)


def candidates(path, im, x, z, houses, blocked):
    # A closed bright lip often survives an empty, green or dark winter cover.
    b, g, r = (c.astype(np.int16) for c in cv.split(im))
    grey = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    edge = cv.Canny(cv.GaussianBlur(grey, (3, 3), 0), 28, 72)
    masks = [(b > r+30) & (b > g-10) & (b > 70),
             (b > r+16) & (b > g-5) & (g > r+4) & (b > 125),
             grey > 165, grey > 123, edge > 0]
    for k, mask in enumerate(masks):
        binary = cv.morphologyEx(mask.astype('uint8'), cv.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        for c in cv.findContours(binary, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)[0]:
            area = cv.contourArea(c)
            if not 95 < area < 3600 or len(c) < 5:
                continue
            (u,v), (w,h), ang = cv.minAreaRect(c)
            if min(w,h)<11 or max(w,h)>102 or max(w,h)/min(w,h)>3.4 or area/(w*h)<.58:
                continue
            # A tile owns its centre only. The overlap gives the fit context.
            a,d = x + (u+.5)*PIXEL, z + (v+.5)*PIXEL
            if not PAD <= a-x < PAD+SIZE or not PAD <= d-z < PAD+SIZE:
                continue
            p = Point(a,d)
            if not houses.query(p, 'dwithin', distance=46).size:
                continue
            if blocked.query(p, 'dwithin', distance=min(w,h)*PIXEL*.38).size:
                continue
            box = cv.boxPoints(((u,v),(w,h),ang))
            cut = cv.boundingRect(c)
            l,t,W,H = cut
            local = c - np.array([l,t], np.int32)
            sample = np.zeros((H,W), np.uint8)
            cv.drawContours(sample, [local], -1, 1, -1)
            inner = cv.erode(sample, np.ones((5,5),np.uint8),borderValue=0)
            inside = im[t:t+H,l:l+W][inner>0]
            if len(inside)<40:
                continue
            blue,green,red = np.median(inside,axis=0)
            # Contrast between a rim and its surroundings in both directions.
            ring = np.zeros((H+16,W+16),np.uint8)
            cv.drawContours(ring,[local+8],-1,1,1)
            if min(t,l)<8 or t+H+8>3440 or l+W+8>3440:
                continue
            patch = grey[t-8:t+H+8,l-8:l+W+8]
            rim = np.percentile(patch[cv.dilate(ring,np.ones((5,5),np.uint8))>0],73)
            contrast = float(rim) - np.median(inside @ [.114,.587,.299])
            ellipse = cv.fitEllipse(c)
            (ex,ey),(ew,eh),ea = ellipse
            oval = cv.ellipse2Poly((round(ex),round(ey)),(round(ew/2),round(eh/2)),round(ea),0,360,10) if 5<ew<=eh<130 else None
            if oval is None:
                continue
            fit = area/(w*h)
            roundness = min(area/(math.pi*ew*eh/4), math.pi*ew*eh/4/area)
            quality = min(1.,4*math.pi*area/cv.arcLength(c,True)**2)
            rounded = fit<.873 and roundness>.84
            if not rounded and fit<.74:
                continue
            colour = blue-red>19 and blue-green>-14 and blue>63
            score = 2*quality + roundness + fit + min(1.6,max(0.,contrast/62))
            score += 1.8*colour + .65*(green-red>14 and contrast>42) + .4*(rounded and eh/ew<1.3)
            if score<3.35:
                continue
            shape = cv.ellipse2Poly((round(ex*10),round(ey*10)),(round(ew*5),round(eh*5)),round(ea),0,360,15)/10 if rounded else box
            pts = [[round(x+(float(i)+.5)*PIXEL,2),round(z+(float(j)+.5)*PIXEL,2)] for i,j in shape]
            yield dict(tile=path.stem,u=round(u),v=round(v),x=round(a,2),z=round(d,2),
                       score=round(float(score),2),o=pts)


def rank(im, f):
    """Prefer a uniform interior and a contrasting edge. Covers may be pale."""
    u, v = f['u'], f['v']
    crop = im[v-52:v+53, u-52:u+53]
    points = np.round((np.array(f['o'])-[f['x'], f['z']])/PIXEL+52).astype(np.int32)
    mask = np.zeros(crop.shape[:2], np.uint8)
    cv.fillPoly(mask, [points], 1)
    area = mask.sum()*PIXEL**2
    inner = cv.erode(mask, np.ones((7,7),np.uint8))
    vals = crop[inner>0]
    if len(vals)==0 or not 4 <= area <= 78:
        return
    b,g,r = np.median(vals,axis=0)
    shade = vals.mean(axis=1).std()
    blue = b-r>24 and b-g>-18 and b>70
    green = g-r>=14 and g-b>=8
    if shade>22 and not blue:
        return
    gray = cv.cvtColor(crop,cv.COLOR_BGR2GRAY)
    collar = cv.morphologyEx(mask, cv.MORPH_GRADIENT, np.ones((5,5),np.uint8))
    edge = np.percentile(gray[collar>0],63)
    rim = edge-vals.mean()
    oval = len(points)>5
    pale = min(b,g,r)>143 and shade<19 and abs(b-g)<20 and abs(b-r)<45 and area>=7
    if blue or (oval and edge>=130 and rim>25) or (green and rim>=36) or pale:
        return float(f['score']+.04*min(70,rim)+blue+1.5*oval+green*.5-min(shade,20)*.038)


def scan(root):
    (root/'ortho').mkdir(exist_ok=True)
    site = json.loads((root/'site.json').read_text())
    trees = obstacles(site)
    found = []
    for i in range(6):
        for j in range(4):
            path = root/'ortho'/f'{i}_{j}.jpg'
            x,z = ORIGIN[0]+SIZE*i-PAD, ORIGIN[1]+SIZE*j-PAD
            found.extend(candidates(path,photo(path,x,z),x,z,*trees))
    chosen = []
    for f in sorted(found,key=lambda r:-r['score']):
        if all(math.hypot(f['x']-a['x'],f['z']-a['z'])>2.1 for a in chosen):
            chosen.append(f)
    for path in sorted((root/'ortho').glob('*.jpg')):
        im = cv.imread(str(path))
        for f in chosen:
            if f['tile']==path.stem:
                f['rank'] = rank(im,f)
    review = sorted((f for f in chosen if f['rank'] is not None),key=lambda f:-f['rank'])
    (root/'review.json').write_text(json.dumps(review))
    print(len(chosen), 'candidates,', len(review), 'for visual review')


if __name__ == '__main__':
    scan(Path(sys.argv[1]))
