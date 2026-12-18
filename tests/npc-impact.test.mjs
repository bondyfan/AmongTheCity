import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Combat } from '../js/combat.js';
import { trace, shotPath, applySurface } from '../js/foot-trace.js';
import { CopTargets } from '../js/copfists.js';
import { venueActor, actors } from '../js/npc-impact.js';
import { WindowDamage } from '../js/window-damage.js';
import { Fall } from '../js/fall.js';
import { buildingPlan } from '../js/interiors.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, Group, Vector3 }=await import('three');
const { Interiors }=await import('../js/interiorsim.js');
const { BuildingModel }=await import('../js/destructible.js');
const { Carjack }=await import('../js/carjack.js');
const { Pedestrians }=await import('../js/pedestrians.js');
const d={x:0,y:0,z:-1}, player={pos:{x:0,z:0}};
const eye=y=>({x:0,y,z:0});

function body(z,y=0) {
  const mesh=new Group();
  mesh.position.set(0,y,z);
  const c={group:mesh,standPose(){},ragdollPose(){},dispose(){}};
  return {x:0,z,y,hp:100,mesh,cit:c,body:c,dead:false,state:'walk',speed:4,phase:'run',
    free:1,ragdollPose(){},heading:0,hitCd:0,lieY:0};
}

for (const kind of ['street','officer','driver','resident','cashier']) {
  test(kind+': one torso hit, one head hit, no duplicate crime or continued movement',()=>{
    const scene=new Scene(),world={scene,interiors:{occupants:[],_panic(){}}};
    const peds=Object.assign(Object.create(Pedestrians.prototype),{
      peds:[],_spawnBlood(){},panic(){},_gy(){return 0}
    });
    let p=body(-4), source=peds;
    if(kind==='street') peds.peds.push(p);
    if(kind==='resident') { p.model={}; world.interiors.occupants.push(p); }
    if(kind==='cashier') p=venueActor(scene,p.cit,0);
    if(kind==='officer') {
      p.free=false;
      source=new CopTargets({out:[p],stats:{downs:0}});
    }
    if(kind==='driver') { source=new Carjack(); source.out.push(p); }
    const combat=new Combat({peds,targets:[source]});
    const crimes=[];
    combat.onCrime(k=>crimes.push(k));
    const shoot=y=>trace(world,eye(y),d,10,[],combat.targets);
    const chest=shoot(1.17);
    assert.equal(chest.kind,'body');
    combat.bullet(chest,25,player);
    assert.equal(p.hp,75);
    const head=shoot(1.62);
    assert.equal(head.kind,'head');
    assert.equal(combat.bullet(head,25,player),'down');
    assert.equal(p.hp,0);
    assert.notEqual(p.state,'walk');
    assert.equal(shoot(1.62),null);
    combat.bullet(head,25,player);
    assert.equal(crimes.length,2);
    if(kind==='cashier') { p.cit.dispose(); assert.equal(actors(scene).size,0); }
  });
}

function pose(y=0,x=0) {
  const v=(a,b,c=0)=>new Vector3(a+x,b+y,c);
  const p={head:v(0,1.56),neck:v(0,1.46),chest:v(0,1.3),hips:v(0,.88)};
  for(const s of ['L','R']) {
    const k=s==='L'?1:-1;
    Object.assign(p,{['upperLeg'+s]:v(.095*k,.84),['lowerLeg'+s]:v(.108*k,.47,.12*k),
      ['foot'+s]:v(.108*k,.085,.24*k),['upperArm'+s]:v(.19*k,1.38),
      ['lowerArm'+s]:v(.24*k,1.12,-.14*k),['hand'+s]:v(.25*k,.92,-.25*k)});
  }
  return p;
}

test('seated, leaning and upper floor targets use the displayed skeleton behind cover',()=>{
  const front=body(-3,4),rear=body(-6,4),below=body(-2,1);
  front.cit.joints=()=>{
    const j=pose(3.57,.32);
    for(const a of Object.values(j)) a.z-=3;
    return j;
  };
  const w={interiors:{occupants:[rear,below,front]}},src=[{}];
  const o={x:.32,y:5.19,z:0};
  const get=()=>shotPath(w,o,d,o,12,[],src).hit;
  assert.equal(get().object,front);
  assert.equal(get().kind,'head');
  assert.equal(trace(w,eye(5.62),d,12,[],src).object,rear);
  w.interiors.traceImpact=()=>({kind:'door',distance:.6,point:{...o,z:-.6}});
  assert.equal(get().kind,'door');
  assert.equal(front.hp,100);
});

