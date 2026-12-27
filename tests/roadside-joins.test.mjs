import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { heightsFromBytes } from '../js/mapgrid.js';
import { pointOn } from '../js/corridorgeom.js';
import { nearestSeg } from '../js/roadsegments.js';
import { GroundContact } from '../js/ground-contact.js';
import { GrassMask } from '../js/grassmask.js';
import { LAYER_Y } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Terrain }=await import('../js/terrain.js');
const { loadCity }=await import('../js/geo.js');
const { CityWorld, conformTerrainTile }=await import('../js/city.js');
const { buildChunkMeshes, makeMaterials }=await import('../js/meshes.js');
const { orthoQuad }=await import('../js/ortho.js');
const { SURF }=await import('../js/surfaces.js');
const cell=(roads=[],green=[])=>({roads,green,rails:[],buildings:[],water:[],paved:[],trees:[]});
const materials=terrain=>Object.assign(makeMaterials(),{
  terrain,trees:false,facades:false,lamps:false,hidden:{has:()=>true}
});

for (const ultra of [false,true]) test('two road edges constrain a grass fan across a chunk boundary, ultra='+ultra,()=>{
  const across={t:'service',w:6,d:1,p:[[0,60],[120,60]]};
  const beyond={t:'secondary',w:8,d:1,p:[[121,0],[121,120]]};
  const mask=new GrassMask({chunkIndex:new Map([['0,0',cell([across])],['1,0',cell([beyond])]])});
  mask.ultra=ultra;
  mask._build('0,0');
  const edge={};
  assert.equal(mask.heightAt(118,64),0);
  assert.ok(mask.heightAt(116.8,63.12,false,edge)>0);
  assert.ok(Math.abs(edge.distance-.12)<1e-6);
  assert.ok(Math.abs(edge.second-.2)<1e-6);
  mask.heightAt(50,90,false,edge);
  assert.equal(edge.second,Infinity);
});

test('a hillside wood meets its own bed and stops at the adjoining aerial tile',()=>{
  const green=[
    {_id:1,t:'wood',_home:'-1,0',o:[[-55,20],[45,20],[45,91],[-55,91]]},
    {_id:2,t:'meadow',_home:'-1,0',o:[[-18,23],[-4,23],[-4,61],[-18,61]]},
    {_id:3,t:'grass',_home:'-1,0',o:[[-17,24],[-6,24],[-6,60],[-17,60]]}
  ];
  const city={tile:4800,chunkIndex:new Map([['-1,0',cell([],green)],['0,0',cell([],green)]])};
  const terrain={heightAt:(x,z)=>200+.6*Math.sin(x*.31)*Math.cos(z*.27),ready:()=>true,res:20};
  const mats=materials(terrain), photo=new T.MeshBasicMaterial();
  mats.ortho={orthoGroundMesh:(i,j)=>i===0 ? orthoQuad(i,j,{lx:0,lz:0,S:1},terrain,photo) : null};
  const meshes=[];
  for (const i of [-1,0]) {
    const group=buildChunkMeshes(city,i,0,mats,'full');
    group.updateMatrixWorld(true);
    meshes.push(...group.children.filter(m=>m.material===mats.flat || m.material===photo));
  }
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
  for (const x of [-35.7,-8.7,-.08,.08,18.3]) {
    ray.ray.origin.set(x,204,36.7);
    const hits=ray.intersectObjects(meshes,false);
    const leaves=hits.filter(h=>h.object.geometry.attributes.surf?.getX(h.face.a)===SURF.forest);
    if (x>0) {
      assert.equal(leaves.length,0);
      assert.equal(hits[0].object.material,photo);
    } else {
      // On a shared diagonal the ray returns both adjoining faces.
      assert.ok(leaves.length>0);
      const soil=hits.at(-1).point.y;
      for (const h of leaves) assert.ok(Math.abs(h.point.y-soil-(LAYER_Y.green-.024))<.0001);
      if (x===-8.7) {
        const meadow=hits.find(h=>h.object.geometry.attributes.surf.getX(h.face.a)===SURF.meadow);
        assert.ok(hits[0].point.y>meadow.point.y+.01 && meadow.point.y>leaves[0].point.y+.01);
        assert.ok(Math.abs(hits[0].point.y-soil-LAYER_Y.green)<.0001);
      }
    }
  }
});

