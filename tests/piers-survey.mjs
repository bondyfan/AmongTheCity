// Full local CZ data check. Run separately from the small geometry tests:
// "$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/piers-survey.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes,extendEdge } from '../js/mapgrid.js';
import { CHUNK } from '../js/config.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Terrain }=await import('../js/terrain.js');
const { riverbedInto }=await import('../js/riverbed.js');
const { Waters }=await import('../js/boating/waters.js');
const { makeDeck,deckY,bounds }=await import('../js/piers/deck.js');

const root='public/data/regions/cz/';
const json=f=>JSON.parse(readFileSync(root+f+'.json'));
const cells=([l,t,r,b],visit)=>{
  for (let i=Math.floor(l/CHUNK);i<=Math.floor(r/CHUNK);i++)
    for (let j=Math.floor(t/CHUNK);j<=Math.floor(b/CHUNK);j++) visit(i+','+j);
};

test('all CZ piers have dry and wet anchors, real terrain and a reachable first step',()=>{
  const dir=json('piers/index'), terrain=new Terrain(dir.tile);
  const packs=new Set(Object.values(dir.index).flat());
  const all=[...packs].flatMap(k=>json('piers/'+k).items);
  const chunkIndex=new Map();
  for (const rec of all) cells(bounds(rec),key=>chunkIndex.set(key,{water:[],roads:[]}));
  for (const key of Object.keys(dir.index)) {
    const [a,b]=key.split('_').map(Number);
    const g=heightsFromBytes(gunzipSync(readFileSync(root+'terrain/'+key+'.atg')),terrain.n);
    assert.ok(extendEdge(g,terrain.n),key);
    riverbedInto(g,a,b,terrain.n,terrain.res,terrain.tile);
    terrain.grids.set(a+','+b,g);
  }
  // Match by complete water extent, not the tile that owns the pier.
  const sites=all.map(bounds);
  for (const {wb,f} of json('manifest').tiles) {
    if (!wb || !sites.some(([a,b,c,d])=>wb[0]<=c && wb[1]<=d && wb[2]>=a && wb[3]>=b)) continue;
    for (const w of decodeMap(gunzipSync(readFileSync('public/'+f))).water)
      cells(bounds(w),k=>chunkIndex.get(k)?.water.push(w));
  }
  const waters=new Waters({terrain,city:{chunkIndex}},null);
  const issues=[],materials={};
  for (const rec of all) {
    const deck=makeDeck(rec,waters);
    if (!deck || waters.at(...rec.bank)) { issues.push(rec.id+' anchors'); continue; }
    const step=deckY(deck,...rec.bank)-terrain.heightAt(...rec.bank);
    const dry=deck.rims.flat().some(p=>!waters.at(...p) && p[2]-terrain.heightAt(...p)<=.32);
    if (!dry || !(step>=0 && step<.35)) issues.push(rec.id+' landing '+step);
    const water=waters.level(waters.at(...rec.wet),...rec.wet);
    if (!(deckY(deck,...rec.wet)>water)) issues.push(rec.id+' submerged');
    materials[rec.material]=(materials[rec.material]??0)+1;
  }
  console.log({grids:terrain.grids.size,decks:all.length,materials,issues:issues.length});
  assert.deepEqual(issues,[]);
});
