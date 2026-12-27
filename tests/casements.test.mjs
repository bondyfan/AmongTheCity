import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { buildingPlan } from '../js/interiors.js';
import { boxHit, traceModels } from '../js/interior-ray.js';
import { WindowDamage } from '../js/window-damage.js';
import { indoorSound } from '../js/indoor-audio.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { BuildingModel }=await import('../js/destructible.js');
const { Casements }=await import('../js/room-detail/casements.js');
const { windowsFor }=await import('../js/room-detail/window-layout.js');
const { InteriorVisit }=await import('../js/interior-visit.js');

const office={_id:141558644,h:7.4,lv:2,t:'office',r:'hipped',rl:1,
  o:[[1336.4,-483.9],[1347.6,-488.6],[1356.3,-467.6],[1342.9,-461.8],[1339.6,-469.2],[1342,-470.3]]};
const kitchen={_id:141563914,h:4.3,lv:1,t:'house',r:'gabled',
  o:[[912.3,-3912.8],[914.8,-3905.5],[905.2,-3902.1],[900.8,-3914.5],[911.9,-3918.4],[913.7,-3913.3]]};

function make(t,site,fi,reverse=false) {
  const f=structuredClone(site);
  if(reverse) f.o.reverse();
  const i=reverse?f.o.length-3:1;
  const [x,z]=f.o[i], [a,b]=f.o[i+1],len=Math.hypot(a-x,b-z);
  f._ent={i,len,x:(x+a)/2,z:(z+b)/2,nx:(b-z)/len,nz:(x-a)/len,t:.5,w:2};
  const p=buildingPlan(f,[],[],218);
  p.facades=false;
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  const xs=f.o.map(a=>a[0]),zs=f.o.map(a=>a[1]);
  m.bb={minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)};
  m.addShell();
  m.ensureInterior();
  const pos={x:p.fr.cx,z:p.fr.cz},player={pos,y:p.floors[fi].y};
  const ctrl=new Casements(), step=dt=>ctrl.step(dt,m,fi,player);
  const old=Array.from(m._homeAttr.array);
  t.after(()=>{ctrl.clear();m.dispose()});
  step(.016);
  assert.ok(ctrl.list.length);
  return {ctrl,m,player,step,p,old};
}

test('real office bays are dressed once, stay clear of entry and partitions and release cleanly',t=>{
  const {ctrl,m,old,step,p}=make(t,office,1);
  assert.ok(ctrl.list.filter(w=>w.pane.plain).length>=3);
  assert.ok(new Set(ctrl.list.map(w=>w.drop)).size>1);
  const original=ctrl.list.map(w=>[w.key,w.drop]);
  for (const w of ctrl.list) {
    assert.ok(w.pane.bot>p.floors[1].y);
    assert.ok(p._foot(w.x+w.s*.55,w.z+w.c*.55,0));
    assert.ok(w.fixed.every(b=>b.hx>0 && b.hy>0 && b.hz>0 && Number.isFinite(b.x+b.y+b.z+b.yaw)));
    assert.ok(m._homeAttr.getX(w.pane.glassIndex)<-1);
  }
  const paint=ctrl.batch.meshes.paint.instanceMatrix;
  const revision=paint.version;
  step(.1);
  assert.equal(paint.version,revision);
  ctrl.clear();
  assert.deepEqual(Array.from(m._homeAttr.array),old);
  assert.ok(!m.group.children.some(m=>m.name.startsWith('casements:')));
  step(.016);
  assert.deepEqual(ctrl.list.map(w=>[w.key,w.drop]),original);
  const pos={x:p.entrance.x,z:p.entrance.z};
  for(const w of windowsFor(m,0,pos,new Map()))
    assert.ok(Math.hypot(w.x-pos.x,w.z-pos.z)>w.pane.hx+1);
});

