import test from 'node:test';
import { openFront } from './open-front.mjs';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { stampDistricts, OLD, SUBURB, VILLAGE } from '../js/czech-districts.js';
import { joinery, householdBank, withRun } from '../js/households.js';
import { facadeRows, litStart, litTexel, rowFor, PARTY_ROLE, PIN_U, PIN_V } from '../js/typology.js';
import { buildingPlan, classify } from '../js/interiors.js';
import { shellPieces } from '../js/pieces.js';
import { chunkKey } from '../js/geo.js';
import { packVertices } from '../js/webgpu/geometry.js';
import { INTERIOR, WALK } from '../js/config.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { MeshLambertMaterial, Scene }=await import('three');
const { frontageAccess }=await import('../js/front-access.js');
const { BuildingModel }=await import('../js/destructible.js');
const { WindowDamage }=await import('../js/window-damage.js');
const { litTexture, houseDoorUV }=await import('../js/facadeatlas.js');
const { buildBuildingsMesh }=await import('../js/meshes.js');

function homes(tile) {
  const {buildings,roads}=JSON.parse(readFileSync(new URL('../public/data/tiles/'+tile+'.json',import.meta.url)));
  buildings.forEach((f,i)=>{f._id=i+1});
  for(const _ of stampDistricts(buildings,roads)) { /* finish the tile */ }
  return buildings.filter(f=>f.o?.length>=3 && classify(f)==='house' && facadeRows(f,'house').joinery);
}
const village=homes('0_0');
const pair=[2239.7,2216.5].map(x=>village.find(f=>f.o[0][0]===x && Math.abs(f.o[0][1]-3996)<2));

test('ordinary Czech joinery varies independently of the plaster cell and tile numbering',()=>{
  const [a,b]=pair.map(f=>facadeRows(f,'house'));
  assert.deepEqual(a.mid.cell,b.mid.cell);
  assert.notEqual(a.joinery.sash,b.joinery.sash);
  assert.deepEqual(facadeRows({...pair[0],_id:9876},'house').joinery,a.joinery);
  for(const list of [village,homes('0_-1')]) {
    assert.ok(list.length>50);
    assert.equal(new Set(list.map(f=>facadeRows(f,'house').joinery.sash)).size,5);
  }
  const profile=changes=>facadeRows({...pair[0],...changes},'house').joinery;
  for(const z of [VILLAGE,SUBURB]) assert.ok(profile({_cz:16+z}));
  for(const change of [{_cz:16+OLD},{_id:141563563},{n:'Vila'},{u:'cafe'},{_brand:{}},{sealed:1},{_sq:[1,2]},
    {o:pair[0].o.map(([x,z])=>[x-98000,z-10000])}]) assert.equal(profile(change),undefined);
});

test('the 480 bay treatments fit beside all reachable night texels and survive the 16-bit wall codec',()=>{
  for(const role of [4,PARTY_ROLE]) assert.deepEqual(rowFor({},0,1,role).uv,[PIN_U,PIN_V,PIN_U,PIN_V]);
  const bytes=litTexture().image.data, {spec}=householdBank();
  for(let run=1;run<=120;run++) for(let i=0;i<4;i++) {
    const b=4*(run*256+252+i), sash=joinery[Math.floor((run-1)/24)].sash;
    assert.deepEqual([...bytes.slice(b,b+4)],[sash>>16,sash>>8&255,sash&255,spec[4*run+i].value]);
    const y=(run*7+i)%256, lv=Math.fround(withRun((y+.5)/256,run,true));
    assert.equal(124-Math.round(lv*65535)%256,run);
    assert.equal(Math.floor(lv*256),y);
    const x=litStart(98452,run,i,run)+i, out=[];
    assert.ok(x<252);
    litTexel(x,y,out);
    assert.deepEqual([...bytes.slice((y*256+x)*4,(y*256+x+1)*4)],out);
  }
  for(const {oak} of joinery) {
    const [u,v,s,t]=houseDoorUV(2.5,3.8,4,2,oak);
    assert.ok(u>0 && s<.125 && v>.875 && t<1 && (v>PIN_V || t<PIN_V));
  }
});

test('Mikulovice keeps the same ordered hit boxes, lit panes and household codes across the street swap',()=>{
  for(const source of pair) {
    const f=structuredClone(source), p=buildingPlan(f,[],[f],217), boxes=shellPieces(p);
    const control=buildingPlan(structuredClone(source),[],[],217);
    delete control.rows.joinery;
    const geometry=pieces=>pieces.map(({x,y,z,hx,hy,hz,yaw,kind,lit})=>[x,y,z,hx,hy,hz,yaw,kind,lit]);
    assert.deepEqual(geometry(boxes),geometry(shellPieces(control)));
    const panes=boxes.filter(b=>b.home);
    assert.ok(panes.length>5 && panes.every(b=>b.home>256 && b.col===p.rows.joinery.sash));
    const tags=new Set(panes.map(b=>b.home-257));
    assert.ok(tags.size>=3);
    f._home=chunkKey(...f.o[0]);
    const city={chunkIndex:new Map([[f._home,{buildings:[f],roads:[]}]])};
    const mat=new MeshLambertMaterial();
    const group=buildBuildingsMesh(city,...f._home.split(',').map(Number),
      {facades:true,_facadeMat:mat,terrain:{ready:()=>true,heightAt:()=>217}});
    const a=group.children.find(m=>m.material===mat).geometry.attributes;
    const packed=packVertices(a), far=new Set();
    let door=false;
    for(let i=0;i<a.position.count;i++) {
      if(Math.abs(a.normal.getY(i))>.01)continue;
      const run=124-Math.round(packed[12*i+9]*65535)%256;
      if(run<=0) {
        if(a.uv.getY(i)>.875 && a.uv.getX(i)<.125 && a.uv.getY(i)!==PIN_V) door=true;
        continue;
      }
      assert.equal(joinery[Math.floor((run-1)/24)],p.rows.joinery);
      for(let j=0;j<4;j++)far.add(householdBank().spec[4*run+j].value);
    }
    assert.ok(door);
    for(const tag of tags) assert.ok(far.has(tag));
    group.traverse(o=>o.geometry?.dispose());
    mat.dispose();
  }
});

