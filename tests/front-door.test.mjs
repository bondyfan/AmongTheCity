import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {buildingPlan,hasInterior} from '../js/interiors.js';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import {shellPieces} from '../js/pieces.js';
import {ordinaryDoor} from '../js/front-door-kit.js';
import {traceModels} from '../js/interior-ray.js';
import {WALK, INTERIOR} from '../js/config.js';
import {frontPlayer,openFront} from './open-front.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Matrix4}=await import('three');
const {frontageAccess}=await import('../js/front-access.js');
const {BuildingModel}=await import('../js/destructible.js');

function house(t) {
  const o=[[92756,62070.6],[92756.6,62081.7],[92747.5,62083.2],[92746.3,62072.3],[92746.5,62072.3]];
  const len=Math.hypot(9.1,1.5);
  const e={i:1,x:92752.05,z:62082.45,nx:1.5/len,nz:9.1/len,len,t:.5,w:2};
  const f={_id:2591031722,o,h:4.3,lv:1,t:'residential',r:'gabled',_ent:e};
  const p=buildingPlan(f,[],[],253.48);
  p.facades=false;
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  t.after(()=>m.dispose());
  m.addShell();
  const visitor=frontPlayer(m), y=visitor.y;
  const at=d=>frontPlayer(m,d).pos;
  const push=d=>m.pushOut(at(d),WALK.radius,y+INTERIOR.stepUp,y+INTERIOR.headroom);
  const ray=()=>traceModels([m],{...at(1),y:y+1},{x:-e.nx,z:-e.nz,y:0},2);
  return {m,e,y,visitor,at,push,ray,d:m.frontDoor};
}

test('Mostkovice shell closes on the centre seam, then moves its mesh, ray and collision together',t=>{
  const {m,d,push,visitor,at,ray,y}=house(t);
  assert.ok(d.near(visitor));
  assert.ok(push(-.13));
  assert.ok(m.entryLeaves.includes(ray()?.box));
  const sill=at(.42);
  assert.ok(Math.abs(m.supportY(sill.x,sill.z,y+.3)-y)<.03);
  assert.ok(d.use(visitor,[]));
  d.step(.2,visitor,[]);
  assert.equal(d.travel,0);
  assert.ok(d.pending);
  m.ensureInterior();
  d.step(.1,visitor,[]);
  assert.ok(d.travel>0 && d.travel<.5 && push(-.13));
  d.step(.45,visitor,[]);
  assert.equal(d.travel,1);
  assert.ok(!ray());
  for(let i=-1.38;i<1;i+=.06) assert.ok(!push(i),String(i));
  for (const {bits} of d.kit.wings) for (const {b} of bits) {
    const matrix=new Matrix4();
    (b.uv?m._shell:m._solid).getMatrixAt(b.slot,matrix);
    assert.ok(Math.abs(matrix.elements[12]-b.x)<.005 && Math.abs(matrix.elements[14]-b.z)<.005);
  }
  assert.ok(d.use(visitor,[]));
  d.step(.6,visitor,[]);
  assert.equal(d.travel,0);
  assert.ok(push(-.13) && m.entryLeaves.includes(ray()?.box));
});

test('inside exit opens outwards, closer yields to player and residents in the opening',t=>{
  const {m,d,at,y,push}=house(t);
  m.ensureInterior();
  const inside=frontPlayer(m,-1.45);
  assert.ok(d.use(inside,[]));
  d.step(.5,inside,[]);
  assert.equal(d.direction,-1);
  assert.ok(!push(-.13));
  const middle=frontPlayer(m,0);
  assert.ok(d.use(middle,[]) && d.open && d.warning);
  const away=frontPlayer(m,7);
  d.step(.9,away,[{model:m,y,...at(.15)}]);
  assert.ok(d.open && d.travel===1);
  d.step(.23,away,[]);
  assert.ok(!d.open && d.travel>0 && d.travel<1);
  d.step(.25,middle,[]);
  assert.equal(d.travel,1);
  d.step(1,away,[]);
  assert.ok(!d.travel && push(-.13));
});

test('no remote unlock, stale streamed request or invisible leaf on a destroyed frame',t=>{
  const {m,d,visitor}=house(t);
  const away=frontPlayer(m,4);
  assert.ok(!d.use(away,[]));
  assert.ok(!d.use({...visitor,y:visitor.y+3},[]));
  d.use(visitor,[]);
  assert.ok(!d.step(.1,away,[]) && !d.pending);
  m.ensureInterior();
  openFront(m);
  d.host.dead=true;
  m._dirty=true;
  m.sync();
  assert.ok(!m.frontDoor && !m.entryLeaves && !d.step(.2,visitor,[]));
});

test('scripted and public entrances retain control, a separate butcher counter does not own the residential door',()=>{
  const entrance={i:0,x:0,z:0,w:2};
  const p={use:'flats',entrance};
  for (const key of ['arcade','epee','alza','block','storeFittings','brand','sign','customFront'])
    assert.ok(!ordinaryDoor({...p,[key]:{}},{}),key);
  for (const f of [{_sf:0},{_counter:true},{sealed:true},{u:'restaurant'},{_butchers:[{e:entrance}]}])
    assert.ok(!ordinaryDoor(p,f));
  assert.ok(ordinaryDoor(p,{_butchers:[{e:{...entrance,x:3.2}}]}));
  assert.ok(ordinaryDoor({...p,use:'church'},{}));
  assert.ok(!ordinaryDoor({...p,use:'shop'},{}));
});

