import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { START_PLACES } from '../js/config.js';
import { manifestUrl } from '../js/regionboot.js';
import { project } from '../js/regions.js';
import { loadCity, chunkKey } from '../js/geo.js';
import { decodeMap } from '../js/mapcodec.js';
import { fetchGrid } from '../js/mapgrid.js';
import { wantedTiles } from '../scripts/lib/world-area.mjs';

const file=name=>new URL('../public/'+name,import.meta.url);
const manifest=JSON.parse(readFileSync(file(manifestUrl())));
const root=manifest.grids;
const pack=path=>decodeMap(gunzipSync(readFileSync(file(root+path+'.atc'))));

test('national manifest covers required tiles, vector, transit and height files',()=>{
  const keys=new Set(manifest.tiles.map(t=>t.tx+','+t.tz));
  assert.equal(keys.size,manifest.tiles.length);
  assert.equal(keys.size,wantedTiles().length);
  for (const [x,z] of wantedTiles()) assert.ok(keys.has(x+','+z));
  const routes=new Set();
  for (const t of manifest.tiles) {
    assert.ok(existsSync(file(t.f)),t.f);
    for(const dir of ['terrain','canopy']) assert.ok(existsSync(file(root+dir+'/'+t.tx+'_'+t.tz+'.atg')));
    for (const route of t.rt??[]) routes.add(route);
  }
  assert.ok(routes.size>0);
  for(const route of routes) assert.ok(existsSync(file(manifest.routes+route+'.atc')),route);
  const names=pack('places').places;
  assert.ok(names.length>18000);
  for(const n of ['Aš','Jablunkov','Šluknov','Vyšší Brod','Znojmo','Cheb','Břeclav','Opava']) {
    const p=names.find(p=>p.n===n);
    assert.ok(p,n);
    assert.ok(keys.has(p.p.map(v=>Math.floor(v/manifest.tile)).join(',')),n);
  }
  for(const [lat,lon] of [[50.22163,12.18958],[50.99,14.31],[48.60,14.31],[49.56,18.75]]) {
    const {x,z}=project(lat,lon);
    assert.ok(keys.has(Math.floor(x/4800)+','+Math.floor(z/4800)));
  }
});

test('each start streams its neighbourhood and lands in a street cell on measured terrain',async t=>{
  const count={maps:0};
  t.mock.method(globalThis,'fetch',async name=>{
    if (name.endsWith('.atc')) count.maps++;
    return new Response(readFileSync(file(name)));
  });
  for (const place of START_PLACES) {
    const city=await loadCity(manifestUrl()), {x,z,name}=place;
    const tx=Math.floor(x/4800),tz=Math.floor(z/4800);
    count.maps=0;
    await city.ensureTiles(x,z);
    assert.ok(count.maps>0 && count.maps<24,name+' loaded '+count.maps+' tiles');
    assert.equal(city.tileAt(tx,tz)?.state,2,name);
    assert.ok(city.chunkIndex.get(chunkKey(x,z))?.roads?.length,name+' has no street');
    const g=new Int16Array(await fetchGrid(root,'terrain',tx,tz,241));
    const h=g[Math.round((z-tz*4800)/20)*241+Math.round((x-tx*4800)/20)]/10;
    assert.ok(h>90 && h<1000,name+' elevation '+h);
    assert.equal((await fetchGrid(root,'canopy',tx,tz,481)).byteLength,481*481);
    console.log(name, count.maps, 'tiles', h+' m');
  }
});
