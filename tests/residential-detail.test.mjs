import test from 'node:test';
import { openFront } from './open-front.mjs';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { INTERIOR, WALK } from '../js/config.js';
import { buildingPlan } from '../js/interiors.js';
import { traceModels } from '../js/interior-ray.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { BuildingModel } = await import('../js/destructible.js');
const { InteriorVisit } = await import('../js/interior-visit.js');
const { finishRooms, roomStyle } = await import('../js/residential-detail.js');

// Actual polygons in Czech tiles -20_-2 and 0_-1. Fix the edge the
// street selected so these tests need neither the roads nor a renderer.
const prague = { _id:91229726, t:'residential', h:19.8, lv:6, r:'gabled',
  o:[[-93498.9,-4869.4],[-93515,-4869.3],[-93515.1,-4882.9],[-93500,-4883]] };
const pardubice = { _id:141558833, t:'house', h:4.3, lv:1, r:'gabled',
  o:[[1283.2,-3684.4],[1285.5,-3675.6],[1275.8,-3673],[1273.4,-3681.8]] };

function house(t, source, i) {
  const [x,z]=source.o[i], [a,b]=source.o[(i+1)%source.o.length], len=Math.hypot(a-x,b-z);
  const e={i,len,x:(x+a)/2,z:(z+b)/2,nx:(b-z)/len,nz:(x-a)/len,t:.5,w:2};
  const f={...source,_ent:e}, p=buildingPlan(f,[],[],217);
  p.facades=false;
  const scene=new Scene(), model=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  const xs=f.o.map(q=>q[0]), zs=f.o.map(q=>q[1]);
  model.bb={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  model.addShell();
  model.ensureInterior();
  const visit=new InteriorVisit(scene);
  t.after(()=>{visit.dispose();model.dispose()});
  const at=(u,d)=>({x:e.x+e.nz*u-e.nx*d,z:e.z-e.nx*u-e.nz*d});
  const y=p.floors[0].y;
  const push=pos=>model.pushOut(pos,WALK.radius,y+INTERIOR.stepUp,y+INTERIOR.headroom);
  return {e,f,p,model,scene,visit,at,y,push};
}

test('Prague vestibule keeps a clear walk to the landing, a solid leaf on either side and open air above each stair',t=>{
  const {p,model,visit,e,at,y,push}=house(t,prague,0);
  assert.equal(p.typ,'tenement');
  assert.ok(p.core && p.lift);
  const landing=(e.x-p.fr.cx)*p.fr.vx+(e.z-p.fr.cz)*p.fr.vz-p.floors[0].corridorV;
  visit.visitRooms(model,e,y);
  assert.equal(model.entryLeaves.length,2);
  assert.ok(push(at(0,.13)));
  openFront(model);
  assert.ok(visit.rooms.batch.meshes.aggregate.count>0);
  for (const dir of [-1,1]) {
    const pos=at(.8*dir,.6);
    assert.ok(push(pos));
    assert.ok(model.occupied(at(.895*dir,.6).x,y+1,at(.895*dir,.6).z));
    const ray=traceModels([model],{...at(0,.6),y:y+1},{x:dir*e.nz,y:0,z:-dir*e.nx},1);
    assert.ok(model.entryLeaves.includes(ray?.box));
  }
  for (let d=-1;d<landing;d+=.08) {
    const pos=at(0,d);
    assert.equal(push(pos),false,'blocked at '+d.toFixed(2));
    if (d>=.8) assert.ok(Math.abs(model.supportY(pos.x,pos.z,y+.55)-y)<.005);
  }
  const upper=finishRooms(model,1,e);
  assert.ok(!upper.leaves);
  assert.ok(upper.lights.length>1);
  const run=p.core.run;
  for (const lamp of upper.lights) {
    const dx=lamp.x-p.fr.cx, dz=lamp.z-p.fr.cz;
    const u=dx*p.fr.ux+dz*p.fr.uz, v=dx*p.fr.vx+dz*p.fr.vz;
    assert.ok(u<run.u0 || u>run.u1 || v<run.v0 || v>run.v1);
  }
});

test('Pardubice home uses the existing floor, doors and two lights, and releases every mesh on exit',t=>{
  const {p,model,visit,e,at,y,push,scene}=house(t,pardubice,3);
  assert.equal(p.typ,'house');
  assert.equal(p.lift,null);
  const old=model.group.children.slice(), pieces=model.pieces.slice();
  visit.visitRooms(model,at(0,1.35),y);
  const r=visit.rooms;
  assert.ok(r.style.house);
  assert.equal(scene.children.filter(o=>o.isLight).length,2);
  assert.ok(visit.lights.some(l=>l.intensity>0 && r.lights.some(b=>Math.hypot(l.position.x-b.x,l.position.z-b.z)<.001)));
  assert.ok(r.batch.meshes.parquet.count>0);
  for (const b of Object.values(r.batch.meshes)) assert.ok(b.instanceMatrix.array.every(Number.isFinite));
  assert.ok(push(at(0,.13)));
  openFront(model);
  for (let d=-1;d<=2.1;d+=.08) assert.equal(push(at(0,d)),false);
  const sofa=pieces.find(b=>b.propType==='sofa');
  assert.ok(sofa?.household && push({x:sofa.x,z:sofa.z}));
  visit.visitRooms(model,at(.15,2.2),y);
  assert.equal(visit.rooms,r);
  visit.releaseRooms();
  assert.ok(visit.lights.every(l=>!l.intensity));
  assert.equal(model.entryLeaves.length,2);
  assert.deepEqual(model.group.children,old);
  assert.deepEqual(model.pieces,pieces);
  assert.ok(push(at(.80,.83)));
  // The door stays attached to the shell when the room finishes go away.
  assert.ok(!visit.rooms && !model.house);
});

test('only actual bespoke layouts and shops exclude ordinary room finishes',t=>{
  const {p,f}=house(t,prague,0);
  for (const change of [{block:{}},{epee:true},{arcade:true},{brand:{}},{sign:{}},{use:'shop'},{use:'church'}])
    assert.equal(roomStyle({...p,...change},f),undefined);
  for (const change of [{typ:'panel'},{osmT:'panel'},{rows:{region:'mahe'}},{rows:{region:'be-liege'}}])
    assert.ok(roomStyle({...p,...change},f));
  for (const change of [{_counter:true},{_sf:0},{u:'cafe'},{sealed:true}])
    assert.equal(roomStyle(p,{...f,...change}),undefined);
  assert.ok(roomStyle({...p,use:'office'},f).modern);
});
