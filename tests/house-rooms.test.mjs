import test from 'node:test';
import { openFront } from './open-front.mjs';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan } from '../js/interiors.js';
import { interiorPieces, interiorPiecesGen } from '../js/pieces.js';
import { INTERIOR, WALK } from '../js/config.js';
import { clearSpot, routineStep } from '../js/resident-route.js';
import { local } from '../js/panel-plan.js';
import { furnishRoom, detailRooms } from '../js/room-detail/house.js';
import { family } from '../js/room-detail/house/family.js';
import { programme } from '../js/room-detail/house/placement.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { BuildingModel }=await import('../js/destructible.js');
const { InteriorVisit }=await import('../js/interior-visit.js');
const { finishRooms }=await import('../js/residential-detail.js');

const street={_id:141558833,t:'house',h:4.3,lv:1,r:'gabled',
  o:[[1283.2,-3684.4],[1285.5,-3675.6],[1275.8,-3673],[1273.4,-3681.8]]};
const corner={_id:141558827,t:'house',h:4.3,lv:1,r:'gabled',
  o:[[1294.5,-3687.4],[1303.3,-3689.8],[1305.7,-3680.9],[1301.7,-3679.9],[1302.9,-3675.1],[1298.1,-3673.9]]};
const box=(id,w,d,lv)=>({_id:id,t:'house',h:lv*3.35,lv,o:[[0,0],[w,0],[w,d],[0,d]]});

function modelAt(t,src,edge=0) {
  const [x,z]=src.o[edge], [a,b]=src.o[(edge+1)%src.o.length], len=Math.hypot(a-x,b-z);
  const e={i:edge,len,x:(x+a)/2,z:(z+b)/2,nx:(b-z)/len,nz:(x-a)/len,t:.5,w:2};
  const f={...src,_ent:e}, p=buildingPlan(f,[],[],226);
  p.facades=false;
  const scene=new Scene(), model=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  model.addShell();
  model.ensureInterior();
  const visit=new InteriorVisit(scene);
  const y=p.floors[0].y;
  const entry=d=>({x:e.x-e.nx*d,z:e.z-e.nz*d});
  visit.visitRooms(model,entry(1),y);
  t.after(()=>{visit.dispose();model.dispose()});
  return {p,model,entry,y,visit,hosts:model.pieces.filter(b=>b.household)};
}

test('the Pardubice bungalow has a usable kitchen, living room, sleeping area, bath and entrance',t=>{
  const {p,model,hosts,visit,y,entry}=modelAt(t,street,3);
  assert.equal(p.use,'house');
  for (const name of ['sofa','bed','counter','fridge','tub','sink','bench'])
    assert.ok(hosts.some(b=>b.propType===name),name);
  assert.ok(model.pieces.every(b=>!b.propType || b.household),'old and new hosts mixed');
  assert.ok(model.pushOut(entry(.13),WALK.radius,y+INTERIOR.stepUp,y+INTERIOR.headroom));
  openFront(model);
  for (let d=-1;d<1.88;d+=.05)
    assert.equal(model.pushOut(entry(d),WALK.radius,y+INTERIOR.stepUp,y+INTERIOR.headroom),false);
  for (const key of ['fabric','veneer','round','brushed','contact','satin','rug'])
    assert.ok(visit.rooms.batch.meshes[key].count>0,key);
  const finish=()=>finishRooms(model,0,entry(1)).items;
  const initial=finish();
  assert.ok(initial.every(b=>b.hx>0 && b.hy>0 && b.hz>0 && Number.isFinite(b.x+b.y+b.z+b.col+b.yaw)));
  visit.releaseRooms();
  assert.equal(model.entryLeaves.length,2);
  visit.visitRooms(model,entry(1),y);
  assert.deepEqual(finish(),initial);
  const counter=hosts.find(b=>b.propType==='counter');
  counter.dead=true;
  assert.ok(finish().length<initial.length-16,'no orphan upper cabinets');
  const items=[];
  detailRooms({model:{...model,damaged:true},fi:0,focus:entry(1),items,style:{house:true}});
  detailRooms({model,fi:0,focus:entry(50),items,style:{house:true}});
  assert.equal(items.length,0);
});

test('hosts fit the actual outline and stay out of openings, cores, lifts and each other',t=>{
  for (const [src,i] of [[corner,0],[street,3],[box(111,12,9,2),0],[box(116,17,16,2),1],
    [box(117,11,9,1),2],[box(119,14,10,3),3]]) {
    const {p,hosts,model}=modelAt(t,src,i);
    assert.ok(hosts.length>4);
    assert.ok(hosts.filter(b=>b.propType==='counter').length<=1,'duplicate kitchen');
    if (p.storeys>1) assert.ok(hosts.some(b=>b.household.fi===1 && b.propType==='bed'));
    for (const [fi,floor] of p.floors.entries()) {
      const blocks=[p.core?.shaft,p.lift?.shaft,floor.entryPath,...floor.open,
        ...programme(p,floor,fi).doors.map(d=>d.clear)].filter(Boolean);
      for (const b of hosts.filter(q=>q.household.fi===fi)) {
        const {u,v}=local(p.fr,b.x,b.z), sideways=Math.abs(Math.sin(b.yaw-p.fr.yaw))>.5;
        const x=sideways ? b.hz : b.hx,z=sideways ? b.hx : b.hz;
        const msg=p.id+' floor '+fi+' '+b.household.variant;
        assert.ok(b.weak && b.kind==='prop',msg);
        for (const a of blocks) assert.ok(u+x<=a.u0 || u-x>=a.u1 || v+z<=a.v0 || v-z>=a.v1,msg);
        blocks.push({u0:u-x,u1:u+x,v0:v-z,v1:v+z});
        for (const side of [-1,1]) for (const end of [-1,1]) {
          const X=b.x+side*b.hx*Math.cos(b.yaw)+end*b.hz*Math.sin(b.yaw);
          const Z=b.z-side*b.hx*Math.sin(b.yaw)+end*b.hz*Math.cos(b.yaw);
          assert.ok(p._foot(X,Z,INTERIOR.extT+INTERIOR.linT),msg);
        }
      }
      const items=finishRooms(model,fi,p.entrance).items;
      assert.ok(items.every(b=>Number.isFinite(b.x+b.y+b.z+b.col) && Math.min(b.hx,b.hy,b.hz)>0));
    }
  }
});

