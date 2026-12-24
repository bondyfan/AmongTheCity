import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { LandmarkBatch, landmarkExtras, landmarkOf, inLandmark, solidHas, landmarkSolids, SWITCH } = await import('../js/landmarks.js');
const { CENTRE, SQUARE } = await import('../js/brno-centrum/index.js');
const { chunkKey } = await import('../js/geo.js');
const { Terrain, groundFor } = await import('../js/terrain.js');
const { K } = await import('../js/landmarkskit.js');
const { CHUNK, LAYER_Y } = await import('../js/config.js');
const read = file=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+file,import.meta.url)));
const terrain = new Terrain();
terrain.grids.set('12,19',heightsFromBytes(read('terrain/12_19.atg'),terrain.n));
const tile=decodeMap(read('tiles/12_19.atc'));
const near=([x,z])=>Math.hypot(x-61062,z-93091)<265;
const buildings=tile.buildings.filter(f=>f.o.some(near));
const roads=tile.roads.filter(f=>f.p.some(near));
for(const f of buildings) f._home=chunkKey(...f.o[0]);
const find=l=>buildings.filter(f=>landmarkOf(f)===l);

test('switch removes the centre meshes, replacements and furniture masks together',()=>{
  assert.ok(!landmarkExtras(511,779,CHUNK).some(e=>SQUARE.includes(e)));
  const [house]=find(CENTRE[0]);
  SWITCH.on=false;
  try {
    assert.equal(landmarkOf(house),null);
    assert.equal(landmarkSolids(house),null);
    assert.ok(!inLandmark([],61080.6,93089.9));
    assert.equal(landmarkExtras(508,775,CHUNK).length,0);
  } finally { SWITCH.on=true; }
});

test('Brno centre replaces exactly the northern corner and St James, using actual tile footprints',()=>{
  for(const l of CENTRE) {
    const matches=find(l);
    assert.equal(matches.length,1,l.id);
    const {o,...other}=matches[0];
    delete other._lm;
    assert.equal(landmarkOf({...other,o:o.slice(3).concat(o.slice(0,3))}),l);
    assert.notEqual(landmarkOf({...other,o:o.map(([x,z])=>[x+20,z])}),l);
  }
  for(const name of ['Omega','U Čtyř mamlasů','Kleinův palác','Lidl','Humanic','Herringův palác']) {
    assert.equal(landmarkOf(buildings.find(f=>f.n===name)),null,name);
  }
});

test('both cells across the clock seam own solid contact, spawn and tram tracks stay open',()=>{
  const [house]=find(CENTRE[0]);
  const cells=new Set(house.o.map(p=>chunkKey(...p)));
  const solids=landmarkSolids(house);
  for(const [x,z] of [[61079.96,93089.9],[61081.38,93089.9],[61023,93037],[61074.45,93042],[61004.7,93040.8]]) {
    assert.ok(cells.has(chunkKey(x,z)));
    assert.equal(solids.filter(s=>solidHas(s,x,z)).length,1);
  }
  for(const [x,z] of [[61062,93091],[61067.1,93089],[61071.1,93087.6],[61082,93090],[61017,93037],[61069,93042]]) {
    assert.ok(!solids.some(s=>solidHas(s,x,z)));
  }
  assert.ok(inLandmark([],61080.6,93089.9));
  assert.ok(inLandmark([],61100.1,93116.1));
  assert.ok(!inLandmark([],61088.7,93085.4));
});

test('clock and fountain are complete in their home chunks at the real terrain heights',()=>{
  const key=chunkKey(61080.65,93089.9);
  const extra=landmarkExtras(...key.split(',').map(Number),CHUNK).find(e=>e.id==='brno-svoboda-sochy');
  const batch=new LandmarkBatch();
  batch.extra(extra,{key,terrain,chunkOf:chunkKey});
  const pos=batch.sink.pos;
  const bounds=(x,z,r)=>{
    let top=-Infinity,radius=0;
    for(let i=0;i<pos.length;i+=3) {
      const d=Math.hypot(pos[i]-x,pos[i+2]-z);
      if(d>r) continue;
      top=Math.max(top,pos[i+1]);
      radius=Math.max(radius,d);
    }
    return [top-terrain.heightAt(x,z),radius];
  };
  const [height,base]=bounds(61080.65,93089.9,3);
  assert.ok(Math.abs(height-LAYER_Y.paved-5.8)<.04);
  assert.ok(Math.abs(base-1.54)<.01);
  const other=chunkKey(61074.45,93042.15);
  assert.notEqual(key,other);
  assert.equal(bounds(61074.45,93042.15,8)[1],0);
  batch.extra(extra,{key:other,terrain,chunkOf:chunkKey});
  assert.ok(Math.abs(bounds(61074.45,93042.15,8)[1]*2-15)<.1);
});

test('stone at the start stays above the plaza and clear of the wheel rims',()=>{
  const key=chunkKey(61062,93091);
  const batch=new LandmarkBatch();
  const extra=landmarkExtras(...key.split(',').map(Number),CHUNK).find(e=>e.id==='brno-svoboda-zula');
  batch.extra(extra,{key,terrain,chunkOf:chunkKey});
  const {pos,uv}=batch.sink;
  let samples=0;
  for(let i=0;i<pos.length;i+=3) {
    if(uv[i/3*2]!==K.flagstone/16) continue;
    const x=pos[i],z=pos[i+2];
    if(Math.hypot(x-61062,z-93091)>7) continue;
    const excess=pos[i+1]-terrain.heightAt(x,z)-LAYER_Y.paved;
    assert.ok(excess>0 && excess<.03);
    samples++;
  }
  assert.ok(samples>30);
});

function assemble(key) {
  const [cx,cz]=key.split(',').map(Number), marks=new Map(), batch=new LandmarkBatch();
  const ctx={key,cx,cz,terrain,marks,buildings,roads,chunkOf:chunkKey};
  for(const l of CENTRE) for(const f of find(l)) if(f._home===key)
    batch.add(l,f,groundFor(f,terrain),terrain,roads,ctx);
  for(const e of landmarkExtras(cx,cz,CHUNK)) if(SQUARE.includes(e)) batch.extra(e,ctx);
  return {marks,batch};
}

test('landmark geometry survives independent rebuilds, has finite channels and complete frontages',()=>{
  let total=0;
  const labels=new Set();
  for(let cx=508;cx<=509;cx++) for(let cz=773;cz<=776;cz++) {
    const key=cx+','+cz;
    const {marks,batch}=assemble(key), again=assemble(key);
    assert.deepEqual(marks,again.marks);
    for(const text of marks.keys()) labels.add(text);
    const geo=batch.geo(), rebuilt=again.batch.geo();
    if(!geo) continue;
    total+=batch.sink.tris;
    for(const [channel,attr] of Object.entries(geo.attributes)){
      assert.ok(attr.array.every(Number.isFinite),key+' '+channel);
      assert.deepEqual(attr.array,rebuilt.attributes[channel].array);
      if(channel.startsWith('uv')) assert.ok(attr.array.every(n=>n>=0&&n<=1));
    }
    geo.dispose(); rebuilt.dispose();
  }
  for(const name of ['OMEGA','U MAMLASŮ','KLEINŮV PALÁC','DŮM PÁNŮ Z LIPÉ','HUMANIC','KFC']) assert.ok(labels.has(name),name);
  console.log('Brno triangles',total,'signs',labels.size);
  assert.ok(total>10000 && total<92000);
});
