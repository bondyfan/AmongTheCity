import test from 'node:test';
import { openFront } from './open-front.mjs';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { WALK, INTERIOR } from '../js/config.js';
import { buildingPlan, planToWorld } from '../js/interiors.js';
import { interiorPieces } from '../js/pieces.js';
import { detailRooms } from '../js/room-detail/office.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene }=await import('three');
const { BuildingModel }=await import('../js/destructible.js');
const { InteriorVisit }=await import('../js/interior-visit.js');
const { finishRooms }=await import('../js/residential-detail.js');

const office=(w,d,lv,id=628)=>
  ({_id:id,t:'office',r:'flat',lv,h:lv*3.35,o:[[0,0],[w,0],[w,d],[0,d]]});
// Real Pardubice outlines, including a recess and a narrow core. Fix the
// street choice for an equivalent visit without a live tile streamer.
const sites=[
  {_id:141558644,h:7.4,lv:2,t:'office',r:'hipped',rl:1,edge:1,
    o:[[1336.4,-483.9],[1347.6,-488.6],[1356.3,-467.6],[1342.9,-461.8],[1339.6,-469.2],[1342,-470.3]]},
  {_id:141558189,h:13.6,lv:4,t:'commercial',edge:2,
    o:[[1779.6,-226.1],[1792.5,-227],[1793.9,-208],[1781,-207.1]]},
  {_id:164629198,h:10.5,lv:3,t:'commercial',edge:0,
    o:[[704,287.5],[703.3,276.1],[712.3,275.6],[713,287]]},
  {_id:164629181,h:10.5,t:'commercial',edge:0,
    o:[[183.2,172.6],[184.4,140.9],[196.8,141.3],[195.7,173.1]]},
];
function feature(site) {
  const f=structuredClone(site), i=f.edge;
  if (i===undefined) return f;
  const [x,z]=f.o[i], [a,b]=f.o[(i+1)%f.o.length], len=Math.hypot(a-x,b-z);
  f._ent={i,len,x:(x+a)/2,z:(z+b)/2,nx:(b-z)/len,nz:(x-a)/len,t:.5,w:2};
  return f;
}

function modelFor(t,site) {
  const f=feature(site), p=buildingPlan(f,[],[],220);
  p.facades=false;
  const scene=new Scene(), model=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  model.addShell();
  model.ensureInterior();
  const visit=new InteriorVisit(scene);
  t.after(()=>{visit.dispose();model.dispose()});
  return {p,model,scene,visit};
}

const props=p=>interiorPieces(p).filter(b=>b.office);
const count=(rows,type)=>rows.filter(p=>p.propType===type).length;
const signature=list=>list.map(b=>[b.propType,b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col,b.k,b.office]);

test('the actual office switch replaces the grid with a single programme per floor',()=>{
  const p=buildingPlan(office(30,18,3)), pieces=interiorPieces(p);
  const all=pieces.filter(b=>b.kind==='prop' && b.propType);
  assert.ok(all.length && all.every(b=>b.office && b.weak));
  assert.deepEqual(new Set(all.map(b=>b.office.role)),
    new Set(['office','open','meeting','kitchen','archive','reception','corridor']));
  assert.equal(count(all,'reception'),1);
  assert.ok(all.filter(b=>b.office.role==='reception').every(b=>b.office.fi===0));
  for (const type of ['desk','monitor','chair','table','counter','fridge','shelf','whiteboard','plant'])
    assert.ok(count(all,type),type);
  assert.ok(new Set(all.filter(b=>b.propType==='desk').map(b=>b.yaw)).size>=2);
  assert.deepEqual(signature(all),signature(props(buildingPlan(office(30,18,3)))));
  assert.notDeepEqual(signature(all),signature(props(buildingPlan(office(30,18,3,565)))));
});