test('a pendant needs a real ceiling and must share the two existing visitor lights',t=>{
  const {model,p,visit,hosts,y}=modelAt(t,box(342,23,19,1));
  const sofa=hosts.find(b=>b.propType==='sofa');
  const focus={x:sofa.x+Math.sin(sofa.yaw)*1.31,z:sofa.z+Math.cos(sofa.yaw)*1.31};
  const {items,lights}=finishRooms(model,0,focus);
  const extra=lights.filter(b=>b.hy===.043);
  assert.ok(extra.length>0);
  assert.equal(new Set(extra.map(b=>b.room)).size,extra.length);
  for (const lens of extra) {
    assert.ok(items.includes(lens));
    assert.ok(p._foot(lens.x,lens.z,.8) && lens.y-lens.hy-y>2.1);
    assert.ok(lights.every(l=>l===lens || Math.hypot(l.x-lens.x,l.z-lens.z)>1.9));
  }
  visit.visitRooms(model,focus,y);
  assert.equal(visit.lights.length,2);
  assert.ok(visit.lights[0].intensity>0);
  for (const lid of model.pieces) if (lid.kind==='ceil') lid.dead=true;
  assert.equal(finishRooms(model,0,focus).lights.length,0);
});

test('clipped sleeping bay in Pardubice has its own supported light',t=>{
  const {p,model,visit,hosts,y}=modelAt(t,corner);
  const bed=hosts.find(b=>b.propType==='bed');
  const {u,v}=local(p.fr,bed.x,bed.z);
  const room=p.floors[0].rooms.find(r=>u>r.u0 && u<r.u1 && v>r.v0 && v<r.v1);
  const foot={x:bed.x+1.52*Math.sin(bed.yaw),z:bed.z+1.52*Math.cos(bed.yaw)};
  visit.visitRooms(model,foot,y);
  assert.ok(visit.lights.some(l=>l.intensity>0 && l.userData.room===room));
});

test('the resident actually walks between activities, staying clear of furniture and partitions',t=>{
  const {model,entry,y}=modelAt(t,street,3);
  const actions=new Set(), visited=new Set();
  const c=model.pieces.find(b=>b.propType==='counter');
  assert.ok(clearSpot(model,c.x+Math.sin(c.yaw)*(c.hz+.57),c.z+Math.cos(c.yaw)*(c.hz+.57),y,.355));
  // Try each starting preference. A single citizen can otherwise repeat
  // a favourite circuit without ever choosing the cooker.
  for (let turn=0;turn<14;turn++) {
    const o={model,...entry(1.39),fi:0,y,wait:0,heading:0,walkT:0,turn,speed:.96,
      mesh:{position:{set(){}},rotation:{}},animate(){}};
    for (let i=0;i<480;i++) {
      routineStep(o,.1,[o],true);
      assert.ok(clearSpot(model,o.x,o.z,o.y,.30));
      if (o.at) { actions.add(o.activity); visited.add(o.at); }
    }
  }
  t.diagnostic([...actions].join(', '));
  assert.ok(visited.size>=4);
  assert.ok(actions.has('cooking') && actions.has('bedding') && actions.has('lounge'));
});

test('resuming a streamed floor after another house produces the same hosts and house-specific colours',()=>{
  const a=buildingPlan({...street},[],[]), b=buildingPlan({...corner},[],[]);
  const gen=interiorPiecesGen(a);
  let step=gen.next();
  for (let i=0;i<8;i++) step=gen.next();
  interiorPieces(b);
  while (!step.done) step=gen.next();
  const props=list=>list.filter(q=>q.household);
  assert.ok(props(step.value).length>4);
  assert.deepEqual(props(step.value),props(interiorPieces(buildingPlan({...street},[],[]))));
  assert.notDeepEqual(family(a),family(b));
  const palettes=new Set();
  for (let i=0;i<30;i++) palettes.add(family(buildingPlan(box(719+i,12,12,1),[],[])).sofa);
  assert.ok(palettes.size>=4);
  for (const change of [{block:{}},{epee:true},{arcade:true},{brand:{}},{sign:{}},{customFront:true},
    {storeFittings:true},{use:'office'},{use:'flats'}]) assert.equal(furnishRoom({plan:{...a,...change},fi:0}),false);
});