// Inspect the uploaded triangle positions including the faraway owner of a
// through road. A centreline-only check misses the triangular grass overlap.
function surfaces(reader,world,x,z) {
  reader.prepare(world,x,z,0);
  let top=-Infinity, material, deck=-Infinity;
  for (const t of reader.triangles) {
    const dx=x-t.x,dz=z-t.z,b=dx*t.ux+dz*t.uz,c=dx*t.vx+dz*t.vz;
    if (b<-.00001 || c<-.00001 || b+c>1.00001) continue;
    const h=t.y+t.sx*dx+t.sz*dz;
    if (t.id===SURF.asphalt) deck=Math.max(deck,h);
    if (h>top) { top=h; material=t.id; }
  }
  return {material,deck};
}

test('Zlín sloped junction keeps both roads, their markings and contact above the verges',async t=>{
  const read=path=>readFileSync(new URL('../public/'+path,import.meta.url));
  const dir='data/regions/cz/',path=dir+'manifest.json';
  const manifest=JSON.parse(read(path));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===28 && [19,20].includes(row.tz));
  t.mock.method(globalThis,'fetch',async name=>new Response(name===path ? JSON.stringify(manifest) : read(name)));
  const city=await loadCity(path);
  await city.ensureTiles(134979,95410);
  const terrain=new Terrain();
  for (let x=27;x<=29;x++) for (let z=18;z<=21;z++)
    terrain.grids.set(x+','+z,heightsFromBytes(gunzipSync(read(dir+'terrain/'+x+'_'+z+'.atg')),241));
  for (const z of [19,20]) conformTerrainTile(terrain,city,28,z);
  const world=Object.assign(Object.create(CityWorld.prototype),{
    city,terrain,ground:{classAt:()=>0},built:new Map(),mats:materials(terrain)
  });
  const roads=city.chunkIndex.get('1124,795').roads;
  const service=roads.find(r=>r.t==='service' && Math.hypot(r.p[0][0]-134997.5,r.p[0][1]-95418.1)<.25);
  const main=roads.find(r=>r.t==='secondary');
  const at=nearestSeg(main,...service.p[0],15,{});
  for (const key of new Set([service._home,main._home,'1124,795','1125,795']))
    world.built.set(key,buildChunkMeshes(city,...key.split(',').map(Number),world.mats,'full'));
  const reader=new GroundContact();
  // The added interior vertices must not turn into parallel gutters.
  const ramp=pointOn(service,6.6);
  for (const fraction of [.125,.25,.375,.5,.625,.75,.875]) {
    const offset=(fraction-.5)*service.w;
    const x=ramp.x+offset*ramp.tz,z=ramp.z-offset*ramp.tx,tyre={};
    reader.prepare(world,x,z,1);
    reader.read(tyre,world,{y:world.heightAt(x,z)},x,z);
    assert.equal(tyre.id,SURF.asphalt);
    assert.ok(tyre.u>.2 && tyre.u<.36);
    assert.ok(Math.abs(tyre.across-fraction)<.03,'across '+[tyre.across,fraction]);
  }
  for (const r of [main,service]) {
    let points=0,paint=0,worst=0;
    for (let l=-r.w/2+.08;l<r.w/2-.05;l+=.121) {
      for (let i=0;i<=(r===main?24:16);i+=.102) {
        const p=pointOn(r,r===main?at-12+i:i),x=p.x-l*p.tz,z=p.z+l*p.tx;
        const {material,deck}=surfaces(reader,world,x,z);
        assert.ok(material===SURF.asphalt || material===SURF.paint,'surface '+material+' at '+[x,z]);
        const contact=world.surfaceY(x,z).y;
        assert.ok(Math.abs(world.heightAt(x,z)-contact)<.001);
        worst=Math.max(worst,Math.abs(contact-deck));
        if (material===SURF.paint) paint++;
        points++;
      }
    }
    assert.ok(paint>0);
    assert.ok(worst < (r===main ? .025 : .05),r.t+' deck error '+worst);
    t.diagnostic(r.t+' samples='+points+' paint='+paint+' maxError='+worst.toFixed(4)+' m');
  }
});