test('street entrances, core, holes and doors stay clear across four real rotated plans',t=>{
  for (const site of sites) {
    const {p,model,visit}=modelFor(t,site), e=p.entrance;
    assert.equal(p.use,'office');
    const base=p.floors[0].y;
    visit.visitRooms(model,e,base);
    openFront(model);
    const pieces=model.pieces.filter(b=>b.office);
    assert.ok(pieces.some(b=>!b.office.fi && ['desk','reception'].includes(b.propType)),String(p.id));
    const clear=(q,y)=>!model.pushOut(q,WALK.radius,y+INTERIOR.stepUp,y+INTERIOR.headroom);
    for(let d=-.45;d<=1.24;d+=.08) {
      assert.ok(clear({x:e.x-e.nx*d,z:e.z-e.nz*d},base),p.id+' blocked at '+d);
    }
    for (const b of pieces) {
      const fl=p.floors[b.office.fi];
      const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
      for(const x of [-b.hx,b.hx]) for(const z of [-b.hz,b.hz]) {
        const a=b.x+x*c+z*s, q=b.z-x*s+z*c, dx=a-p.fr.cx,dz=q-p.fr.cz;
        assert.ok(p._foot(a,q,INTERIOR.extT+INTERIOR.linT),p.id+' footprint '+b.propType);
        const u=p.fr.ux*dx+p.fr.uz*dz, v=p.fr.vx*dx+p.fr.vz*dz;
        for (const r of [p.core?.shaft,p.lift?.shaft,...fl.open,fl.entryPath]) if (r)
          assert.ok(u<r.u0 || u>r.u1 || v<r.v0 || v>r.v1,p.id+' reserved '+b.propType);
      }
    }
    let walked=0;
    for(const fl of p.floors) for (const wall of fl.walls) {
      if(wall.kind==='core' || wall.v0!==wall.v1) continue;
      for(const [a,b] of wall.gaps) {
        const w=wall.u1-wall.u0;
        if ((b-a)*w<.96) continue;
        const u=wall.u0+(a+b)*w/2;
        for(let dz=-.61;dz<=.61;dz+=.075) {
          const pos=planToWorld(p.fr,u,wall.v0+dz,{});
          if(!p._foot(pos.x,pos.z,.72)) continue;
          assert.ok(clear(pos,fl.y),p.id+' door '+u+' '+wall.v0+' '+dz);
          walked++;
        }
      }
    }
    assert.ok(walked || p.floors[0].rooms.length===1);
  }
});

test('the Zavadilka reception arrow stays visible beside the folded door leaf',t=>{
  const {p,model}=modelFor(t,{...sites[3],_id:164629180});
  const {items}=finishRooms(model,0,p.entrance),y=p.floors[0].y;
  const leaves=items.filter(b=>b.style==='veneer' && b.hy>.9 && b.hz<.05);
  const sign=items.find(b=>b.style==='enamel' && b.hx>.5 && Math.abs(b.y-y-1.48)<.001);
  assert.ok(leaves.length && sign);
  const s=Math.sin(sign.yaw),c=Math.cos(sign.yaw);
  for (const leaf of leaves) {
    const dx=leaf.x-sign.x,dz=leaf.z-sign.z;
    if (Math.abs(dx*s+dz*c)>.16 || Math.abs(Math.cos(sign.yaw-leaf.yaw))<.99) continue;
    assert.ok(Math.abs(dx*c-dz*s)>leaf.hx+sign.hx+.04);
  }
});

test('metre-sized work groups retain seated clearances and screens above each desk',()=>{
  const shapes=[office(11,7,1),office(19,12,2),office(33,22,4),...sites];
  for (const site of shapes) {
    const p=buildingPlan(feature(site)), pieces=props(p);
    for (const b of pieces.filter(q=>['reception','desk'].includes(q.propType))) {
      const same=pieces.filter(a=>a.office.variant===b.office.variant && a.office.fi===b.office.fi);
      const chair=same.find(a=>a.propType==='chair');
      const gap=Math.hypot(chair.x-b.x,chair.z-b.z)-b.hz-chair.hz;
      assert.ok(gap>.08 && gap<.22);
      assert.ok(same.some(a=>a.propType==='monitor' && a.y-a.hy>b.y+b.hy));
      assert.equal(count(same,'leg'),2);
    }
  }
});

test('near finishes and lamps are stable on re-entry, follow destruction and leave no meshes behind',t=>{
  const {p,visit,scene,model}=modelFor(t,sites[0]);
  const pos=model.pieces.find(b=>b.propType==='desk'), floor=p.floors[0];
  const before=model.group.children.slice(), pieces=model.pieces.slice();
  const inspect=()=>{
    visit.visitRooms(model,pos,floor.y);
    const r=visit.rooms;
    assert.equal(scene.children.filter(o=>o.isLight).length,2);
    assert.ok(visit.lights.some(l=>l.intensity>0));
    for (const k of ['fabric','brushed','veneer','enamel','white','leaf','round','diffuser'])
      assert.ok(r.batch.meshes[k]?.count,k);
    for (const mesh of Object.values(r.batch.meshes)) {
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    }
    const result=finishRooms(model,0,pos);
    for (const a of result.items) assert.ok(a.hx>0 && a.hy>0 && a.hz>0 && a.style);
    for (const lamp of result.lights) {
      assert.ok(p._foot(lamp.x,lamp.z,.5));
      assert.ok(model.pieces.some(b=>b.kind==='floor' &&
        Math.abs(b.bot-lamp.y)<.22 && BuildingModel._over(b,lamp.x,lamp.z)));
    }
    visit.releaseRooms();
    assert.deepEqual(model.group.children,before);
    assert.deepEqual(model.pieces,pieces);
    return result.items.map(b=>[b.x,b.y,b.z,b.style,b.col,b.hx,b.hy,b.hz]);
  };
  assert.deepEqual(inspect(),inspect());
  const monitor=model.pieces.find(b=>b.propType==='monitor' && b.office.fi===0);
  const detail=()=>{
    const args={model,fi:0,focus:monitor,items:[],lights:[],walls:[],style:{office:true}};
    detailRooms(args);
    return args.items;
  };
  const n=detail().length;
  monitor.dead=true;
  assert.ok(detail().length<n);
  model.damaged=true;
  assert.equal(detail().length,0);
});