test('church retains intact paired arches beside the doorway and a supported landing above a grass verge',t=>{
  const len=24.3, o=[[0,0],[len,0],[len,13],[0,13]];
  const e={i:0,len,x:len/2,z:0,nx:0,nz:-1,w:2,t:.5};
  const f={_id:2591032162,o,t:'church',_use:'church',_ent:e,h:10.5,lv:1};
  const p=buildingPlan(f,[],[],253.9);
  p.cells={atlas:null,pin:[.0625,.9375]};
  const road={p:[[0,-8],[25,-8]],w:8,d:1};
  const cell={buildings:[f],roads:[road]};
  frontageAccess(p,cell,{heightAt:()=>254.12});
  assert.equal(p.typ,'church');
  assert.ok(p.approach[0]?.end>1.5);
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  t.after(()=>m.dispose());
  m.addShell();
  const entry=m.frontDoor;
  assert.ok(entry.kit.landing);
  assert.ok(m.supportY(e.x,-1.5,p.y0+.5)>254.12);
  const panels=m.pieces.filter(b=>b.uv && b.leaf==='ext' && b.z<.4 && b.hy>2);
  const bay=panels.find(b=>Math.abs(b.x-len/2)<.1);
  assert.ok(bay.frontAnchor && Math.abs(bay.uv[2]-bay.uv[0])<.003);
  const adjacent=panels.find(b=>Math.abs(b.x-len/2+2.7)<.1);
  assert.ok(adjacent.uv[2]<adjacent.uv[0],'outside face must reverse U to join the paired arch');
  frontageAccess(p,cell,{heightAt:()=>p.y0+.61});
  assert.ok(!p.approach[0]);
});

test('a majority of the local street inventory has a closed front, even before furniture streams',t=>{
  const file=new URL('../public/data/regions/cz/tiles/19_12.atc',import.meta.url);
  const {buildings,roads}=decodeMap(gunzipSync(readFileSync(file)));
  // Same slot and building order as the offline visit to this tile.
  const index=buildings.findIndex(f=>f.o[0][0]===92756 && f.o[0][1]===62070.6);
  assert.ok(index>=0);
  let closed=0, total=0;
  for (const [i,f] of buildings.entries()) {
    if (Math.hypot(f.o[0][0]-92752,f.o[0][1]-62082)>160 || !hasInterior(f)) continue;
    f._id=2591031722-index+i;
    const plan=buildingPlan(f,roads,buildings,253);
    if (!plan.entrance) continue;
    total++;
    if (plan.block) {closed++;continue;}
    if (!plan.ordinaryDoor) continue;
    const anchors=shellPieces(plan).filter(b=>b.frontAnchor);
    assert.ok(anchors.length,JSON.stringify([f.o[0],plan.use,plan.typ]));
    closed++;
  }
  t.diagnostic('Mostkovice '+closed+' closed fronts / '+total+' plans with an entrance');
  assert.ok(total>15 && closed>total*.5);
});

test('the painted door stays within the structural opening when the street preview appears',async t=>{
  const {MeshLambertMaterial}=await import('three');
  const {chunkKey}=await import('../js/geo.js');
  const {buildBuildingsMesh}=await import('../js/meshes.js');
  const {streetFront}=await import('../js/street-front.js');
  const {m,e}=house(t);
  const f={_id:m.f._id,o:m.f.o,t:m.f.t,h:m.f.h,lv:1,r:m.f.r,_ent:e};
  f._home=chunkKey(...f.o[0]);
  const cell={buildings:[f],roads:[]};
  const city={chunkIndex:new Map([[f._home,cell]])};
  const mat=new MeshLambertMaterial();
  const terrain={ready:()=>true,heightAt:()=>253.48};
  const street=streetFront(new Scene(),f,cell,253.48,terrain);
  t.after(()=>{street.batch.clear();mat.dispose()});
  assert.ok(street.ordinaryDoor && !f._plan);
  assert.deepEqual(street.doors,[m.plan.entrance]);
  for(const shellLod of [true,false]) {
    const group=buildBuildingsMesh(city,...f._home.split(',').map(Number),
      {facades:true,_facadeMat:mat,terrain,shellLod});
    t.after(()=>group.traverse(o=>o.geometry?.dispose()));
    const a=group.children.find(o=>o.material===mat).geometry.attributes;
    const offsets=[],heights=[];
    for (let i=0;i<a.position.count;i++) {
      const u=a.uv.getX(i),v=a.uv.getY(i);
      if(v<=.875 || u>=.125 || Math.abs(u-.0625)<1e-5 || Math.abs(a.normal.getY(i))>.01)continue;
      offsets.push((a.position.getX(i)-e.x)*e.nz-(a.position.getZ(i)-e.z)*e.nx);
      heights.push(a.position.getY(i));
    }
    assert.ok(offsets.length>=4);
    assert.ok(offsets.every(u=>Math.abs(Math.abs(u)-e.w/2)<.01));
    assert.ok(Math.abs(Math.max(...heights)-Math.min(...heights)-INTERIOR.entryH-INTERIOR.groundLift)<.01);
  }
});
