import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { _setRegionForTest, mapUrl, project, unproject } from '../js/regions.js';

register(new URL('./three-alias.mjs', import.meta.url));
_setRegionForTest('be-liege');
const { CHUNK, WALK, INTERIOR } = await import('../js/config.js');
const { chunkKey, pointInPolygon } = await import('../js/geo.js');
const { Terrain, groundFor } = await import('../js/terrain.js');
const { stampLiege } = await import('../js/liege/streets.js');
const { isTamTam, isPotDor, atPotPortal } = await import('../js/liege/carre-site.js');
const { CARRE, frontage } = await import('../js/liege/carre.js');
const { LandmarkBatch, landmarkExtras, landmarkOf } = await import('../js/landmarks.js');
const { hasInterior, buildingPlan } = await import('../js/interiors.js');
const { shellPieces, interiorPieces } = await import('../js/pieces.js');

const read = p => readFileSync(new URL('../public/'+p,import.meta.url));
const manifest = JSON.parse(read(mapUrl('manifest')));
const slot = manifest.tiles.findIndex(t=>t.tx===0 && t.tz===-31);
const {buildings,roads} = decodeMap(gunzipSync(read(manifest.tiles[slot].f)));
const terrain = new Terrain();
terrain.grids.set('0,-31',heightsFromBytes(gunzipSync(read(manifest.grids+'terrain/0_-31.atg')),241));
buildings.forEach((f,i)=>{
  f._id = (slot+1)*(1<<20)+i+1;
  f._home = chunkKey(...f.o[0]);
});
for(const _ of stampLiege(buildings,roads)) {}
const [tam] = buildings.filter(isTamTam);
const [pot] = buildings.filter(isPotDor);
const planFor = f => buildingPlan(f,roads,buildings,groundFor(f,terrain));

test('Bergerue 12 keeps its mapped door, two floors and normal interior',()=>{
  assert.equal(buildings.filter(isTamTam).length,1);
  const p=planFor(tam), e=p.entrance;
  assert.ok(isTamTam(p) && hasInterior(tam));
  assert.equal(landmarkOf(tam),null);
  assert.equal(p.sign,null);
  assert.equal(p.storeys,2);
  assert.ok(Math.abs(e.len-6.303)<.01 && e.w>=2);
  const {lat,lon}=unproject(e.x,e.z);
  assert.ok(Math.abs(lat-50.642391)<.000002 && Math.abs(lon-5.569765)<.000002);
  // OpenStreetMap node 5543601716 (mapcarta.com/fr/N5543601716).
  const {x,z}=project(50.64238,5.56975);
  assert.ok(pointInPolygon(x,z,tam.o));
  assert.ok(!isTamTam({...tam,n:'Another pub'}));
  assert.ok(!isTamTam({...tam,o:pot.o}));
  assert.ok(!isPotDor({...pot,o:tam.o}));
  const F=frontage(null,tam,e.i);
  const jamb=[...shellPieces(p),...interiorPieces(p)].filter(piece=>{
    const [u,v]=F.local(piece.x,piece.z);
    const y=piece.y-p.ground;
    return Math.abs(u)<.85 && Math.abs(v)<.25 && y>.55 && y<2.1;
  });
  assert.equal(jamb.length,0,'no centre mullion across the doorway');
});

test('the golden pot and the shop door face Rue du Pot d’Or, away from the pole',()=>{
  assert.equal(buildings.filter(isPotDor).length,1);
  const p=planFor(pot),e=p.entrance;
  assert.ok(hasInterior(pot) && !p.sign);
  assert.equal(e.i,1);
  const [u,v]=frontage(null,pot,1).local(e.x,e.z);
  assert.ok(Math.abs(u-1.31)<.001 && Math.abs(v)<.001);
  assert.ok(atPotPortal(e.x+e.nx,e.z+e.nz));
  assert.ok(!atPotPortal(e.x+4,e.z));
});

const lanes=roads.filter(r=>['En Bergerue','Rue Saint-Jean-en-Île','Rue des Célestines',
  "Rue du Pot d'Or","Rue d'Amay"].includes(r.n));
const [extra]=CARRE;
function render() {
  const batch=new LandmarkBatch(),marks=new Map();
  const [x0,z0,x1,z1]=extra.box;
  // Hand the same overlapping features to every cell, just as at a tile seam.
  for(let cx=Math.floor(x0/CHUNK);cx<=Math.floor(x1/CHUNK);cx++) {
    for(let cz=Math.floor(z0/CHUNK);cz<=Math.floor(z1/CHUNK);cz++) {
      const key=cx+','+cz;
      assert.ok(landmarkExtras(cx,cz,CHUNK).includes(extra));
      batch.extra(extra,{key,buildings,roads:lanes,terrain,marks,chunkOf:chunkKey});
    }
  }
  return {sink:batch.sink,marks};
}
const {sink,marks}=render();

test('Le Carré streams once per owner, with a bounded mesh and existing sign atlas',()=>{
  for(const [x,z] of [[0,0],[3440,-145600],[-38850,740]]) {
    assert.ok(!landmarkExtras(Math.floor(x/CHUNK),Math.floor(z/CHUNK),CHUNK).includes(extra));
  }
  assert.equal(marks.get('@carre/tam').pos.length,2*18,'fascia and back bar');
  assert.equal(marks.get('@carre/menu/TAM-TAM').pos.length,18);
  for(const key of ['street/EN/BERGERUE','street/RUE/D’AMAY','street/RUE/DU POT D’OR',
    'street/RUE/SAINT-JEAN-EN-ÎLE','street/RUE/DES CÉLESTINES','bar/LES PETITS RIENS']) {
    assert.ok(marks.has('@carre/'+key),key);
  }
  assert.ok(sink.tris>10000 && sink.tris<55000);
  for(const a of [sink.pos,sink.col,sink.nrm,sink.uv,sink.uv1]) assert.ok(a.every(Number.isFinite));
  assert.equal(sink.uv1.length,sink.tris*6);
  assert.ok(sink.uv.some((x,i)=>i%2 && x>.9),'night lighting');
  assert.deepEqual(render().marks,marks);
});

test('pedestrian axes and the walk from En Bergerue to the counter stay clear',()=>{
  assert.equal(new Set(lanes.map(r=>r.n)).size,5);
  const F=frontage(null,tam,0), ground=groundFor(tam,terrain);
  const pos=sink.pos;
  for(let i=0;i<pos.length;i+=3) {
    const x=pos[i],y=pos[i+1],z=pos[i+2];
    const [u,v]=F.local(x,z);
    if(v>-.8 && v<2.6 && y>ground+.34 && y<ground+2.03) {
      assert.ok(Math.abs(u)>.76,'clear front aisle');
    }
    const h=y-terrain.heightAt(x,z);
    if(h<.08 || h>INTERIOR.headroom+.16) continue;
    for(const r of lanes) for(let j=1;j<r.p.length;j++) {
      const [a,b]=r.p[j-1], [c,d]=r.p[j], dx=c-a,dz=d-b;
      const along=(x-a)*dx+(z-b)*dz;
      if(along<0 || along>dx*dx+dz*dz) continue;
      const gap=Math.abs((x-a)*dz-(z-b)*dx)/Math.hypot(dx,dz);
      assert.ok(gap>WALK.radius+.05,r.n+' at '+x+','+z);
    }
  }
});