test('bespoke interiors, shops and office rooms inside other uses retain their own furniture',()=>{
  for (const attrs of [{customFront:true},{epee:true},{arcade:true},{brand:{}},{sign:{}},
    {storeFittings:true},{use:'civic'},{use:'school'}]) {
    const p=buildingPlan(office(19,12,2));
    Object.assign(p,attrs);
    assert.equal(props(p).length,0);
  }
});

test('office residents spawn on clear floor and move between real activities around the furniture',async t=>{
  const {routineStep,clearSpot}=await import('../js/resident-route.js');
  const {residentSpot}=await import('../js/resident-spot.js');
  const {p,model,visit}=modelFor(t,sites[3]);
  const floor=p.floors[0], y=floor.y, people=[];
  let state=5688;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  visit.visitRooms(model,p.entrance,y);
  for (const room of floor.rooms.filter(r=>r.kind==='office')) {
    if (people.length===6) break;
    const pos=residentSpot(model,0,room,random,people);
    if (!pos) continue;
    assert.ok(clearSpot(model,pos.x,pos.z,y,.35));
    people.push({...pos,fi:0,model,y,walkT:0,heading:0,wait:0,speed:1.16,
      mesh:{position:{set(){}},rotation:{}},animate(){},seen:new Set()});
  }
  assert.ok(people.length>=4);
  let walked=0;
  const activities=new Set();
  for(let i=0;i<600;i++) for(const o of people) {
    const {x,z}=o;
    routineStep(o,.08,people,true);
    const step=Math.hypot(x-o.x,z-o.z);
    if (step) {
      assert.ok(step<.1 && clearSpot(model,o.x,o.z,y));
      walked+=step;
    }
    if (o.at?.office) {
      o.seen.add(o.at);
      activities.add(o.activity);
    }
  }
  assert.ok(walked>10);
  assert.ok(people.some(o=>o.seen.size>1));
  assert.ok(activities.has('work') && activities.size>=2,[...activities].join(','));
  console.log({people:people.length,walked:walked.toFixed(2),activities:[...activities]});
});

test('courtyards and reserved lift shafts reject whole work groups even in large rooms',()=>{
  const f=office(34,21,3,118);
  f.i=[[[3,6],[3,12],[11,12],[11,6]]];
  const p=buildingPlan(f), shaft={u0:9,u1:11,v0:-5,v1:-3};
  // Ordinary offices do not normally request a lift. Exercise the same
  // reserved area as a lift-equipped plan without changing its planner.
  p.lift={shaft,doorOnV1:true};
  const pieces=props(p);
  assert.ok(pieces.length>50);
  for(const b of pieces) {
    for(const x of [-b.hx,0,b.hx]) for(const z of [-b.hz,0,b.hz]) {
      const px=b.x+x*Math.cos(b.yaw)+z*Math.sin(b.yaw);
      const pz=b.z-x*Math.sin(b.yaw)+z*Math.cos(b.yaw);
      assert.ok(p._foot(px,pz,.49),b.propType);
      const u=px-p.fr.cx,v=p.fr.cz-pz;
      assert.ok(u<shaft.u0 || u>shaft.u1 || v<shaft.v0 || v>shaft.v1);
    }
  }
});

test('street shells have no office batches, near detail stays on the visited floor',t=>{
  const f=feature(sites[1]),p=buildingPlan(f);
  const scene=new Scene(), model=new BuildingModel(scene,f,p,{}, {shellOnly:true});
  t.after(()=>model.dispose());
  p.facades=false;
  model.addShell();
  assert.ok(!model.interiorBuilt && model.pieces.every(b=>!b.office));
  assert.ok(model.group.children.every(b=>!b.name.startsWith('rooms:')));
  model.ensureInterior();
  const focus=p.entrance,items=[],lights=[];
  const opts={model,fi:1,items,lights,walls:[],style:{office:true}};
  detailRooms({...opts,focus:{x:focus.x+70,z:focus.z+70}});
  assert.equal(items.length,0);
  detailRooms({...opts,focus});
  assert.ok(items.length>50);
  const floor=p.floors[1];
  for(const b of items) {
    assert.ok(b.y-b.hy>=floor.y-.003 && b.y+b.hy<floor.y+p.sH);
    assert.ok([b.x,b.y,b.z,b.hx,b.hy,b.hz,b.yaw,b.col].every(Number.isFinite));
  }
});
