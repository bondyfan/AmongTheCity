// National raster pass, then only the vector tiles that can reach a changed
// interpolation stencil. One tile at a time. This measures the survey input
// to the profile fitter. The regression test exercises actual meshes and tyres.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { extendEdge, heightsFromBytes } from '../js/mapgrid.js';
import { geomOf, pointOn } from '../js/corridorgeom.js';
import { streetGrid, streetSurvey } from '../js/street-survey.js';
import { Terrain } from '../js/terrain.js';

const file = path => readFileSync(new URL('../public/' + path, import.meta.url));
const root = 'data/regions/cz/';
const { tiles, tile } = JSON.parse(file(root + 'manifest.json'));
const survey = new Terrain(tile);
const { n, res } = survey;
const count = { rasters: 0, candidates: 0, samples: 0, vectors: 0, ways: 0, changed: 0,
  protected: 0, steepBefore: 0, steepAfter: 0 };
const affected = [];
const near = ([a,b,c,d], x,z) => x >= a - 2*res && x <= c + 2*res && z >= b - 2*res && z <= d + 2*res;

for (const { tx, tz } of tiles) {
  const g = heightsFromBytes(gunzipSync(file(root + 'terrain/' + tx + '_' + tz + '.atg')), n);
  count.rasters++;
  if (!extendEdge(g, n)) continue;
  const fixed = streetGrid(g, n);
  if (fixed === g) continue;
  const key = tx + ',' + tz;
  count.candidates++;
  const points = [];
  for (let i = 0; i < g.length; i++) {
    if (g[i] === fixed[i]) continue;
    assert.ok(fixed[i] > g[i] && fixed[i] <= g[i] + 120);
    const x = i % n, z = Math.floor(i / n);
    assert.ok(x > 0 && x < n - 1 && z > 0 && z < n - 1);
    points.push([tx * tile + x * res, tz * tile + z * res]);
    count.samples++;
  }
  affected.push({ key, g, points });
}

for (const t of tiles) {
  const hits = affected.filter(({points}) => !t.wb || points.some(([x,z]) => near(t.wb,x,z)));
  if (!hits.length) continue;
  const data = decodeMap(gunzipSync(file(t.f)));
  count.vectors++;
  for (const { key, g, points } of hits) {
    survey.grids.clear();
    survey.grids.set(key, g);
    for (const list of [data.roads, data.rails]) for (const r of list ?? []) {
      if (r.p?.length < 2) continue;
      const { bb, L } = geomOf(r);
      if (!points.some(([x,z]) => near(bb,x,z))) continue;
      count.ways++;
      const view = streetSurvey(r, survey);
      if (r.br || r.l || (list === data.rails && r.t !== 'tram')) {
        count.protected++;
        assert.equal(view, survey);
      }
      if (view === survey) continue;
      const steps = Math.ceil(L / 2);
      let prev, maxChange = 0, before = 0, after = 0;
      for (let i = 0; i <= steps && steps; i++) {
        const {x,z} = pointOn(r, L * i / steps);
        if (!survey.ready(x,z)) { prev = null; continue; }
        const raw = survey.heightAt(x,z), y = view.heightAt(x,z);
        assert.ok(Number.isFinite(y));
        const change = Math.abs(y - raw);
        maxChange = Math.max(maxChange, change);
        if (prev && Math.max(change, prev.change) > .05) {
          before = Math.max(before, Math.abs(raw - prev.raw) * steps / L);
          after = Math.max(after, Math.abs(y - prev.y) * steps / L);
        }
        prev = {raw, y, change};
      }
      if (maxChange <= .05) continue;
      count.changed++;
      if (before > .15) count.steepBefore++;
      if (after > .15) count.steepAfter++;
      console.log(key, r.n ?? r.t, r.p[0], { maxChange, before, after });
      assert.ok(after <= Math.max(.15, before + .01), 'steeper street at ' + r.p[0]);
    }
  }
}
console.log(JSON.stringify(count));