test('uphill headroom follows the approach without deleting a lintel or moving the floor',t=>{
  const f={...structuredClone(pair[0]),_ent:{i:6,t:.5,w:2,len:9.108787,x:2237.85,z:4010.5,
    nx:-.043913641,nz:.999035331}};
  const p=buildingPlan(f,[],[],245.756225), e=p.entrance, floor=p.floors[0].y;
  const walk=246.909219;
  frontageAccess(p,{}, {heightAt:()=>p.y0});
  assert.equal(p.entryRise,0);
  const before=shellPieces(p);
  frontageAccess(p,{}, {heightAt:()=>walk});
  assert.ok(p.entryRise>0 && INTERIOR.entryH+p.entryRise+INTERIOR.groundLift<p.sH-INTERIOR.slabT);
  const after=shellPieces(p);
  assert.deepEqual(after.map(b=>b.kind),before.map(b=>b.kind));
  assert.equal(p.floors[0].y,floor);
  p.facades=false;
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  t.after(()=>m.dispose());
  m.addShell();
  m.ensureInterior();
  openFront(m);
  for(let offset=-.75;offset<=.75;offset+=.075) {
    const pos={x:e.x+offset*e.nx,z:e.z+offset*e.nz};
    assert.equal(m.pushOut(pos,WALK.radius,walk+INTERIOR.stepUp-.06,walk+INTERIOR.headroom),false);
  }
});

test('Mikulovice keeps the ends of room partitions and ceilings behind the plaster',t=>{
  // The stair landing can inset a partition in one layout. Exercise both
  // neighbours and require real wall and ceiling contacts across the pair.
  const reached=new Set();
  for (const house of pair) {
    const f=structuredClone(house), p=buildingPlan(f,[],[],217);
    p.facades=false;
    const model=new BuildingModel(new Scene(),f,p,{});
    t.after(()=>model.dispose());
    for (const kind of ['wall','ceil']) assert.ok(model.pieces.some(piece=>piece.kind===kind));
    const {ux,uz,vx,vz,cx,cz,hu,hv}=p.fr;
    for(const piece of model.pieces) {
      if(piece.kind!=='wall' && piece.kind!=='ceil') continue;
      const {x,z,hx,hz,yaw}=piece;
      const along=yaw===p.fr.yaw;
      const u=(x-cx)*ux+(z-cz)*uz, v=(x-cx)*vx+(z-cz)*vz;
      if(Math.abs(u)+(along?hx:hz)>hu-.001 || Math.abs(v)+(along?hz:hx)>hv-.001)
        reached.add(piece.kind);
      model._fill(model,piece,{iS:0});
      const a=model._solid.instanceMatrix.array;
      for (const i of [-.5,.5]) for(const j of [-.5,.5]){
        const dx=a[12]+i*a[0]+j*a[8]-cx, dz=a[14]+i*a[2]+j*a[10]-cz;
        assert.ok(Math.abs(dx*ux+dz*uz)<=hu-.035);
        assert.ok(Math.abs(dx*vx+dz*vz)<=hv-.035);
      }
      assert.deepEqual([piece.x,piece.z,piece.hx,piece.hz],[x,z,hx,hz]);
    }
  }
  assert.deepEqual(reached,new Set(['wall','ceil']));
});

test('repairing each quarter of a domestic pane preserves the blind and its night rank',t=>{
  const f=structuredClone(pair[1]), p=buildingPlan(f,[],[],217);
  p.facades=false;
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true}), damage=new WindowDamage();
  t.after(()=>m.dispose());
  m.addShell();
  const pane=m.pieces.find(b=>b.home>256);
  const id=m._homeAttr.array.indexOf(pane.home), rank=m._lit.getW(id);
  assert.ok(id>=0 && rank<4);
  for(let i=0;i<4;i++) {
    for(let n=0;n<3;n++) damage.hit(m,pane,pane,i);
    assert.equal(pane.openMask,1<<i);
    assert.equal(Math.floor(m._lit.getW(id)/16),1<<i);
    damage.repair(f._id,damage.records.get(f._id).keys().next().value,m);
    assert.equal(m._lit.getW(id),rank);
    assert.equal(m._homeAttr.getX(id),pane.home);
  }
});
