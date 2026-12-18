# Liège

This is a local extract of the Meuse valley. Sixteen 4.8 km tiles cover
19.2 × 19.2 km, approximately 50.5397–50.7123° N and 5.3993–5.6707° E.
The centres of Liège, Ans, Seraing and Herstal are inside. The square can
cut roads and municipal boundaries. A region transfer loads a new map.
The Belgian map has no road connection to the Czech one.

The HUD uses point labels and proximity. Glain's label is limited to 350 m
so it does not cover [Place Nicolaï in Ans](https://www.ans-ville.be/vivre-a/copy_of_associations).
This does not attempt to reproduce cadastral boundaries.

In free play at `/?devmode`, open Settings and Dev. Choose Gare des
Guillemins, place Saint-Lambert, quai de Rome or pont de Fragnée. A Czech destination
such as Pardubice hl. nádraží transfers back. Crossings leave the vehicle
in the source world. Within Liège a car can come along. M opens the map.

## Data

Use a fresh scratch directory as `work` outside the checkout. The splitter
clears JSON files in its output directory on startup. It needs these inputs.

* [Geofabrik Belgium](https://download.geofabrik.de/europe/belgium.html)
  as `$work/belgium.osm.pbf`, December 17, 2026 extract. The trim step
  refers to specific OSM feature IDs. Recheck matches on newer snapshots.
* [Copernicus GLO-30 N50 E005](https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N50_00_E005_00_DEM/Copernicus_DSM_COG_10_N50_00_E005_00_DEM.tif)
  as `$work/tile.tif`. Python needs numpy, rasterio, scipy and shapely 2.
* [Attribution, licence and data access](../../public/data/regions/be-liege/credits.txt)

Run the data import from the repository root.

```sh
export ATC_REGION=be-liege NODE_OPTIONS=--max-old-space-size=4096
RAW_DIR="$work/split" node scripts/split-extracts.mjs "$work/belgium.osm.pbf"
node scripts/liege/trim.mjs "$work/split" "$work/clipped"
python3 scripts/liege/rivers.py "$work/clipped" "$work/clean"
OSM_DIR="$work" OUT_DIR="$work/gaz" node scripts/fetch-places.mjs
RAW_DIR="$work/clean" OUT_DIR="$work/pack" PLACES_FILE="$work/gaz/places.json" node scripts/import-country.mjs
python3 scripts/liege/terrain.py "$work/tile.tif" "$work/grids"
GRID_DIR="$work/grids" OUT_DIR="$work/pack" node scripts/pack-heights.mjs
```

Compare the resulting pack with `public/data/regions/be-liege/`. Keep the
credits with it. Run `node --test tests/liege.test.mjs` after updating it.
The test reads the shipped binary data, including the river polygons.
The height surface is smoothed and adjusted at the two plazas, quays and
under the bridge. The canopy grid records no survey. Trees use OSM land use.

## Model references

Original procedural geometry in `js/liege/`. No source photographs or
third-party models are packaged. The landmarks approximate the exteriors.

* [Guillemins, Eiffage](https://eiffageconstructionbelux.be/en/references/liege-guillemins-station/)
  and [station construction drawings](https://www.rail-be.net/L2/Liege/Accessoires_L2/journal-liegeweb.pdf#page=6).
  The 39 steel ribs, high vault and two overhangs span the mapped rails.
* [Palais des Princes-Évêques, Visit Liège](https://www.visitezliege.be/fr/offre/palais-des-princes-eveques).
  The south gate opens through to the first court with its 60 columns.
* [Pont de Fragnée, Wallonie](https://connaitrelawallonie.wallonie.be/culture-et-patrimoine/patrimoine/pont-de-fragnee-liege).
  Three spans, four gilded figures, lanterns and ornamental parapets.
  The two pier footprints would otherwise be generic service buildings.
  On survey changes, check the approach levels against `js/liege/deck.js`.
