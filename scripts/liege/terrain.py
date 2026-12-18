"""Resample N50 E005 GLO-30. Pass the original TIF and a fresh grid directory."""
from pathlib import Path
import sys
import json
import subprocess

import numpy as np
import rasterio
from scipy.ndimage import map_coordinates, gaussian_filter, grey_opening

root = Path(__file__).resolve().parents[2]
frame = json.loads(subprocess.check_output([
    "node", "--input-type=module", "-e",
    """import * as a from './scripts/lib/world-area.mjs';
       if(a.REGION!=='be-liege') throw Error('Set ATC_REGION=be-liege');
       console.log(JSON.stringify({...a, tiles:a.wantedTiles()}))"""
], cwd=root))
dest = Path(sys.argv[2])
for layer in ['terrain', 'canopy']:
    (dest / layer).mkdir(parents=True, exist_ok=True)
o, shift = frame['ORIGIN'], frame['OFFSET']
size = frame['TILE']
xs, zs = zip(*frame['tiles'])
x, z = np.meshgrid(np.arange(min(xs)*size, (max(xs)+1)*size+1, 20),
                   np.arange(min(zs)*size, (max(zs)+1)*size+1, 20))
with rasterio.open(sys.argv[1]) as src:
    lon = o['lon'] + (x-shift['x'])/frame['M_PER_LON']
    lat = o['lat'] - (z-shift['z'])/frame['M_PER_LAT']
    col, row = (~src.transform) * (lon, lat)
    assert src.crs.to_epsg() == 4326 and 0 < col.min() < col.max() < src.width
    assert 0 < row.min() < row.max() < src.height
    h = map_coordinates(src.read(1), (row-.5, col-.5), order=1)
# The radar measures roofs and trees as well as streets. Remove local peaks
# before filtering. Keep broad ridges and the steep sides of the valley.
h = gaussian_filter(grey_opening(h, size=6), sigma=1.6)


def level(cx, cz, nx, nz, width, depth, target, taper=60):
    dx, dz = x-cx, z-cz
    u, v = dx*nz-dz*nx, dx*nx+dz*nz
    t = np.clip(np.maximum(np.abs(u)-width/2, np.abs(v)-depth/2)/taper, 0, 1)
    h[:] = target + (h-target)*t*t*(3-2*t)


# The station forecourt and Place Saint-Lambert are covered by large roofs in
# the DSM. Keep a level approach on the side facing the river.
level(2263, -143837, .771, -.637, 260, 285, 64)
level(2755, -146188, .02, 1, 208, 206, 65, 50)
# The radar has removed the bridge. Pin the four approach strips to the
# quays and keep a lower pool in between for the spans and water.
level(3142.5, -143433.4, .307, .952, 97, 72, 54, 28)
level(3043, -143401, .307, .952, 52, 48, 63, 24)
level(3242, -143466, .307, .952, 52, 48, 63, 24)
# Both riverside cycle paths pass UNDER the deck. Leaving them at the
# height of the upper quays makes the bridge clearance solver raise the
# asphalt by three metres right at the junction on Quai Gloesener.
level(3060, -143407, .307, .952, 16, 50, 59.8, 24)
level(3224, -143460, .307, .952, 16, 50, 59.8, 24)
print('Elevation range', h.min(), h.max())
for tx, tz in frame['tiles']:
    i, j = (tx-min(xs))*240, (tz-min(zs))*240
    name = f'{tx}_{tz}.bin'
    np.rint(h[j:j+241, i:i+241]*10).astype('<i2').tofile(dest/'terrain'/name)
    # Explicit no-data. The forest scatterer uses OSM polygons instead.
    np.full((481, 481), 255, dtype='u1').tofile(dest/'canopy'/name)