test('same pane in both directions, cracks survive reload, only an open pane passes a shot',()=>{
  const f={_id:81,o:[[0,0],[21,0],[21,19],[0,19]],t:'panel',lv:8,h:25.3};
  const windows=new WindowDamage(),sim=Object.assign(Object.create(Interiors.prototype),{
    windows,models:new Map(),occupants:[]
  });
  const w={interiors:sim};
  function load() {
    const plan=buildingPlan(f,[],[],204);
    plan.cells={atlas:null,pin:[0,0]};
    const m=new BuildingModel(new Scene(),f,plan,{}, {shellOnly:true});
    m.bb={minX:0,maxX:21,minZ:0,maxZ:19};
    m.addShell();
    sim.models.set(81,m);
    windows.restore(m);
    return m;
  }
  let m=load();
  const panes=m.pieces.filter(p=>p.kind==='glass'&&p.y>208&&p.hy>.4);
  const b=panes.find(p=>p.plain===false);
  const x=b.x+.48*b.hx*Math.cos(b.yaw),z=b.z-.48*b.hx*Math.sin(b.yaw);
  const near=()=>sim.brokenWindowNear(x,b.y,z,.15);
  function ray(side,u=.48,y=0) {
    const v={x:Math.sin(b.yaw)*side,y:0,z:Math.cos(b.yaw)*side};
    return trace(w,{x:b.x+u*b.hx*Math.cos(b.yaw)-.42*v.x,
      y:b.y+y*b.hy,z:b.z-u*b.hx*Math.sin(b.yaw)-.42*v.z},v,.84);
  }
  assert.equal(near(),false);
  assert.equal(ray(1).object.box,b);
  assert.equal(applySurface(w,ray(1),'bullet',25).stage,1);
  assert.equal(near(),false);
  assert.equal(ray(1,0).material,'metal');
  const count=b.sections[1].cracks.geometry.attributes.position.count;
  m.dispose(); m=load();
  const rev=ray(-1).object.box;
  assert.ok(rev.sections[1].cracks);
  assert.equal(applySurface(w,ray(-1),'bullet',34).stage,2);
  assert.ok(rev.sections[1].cracks.geometry.attributes.position.count>count);
  assert.equal(near(),false);
  assert.equal(applySurface(w,ray(1),'bullet',25).destroyed,true);
  assert.equal(near(),true);
  assert.equal(ray(-1),null);
  assert.equal(ray(-1,-.48).material,'glass');
  assert.equal(ray(1,.48,.68).material,'glass');
  assert.equal(ray(1,0).material,'metal');
  assert.equal(rev.openMask,2);
  assert.equal(sim.brokenWindowNear(2*b.x-x,b.y,2*b.z-z,.14),false);
  assert.equal(sim.brokenWindowNear(b.x,b.y+3,b.z,.15),false);
  assert.equal(sim.brokenWindowNear(panes[1].x,panes[1].y,panes[1].z,.1),false);
  m.dispose(); m=load();
  assert.equal(near(),true);
  assert.equal(ray(1),null);
  assert.equal(m.pieces.filter(p=>p.openMask).length,1);
  m.dispose();
});

test('fixed steps preserve momentum, hit walls and settle above the floor without drift',()=>{
  function run(vx,wall=false,dt=1/60) {
    const p=pose(221);
    const m={house:{trace(add){
      if(wall) add({kind:'wall',x:1.75,y:222,z:0,hx:.12,hy:1.6,hz:4,yaw:0});
      add({kind:'floor',x:0,y:220.9,z:0,hx:12,hy:.1,hz:6,yaw:0});
      if(wall) add({kind:'stair',x:.95,y:221.09,z:0,hx:.22,hy:.09,hz:2,yaw:0});
    }}};
    const solver=new Fall(p,{vx,vy:1,vz:.3,by:{}},{interiors:{models:new Map([[1,m]])}},221);
    for(let i=0;i<500&&!solver.asleep;i++) {
      solver.step(dt);
      for(const {p,r} of solver.nodes) {
        assert.ok(p.y>=221+r-.002 && p.y<224);
        if(wall) assert.ok(p.x<=1.63-r+.01);
      }
    }
    assert.ok(solver.asleep);
    const before=p.head.clone();
    solver.step(.05);
    assert.deepEqual(p.head,before);
    assert.ok(p.head.y<221.6);
    return p.hips.x;
  }
  assert.ok(run(-9)<run(-3));
  assert.ok(run(10)>run(10,true));
  assert.ok(Math.abs(run(7)-run(7,false,1/30))<.001);
});

test('the skin falls from the current gait or seat, freezes, and can be reused',async()=>{
  const { installDummies }=await import('../js/characters/dummy.js');
  const { makeHuman }=await import('../js/characters/human.js');
  const [man]=installDummies();
  for(const [speed,phase] of [[0,.1],[1.35,.2],[4.5,.4],[4.5,.9]]) {
    const c=makeHuman(man,{}, {near:true,seed:phase});
    c.group.position.set(6,204,-7);
    if(speed) c.walk(1,1,Number(speed>2),speed);
    else c.sitPose(1,0);
    c.pose();
    const before=c.joints();
    const step=c.beginFall({by:'bullet',vx:1.9,vz:.3},null,204,{z:-speed});
    step(0);
    for(const k of ['head','hips','handL','footR']) assert.ok(before[k].distanceTo(c.joints()[k])<.001);
    let stopped=false;
    for(let i=0;i<320&&!stopped;i++) stopped=step(1/60);
    assert.ok(stopped);
    const settled=c.joints();
    assert.ok(settled.head.y>=204.12 && settled.head.y<204.55);
    if(speed>2) assert.ok(settled.hips.z<-8);
    c.pose();
    assert.deepEqual(c.joints().head,settled.head);
    c.releaseFall();
    c.standPose();
    c.pose();
    assert.ok(c.joints().head.y>205.35);
    c.dispose();
  }
});
