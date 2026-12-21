import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { EPEE_ID, door, world, isEpee } from '../js/epee/site.js';
import { brunch } from '../js/epee/menu.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Object3D } = await import('three');
const { buildingPlan, streetPlan } = await import('../js/interiors.js');
const { BuildingModel } = await import('../js/destructible.js');
const { facadeCells, buildingWallHex } = await import('../js/meshes.js');
const { streamCafe } = await import('../js/epee/index.js');
const { foodPlaceAt } = await import('../js/jobplaces.js');
const { terracesInto } = await import('../js/terraces.js');
const { chunkKey } = await import('../js/geo.js');
globalThis.document ??= { createElement:()=>({getContext:()=>null}) };
const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
const original=tile.buildings.find(isEpee);

function site(t,facades=true) {
  const f={...original,_id:EPEE_ID};
  const street=streetPlan(f,tile.roads,[],220);
  const plan=buildingPlan(f,tile.roads,[],220);
  plan.wallHex=buildingWallHex(f);
  plan.cells=facadeCells(f);
  plan.facades=facades;
  const m=new BuildingModel(new Scene(),f,plan,{}, {shellOnly:true});
  m.addShell();
  m.ensureInterior();
  const sim={world:{walkY:()=>220},models:new Map([[EPEE_ID,m]])};
  streamCafe(sim,world(door,4),.016);
  t.after(()=>{m.epee?.dispose();m.dispose()});
  return {f,street,plan,m,sim,cafe:m.epee,y:plan.floors[0].y};
}

test('the mapped Epeé occupies one frontage and keeps the residential stair and lift',t=>{
  assert.equal(tile.buildings.filter(isEpee).length,1);
  assert.equal(isEpee({...original,n:'Sarrasin'}),false);
  assert.equal(isEpee({...original,o:original.o.map(([x,z])=>[x+20,z])}),false);
  const {f,street,plan,m}=site(t);
  for(const p of [street,plan]){
    assert.equal(p.entrance.i,1);
    assert.ok(Math.abs(p.entrance.x-1250.51429)<.001);
    assert.ok(Math.abs(p.entrance.z+580.55714)<.001);
    assert.equal(p.entrance.w,2);
  }
  assert.equal(plan.sign,null);
  assert.equal(plan.label,'Epeé Café');
  assert.equal(plan.storeys,4);
  assert.ok(plan.lift && plan.floors[0].stair);
  assert.equal(m.pieces.filter(p=>p.epeePane).length,2);
  assert.equal(terracesInto({}, {buildings:[f]},'k',()=>0,null,null,null,()=> 'k'),0);
});

for (const facades of [true,false]) test('single walkable central aisle, barriers and terrace, facades '+facades,t=>{
  const {m,y}=site(t,facades);
  const collides=(x,z)=>m.pushOut(world(x,z),.38,y+.06,y+1.67);
  for(let i=-110;i<=64;i++) assert.equal(collides(door,i/10),false,'aisle at '+i/10);
  for(const [x,z] of [[3,-.25],[9,-.25],[3,-5.27],[9.85,-6.57],[8.52,-3.12],
    [2.55,2.28],[1.01,5.25],[12.24,-1.02],[5.49,-.86],[10,-4.47]])
    assert.ok(collides(x,z),'missing collision at '+x+', '+z);
  assert.equal(m.pushOut(world(2.55,2.28),.38,y+3,y+4.7),false);
});

test('breakfast menu is confined to the two service points on the ground floor',t=>{
  const {f,y}=site(t);
  const city={chunkIndex:new Map([[chunkKey(1250,-582),{buildings:[f]}]])};
  function food(u,v,h=y){
    const {x,z}=world(u,v);
    return foodPlaceAt(city,x,z,7,h)?.menu;
  }
  assert.equal(food(4.4,-3.84),'epee');
  assert.equal(food(9.4,-5.64),'epee');
  for(const [x,z,h] of [[4.4,-3.84,y+3.4],[door,3],[8.52,-2.36],[15,-4],[4,-9]])
    assert.equal(food(x,z,h),undefined);
  assert.equal(brunch[0].name,'Espresso');
  assert.ok(brunch.every(v=>v.price>0 && v.hp>0));
});

test('sitting and rising return the player to the approach point indoors and outdoors',t=>{
  const {cafe,y}=site(t);
  for(const [x,z,h] of [[7.76,-2.37,y],[1.94,3,220]]) {
    let pose=0;
    const pos=world(x,z);
    const p={pos:{...pos},y:h,canReskin:()=>true,heading:1.2,mesh:new Object3D(),
      _sit(k){pose=k},_stand(){pose=0}};
    assert.match(cafe.hint(p),/sednout/);
    assert.equal(cafe.use(p),true);
    for(let i=0;i<32;i++)cafe.pose(.02,p);
    assert.equal(pose,1);
    assert.match(cafe.hint(p),/vstát/);
    assert.equal(cafe.use(p),true);
    for(let i=0;i<30;i++)cafe.pose(.02,p);
    assert.deepEqual(p.pos,pos);
    assert.equal(cafe.seated,false);
    assert.equal(pose,0);
    p.y+=3;
    assert.equal(cafe.use(p),false);
  }
});

test('decor batches are bounded, culled, disposed and recreated exactly once',t=>{
  const {cafe,sim,m}=site(t);
  const near=world(door,2);
  const room=cafe.group.children.find(c=>c.name.includes('sál'));
  let released=0,triangles=0;
  for(const mesh of cafe.group.children) {
    for(const a of Object.values(mesh.geometry.attributes))assert.ok(a.array.every(Number.isFinite));
    triangles+=mesh.geometry.index.count*(mesh.count||1)/3;
    mesh.geometry.addEventListener('dispose',()=>released++);
  }
  const count=cafe.group.children.length;
  assert.ok(triangles<110000 && count<=4);
  streamCafe(sim,world(door,41),.02);
  assert.equal(room.visible,false);
  streamCafe(sim,world(door,89),.02);
  assert.equal(released,count);
  assert.equal(cafe.group.parent,null);
  assert.equal(sim.epee,null);
  streamCafe(sim,near,.02);
  streamCafe(sim,near,.02);
  assert.notEqual(sim.epee,cafe);
  assert.equal(m.group.children.filter(c=>c.name==='Epeé Café').length,1);
  m.damaged=true;
  streamCafe(sim,near,.02);
  assert.equal(m.epee,null);
});

test('returning to Míru in first person keeps reloaded hair out of the café view',async t=>{
  const { hairpiece }=await import('../js/miru-ultra/people/hair.js');
  const head=new Object3D();
  head.layers.set(2);
  const hair=hairpiece(head,'m01');
  t.after(()=>hair.dispose());
  assert.equal(hair.accessory.layers.mask,head.layers.mask);
  head.traverse(o=>o.layers.set(0));
  assert.equal(hair.accessory.layers.mask,1);
});