for (const reverse of [false,true]) test('kitchen hinge, sight, blind and ray agree for ring winding '+reverse,t=>{
  const {ctrl,player,m,step}=make(t,kitchen,0,reverse);
  const w=ctrl.list.find(q=>q.limit>1);
  assert.ok(w);
  const face={x:w.x+w.s*1.1,z:w.z+w.c*1.1};
  const who={pos:face,y:player.y};
  assert.equal(ctrl.near(who,w.yaw,false)?.w,w);
  assert.equal(ctrl.near(who,w.yaw+Math.PI,false),undefined);
  assert.ok(ctrl.near(who,w.yaw+Math.atan(w.pane.hx*.8/1.1),true)?.cord);
  const d={x:-w.s,y:0,z:-w.c};
  const o={x:face.x+w.c*.24,z:face.z-w.s*.24,y:w.leaf.y};
  const hit=()=>boxHit(w.pane,o,d,2,m);
  const section=hit().section;
  assert.equal(1<<section,w.bit);
  ctrl.use({w},false);
  for(let i=0;i<32;i++) {
    step(.05);
    assert.ok(!w.angle || !w.drop);
  }
  assert.equal(w.angle,w.limit);
  assert.equal(hit(),null);
  const l=w.leaf, normal={x:-Math.sin(l.yaw),y:0,z:-Math.cos(l.yaw)};
  const shot=traceModels([m],{x:l.x-.12*normal.x,y:l.y,z:l.z-.12*normal.z},normal,.2);
  assert.equal(shot?.box,w.pane);
  assert.equal(shot.section,section);
  assert.ok(shot.panePoint);
  ctrl.clear();
  step(.016);
  const restored=ctrl.list.find(q=>q.key===w.key);
  assert.equal(restored.angle,w.limit);
  ctrl.use({w:restored},true);
  for(let i=0;i<32;i++) {
    step(.05);
    assert.ok(!restored.angle || !restored.drop);
  }
  assert.equal(restored.drop,.35);
  assert.equal(hit().section,section);
  for(const expected of [.7,1,0]) {
    ctrl.use({w:restored},true);
    step(1);
    assert.equal(restored.drop,expected);
  }
  const damage=new WindowDamage();
  for(let i=0;i<3;i++) damage.hit(m,w.pane,hit().point,section);
  step(.016);
  assert.equal(hit(),null);
  assert.ok(w.pane.openMask & w.bit);
  m.damaged=true;
  step(.016);
  assert.equal(ctrl.list.length,0);
  assert.ok(!m.openCasements);
});

test('a partition inside the reveal rejects the entire fitting, as does a storefront',t=>{
  const {ctrl,m,player}=make(t,kitchen,0);
  const w=ctrl.list[0], b=w.pane;
  const list=()=>windowsFor(m,0,player.pos,new Map()).some(a=>a.pane===b);
  assert.ok(list());
  m.pieces.push({...b,kind:'wall',x:b.x+w.s*.13,z:b.z+w.c*.13,hx:.07,hz:.05});
  assert.equal(list(),false);
  m.pieces.pop();
  b.plain=true;
  assert.equal(list(),false);
});

test('panel flats receive real windows on the visited floor and release them on exit',t=>{
  const {p,ctrl,m,old}=make(t,{_id:886,t:'panel',lv:6,h:19.1,o:[[0,0],[64,0],[64,12],[0,12]]},1);
  assert.ok(p.block);
  assert.ok(ctrl.list.every(w=>w.pane.leaf==='ext' && w.pane.bot>p.floors[1].y));
  const visit=new InteriorVisit(new Scene());
  visit.casements=ctrl;
  visit.house={m,leave(){}};
  visit.step(.016,{pos:{x:200,z:200},y:0},{modelAt(){},nearestEntrance(){}},0,true);
  assert.equal(ctrl.list.length,0);
  assert.deepEqual(Array.from(m._homeAttr.array),old);
  visit.dispose();
});

test('street sound follows the actual opening and closing motion',t=>{
  const {ctrl,m,step,p,player}=make(t,office,1);
  const w=ctrl.list.find(q=>q.limit>1);
  const world={interiors:{modelAt:()=>m}};
  const listen=y=>indoorSound(world,w.x+w.s,y,w.z+w.c);
  const closed=listen(player.y),below=listen(p.floors[0].y);
  ctrl.use({w},false);
  for(let i=0;i<30;i++) step(.05);
  const open=listen(player.y);
  assert.ok(open.gain>closed.gain && open.hz>closed.hz);
  assert.equal(listen(p.floors[0].y).gain,below.gain);
  ctrl.use({w},false);
  step(1);
  assert.equal(listen(player.y).gain,closed.gain);
});

test('a crack on the fixed office light stays put while a moving crack follows the hinge',t=>{
  const {ctrl,m,step}=make(t,office,1);
  const damage=new WindowDamage();
  const [fixed,moving]=ctrl.list.filter(w=>w.limit>1);
  for (const w of [fixed,moving]) {
    const u=w===fixed?-.26:.26;
    damage.hit(m,w.pane,{x:w.x+w.c*u,y:w.leaf.y,z:w.z-w.s*u});
    ctrl.use({w},false);
  }
  for(let i=0;i<30;i++) step(.05);
  const distance=w=>Math.hypot(w.x-w.pane.cracks.position.x,w.z-w.pane.cracks.position.z);
  assert.equal(distance(fixed),0);
  assert.ok(distance(moving)>.15);
  ctrl.clear();
  assert.ok(distance(moving)<1e-8);
});
