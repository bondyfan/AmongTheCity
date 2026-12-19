# Space Coast (us-cape)

Local data import for the separate country pack. Use an empty scratch directory.
Only the resulting map files in `public/data/regions/us-cape/` belong in the
game. See [credits and licences](../../public/data/regions/us-cape/credits.txt).
The regular public-data filter includes the pack. No second upload path is needed.

## Inputs

* [Geofabrik Florida](https://download.geofabrik.de/north-america/us/florida.html)
  extract of December 18, 2026 as `florida.osm.pbf`.
* [USGS 3DEP N29W081](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n29w081/USGS_13_n29w081.tif)
  as `dem.tif`. [USGS metadata](https://data.usgs.gov/datacatalog/data/USGS%3A3a81321b-c153-416f-98b7-cc8e5f0e17c3).
* [WorldCover v200 N27W081](https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N27W081_Map.tif)
  as `cover.tif`. The coast and wetland mask reflect 2021 land cover.
* Project Node dependencies and a Python environment with rasterio, numpy,
  scipy, shapely and Pillow.

## Import

Run from the checkout root with the Python environment active and `work`
set to the absolute path containing the three input files.

```sh
export ATC_REGION=us-cape NODE_OPTIONS=--max-old-space-size=4096
RAW_DIR="$work/split" node scripts/split-extracts.mjs "$work/florida.osm.pbf"
node scripts/cape/prepare.mjs "$work"
RAW_DIR="$work/clean" OUT_DIR="$work/pack" PLACES_FILE="$work/places.json" node scripts/import-country.mjs
python scripts/cape/terrain.py "$work"
GRID_DIR="$work/grids" OUT_DIR="$work/pack" node scripts/pack-heights.mjs
node scripts/cape/chart.mjs "$work"
cp -R "$work/pack/" public/data/regions/us-cape/
node --max-old-space-size=4096 --test tests/cape.test.mjs
```

Check changed OSM way IDs, rail alignment and service roads against the new
snapshot on each refresh. Keep the credits file. The photographic imagery of
the source maps is not part of this package.

## Alignment and limits

The 6 × 6 tiles include over 3 km of extra terrain beyond the 10 km circle
centred on LC-39A. The world frame and pad-to-lift contract are in
[js/cape/site.js](../../js/cape/site.js). The survey-derived axes are within
12 m of the rounded launch site locations in the
[SpaceX Falcon User’s Guide, launch facilities](https://www.spacex.com/assets/media/falcon-users-guide-2025-05-09.pdf#page=69).
The VAB follows [NASA dimensions](https://www.nasa.gov/centers-and-facilities/kennedy/iconic-kennedy-structures-stand-the-test-of-time/).
The two gravel tracks of the Crawlerway follow the separate OSM ways with
12.2 m per track per the [KSC Historic Properties Guide](https://tdglobal.ksc.nasa.gov/servlet/sm.web.Fetch/Historic_Properties_Guide.pdf?did=941446&rhid=1000&type=released#page=13).

The rail aprons, tower geometry, crew access, lights and signs are game
models. Small roads are widened, gates omitted and the service lane near
the SLC-40 hangar diverted for play. Water levels use a common zero with
synthetic depths. Smaller islands, ditches, ramps and buildings are simplified.
The display clock uses fixed Eastern Standard Time. The two flights represent
[Dragon at SLC-40](https://www.nasa.gov/news-release/liftoff-nasas-spacex-crew-9-launches-to-international-space-station/)
and a fictional crew configuration of [Falcon Heavy at LC-39A](https://science.nasa.gov/blogs/europa-clipper/2024/10/14/liftoff-of-nasas-europa-clipper-2/).
