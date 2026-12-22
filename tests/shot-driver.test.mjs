import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {Combat} from '../js/combat.js';
import {trace,shotPath,applySurface} from '../js/foot-trace.js';
import {RoomChanges} from '../js/room-changes.js';
import {StreetRoom,readStreet,streetFrame} from '../js/streetroom.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Vector3,Scene,Group}=await import('three');
const {Vehicles,cabinGlass,CAR_KINDS,setCarLod}=await import('../js/vehicles.js');
const {Traffic,pedalTrapped}=await import('../js/traffic.js');
const {Police}=await import('../js/police.js');
const {Carjack}=await import('../js/carjack.js');
const {updateFallenDrivers}=await import('../js/characters/fallen-driver.js');
const {setDriver}=await import('../js/cardoor.js');
const {RoomCars}=await import('../js/room-cars.js');
const {setBaker}=await import('../js/characters/seatrows.js');

function street(){
  const roads=[];
  const grid=Array.from({length:9},(_,i)=>(i-4)*100);
  for (const x of grid) for(const cross of [false,true]) {
    roads.push({t:'primary',d:1,w:9,v:50,p:grid.map(z=>cross?[x,z]:[z,x])});
  }
  const fleet=new Vehicles(new Scene());
  const traffic=new Traffic({roads,signals:[],onTileLoaded(){}},fleet);
  let t=17900000;
  traffic.clock=()=>t;
  function tick(n=1) {
    for(let i=0;i<n;i++) {
      t+=1/30;
      traffic.update(1/30,{x:10,z:10},null);
      fleet.update(1/30);
    }
  }
  tick(20);
  return {fleet,traffic,tick};
}

function aim(car,x,y,side=0) {
  const b=car.mesh.userData.carState.body;
  const from=b.localToWorld(new Vector3(side*6||x,y,side ? x : -8));
  const d=new Vector3(-side,0,side ? 0 : 1).transformDirection(b.matrixWorld);
  return trace({},from,d,20,[car]);
}
function seat(c) {
  const u=cabinGlass(c.kind,c.color);
  return {x:Math.sign(u.W[0])*u.C[0],y:u.C[1],z:u.B[3]};
}
function open(c,at) {
  for (let i=1;i<=3;i++) {
    const h=at();
    assert.equal(h?.part,'glass');
    assert.equal(applySurface({},h,'bullet',34).stage,i);
    assert.ok(!c.driver);
  }
}
function target(t) {
  const c=[...t.cars].find(c=>c.kind==='fabia' && c.speed>4 && !c.ai.ghost);
  assert.ok(c);
  return c;
}

test('the moving hull keeps its cabin, the driver slumps and the car rolls to a stop',()=>{
  const {traffic:t,tick}=street();
  const c=target(t),{x,y}=seat(c);
  const front=()=>aim(c,x,y+.70);
  const pane=c.mesh.userData.carState.body.geometry;
  const start=[c.x,c.z];
  open(c,()=>{tick();return front()});
  assert.ok(Math.hypot(c.x-start[0],c.z-start[1])>.1);
  const st=c.mesh.userData.carState;
  assert.notEqual(st.body.geometry,pane);
  assert.deepEqual(st.body.geometry.index.array,pane.index.array);
  assert.equal(aim(c,-x,y+.70)?.kind,'car');
  assert.equal(aim(c,x,.7)?.material,'metal');
  assert.equal(front().kind,'head');
  assert.equal(c.driver,undefined,'sighting cannot injure a driver');
  const combat=new Combat(), crimes=[];
  combat.onCrime(k=>crimes.push(k));
  const fire=h=>combat.bullet(h,34,{pos:{x:1,z:0}});
  assert.equal(fire(aim(c,x,y+.57)),'body');
  assert.equal(c.driver.hp,66);
  tick();
  assert.ok(c.speed>1 && !c.ai.wreck);
  assert.equal(fire(front()),'down');
  assert.equal(c.driver.hp,0);
  assert.deepEqual(crimes,['postreleni','zabiti']);
  assert.ok(c.ai.wreck && c.ai.ghost);
  assert.equal(st.driver,c.driver);
  assert.equal(st.fallen.dKey,st.born.dKey);
  assert.equal(st.fallen.pose.x,0);
  const camera={position:c.mesh.position};
  updateFallenDrivers(.3,camera);
  assert.ok(st.fallen.pose.x>0 && st.fallen.pose.x<1);
  updateFallenDrivers(.6,camera);
  assert.equal(st.fallen.pose.x,1);
  assert.equal(st.far.material.userData.glassU.uCabD.value.w,3);
  assert.equal(front().kind,'car');
  const p=c.ai, z0=c.z, x0=c.x;
  for(let i=0;i<120;i++) t._drive(p,1/30,t.now());
  assert.ok(Math.hypot(p.sx-x0,p.sz-z0)>.5);
  assert.ok(Math.abs(c.speed)<.1);
  assert.ok(t.cars.has(c));
  t.steal(c);
  assert.ok(!c.ai && !c._driverIn);
  const scene=new Scene();
  const jack=new Carjack({scene,makeBody:()=>assert.fail('never replace the dead driver')});
  jack.seat(c,{});
  jack.throwOut(c,-1,{});
  assert.equal(jack.out.length,0);
  assert.equal(st.fallen.dKey,st.born.dKey);
  const pid=c.driver.pid;
  const sitting=st.fallen.body={group:new Group()};
  const r=jack.removeFallen(c);
  assert.equal(r.pid,pid);
  assert.equal(r.body,sitting);
  assert.equal(r.body.group.parent,scene);
  assert.ok(r.dead && r.hp===0);
  jack.removeFallen(c);
  assert.equal(jack.out.length,1);
  assert.equal(st.driver,null);
  assert.equal(st.fallen,null);
  assert.equal(c.driver,null);
  assert.equal(front().kind,'car');
});

test('the pedal outcome is shared per trip, a fifth of trips, and stops on a real wall',()=>{
  const {traffic:t,fleet}=street();
  const yes=Array.from({length:10000},(_,i)=>pedalTrapped(i,1)).filter(Boolean);
  assert.ok(yes.length>1850 && yes.length<2150);
  const c=fleet.add('octavia',0,0,0,0x444444);
  const p={car:c,ghost:1,gen:1,seed:0};
  c.ai=p;
  while (!pedalTrapped(p.seed,1)) p.seed++;
  t.world={heightAt:()=>0,collide(point,r) {
    if(point.z-r>=-7) return false;
    point.z=-7+r;
    return true;
  }};
  t.vehicles={cars:new Set([c])};
  t.driverHealth(c,0);
  assert.ok(c.driver.gasTime);
  let peak=0, impact=0;
  for(let i=0;i<180;i++) {
    t.rollDriverless(c,1/60);
    peak=Math.max(peak,c.speed);
    if(c.impactV>0) {
      impact=Math.max(impact,c.impactV);
      assert.equal(c.driver.gasTime,0);
    }
  }
  assert.ok(peak>4 && impact>4);
  assert.ok(c.z>-6 && c.z<-3);
  assert.equal(c.speed,0);
  assert.equal(t.driverHealth(c,0),false);
  fleet.remove(c);
});

test('a trapped pedal releases on open road and a restored wreck never accelerates',()=>{
  const {traffic:t,fleet}=street();
  const c=fleet.add('octavia',800,800,0,0x444444);
  let seed=0;
  while (!pedalTrapped(seed,1)) seed++;
  c.ai={car:c,ghost:1,gen:1,seed};
  t.driverHealth(c,0);
  for(let i=0;i<60;i++) t.rollDriverless(c,1/60);
  assert.ok(c.speed>4 && c.driver.gasTime>0);
  for(let i=0;i<61;i++) t.rollDriverless(c,1/60);
  assert.equal(c.driver.gasTime,0);
  const z=c.z;
  for(let i=0;i<240;i++) t.rollDriverless(c,1/60);
  assert.ok(c.z<z);
  assert.equal(c.speed,0);
  const copy=fleet.add('octavia',900,900,0,0x444444);
  copy.ai={car:copy,ghost:1,gen:1,seed};
  t.driverHealth(copy,0,undefined,true);
  t.rollDriverless(copy,1/60);
  assert.equal(copy.driver.gasTime,0);
  assert.equal(copy.speed,0);
  assert.equal(copy.mesh.userData.carState.fallen.pose.x,1);
  fleet.remove(c);
  fleet.remove(copy);
});

test('a shot through the glass of a pursuing patrol ends driving and deployment',()=>{
  const {traffic:t,fleet}=street();
  const police=new Police({traffic:t,vehicles:fleet,wanted:{stars:1}});
  police._recruit(0,0,0);
  police._sync();
  const u=police.units[0],c=u.car;
  assert.equal(c.ai,null);
  assert.equal(c.pursuit,u);
  const {x,y}=seat(c);
  const head=()=>aim(c,x,y+.7);
  open(c,head);
  const combat=new Combat(),crimes=[];
  combat.onCrime(k=>crimes.push(k));
  c.speed=u.speed=12;
  assert.equal(combat.bullet(head(),25,{pos:{x:1,z:0}}),'down');
  assert.ok(u.dead && u.release && !u.sees);
  assert.ok(!police.units.includes(u) && police.cars.includes(c));
  assert.deepEqual(crimes,['zabiti_policisty']);
  const tick=()=>police._drive(u,1/30,80,40,0,0,true,true,police.tier);
  for(let i=0;i<180;i++) tick();
  assert.equal(c.speed,0);
  const stopped=[c.x,c.z,c.y];
  for(let i=0;i<90;i++) {
    police.P.y=stopped[2]+Math.sin(i/90*Math.PI);
    tick();
    assert.equal(c.mesh.position.y,stopped[2]);
  }
  assert.deepEqual([c.x,c.z,c.y],stopped);
  assert.equal(police.officers.count(u),0);
  assert.equal(c.mesh.userData.carState.fallen.dKey,'@police');
  police._drop(u);
  assert.equal(c.pursuit,null);
});

// Broken edges are drawn in the window's own coordinates. They reach
// all four corners, while intact glass has no decal or edge coordinates.
function checkRim(g,pane,sign) {
  const {duv,position}=g.attributes;
  const corners=new Set();
  for(let j=pane.start;j<pane.end;j++) {
    const u=duv.getX(j), v=duv.getY(j);
    if (!sign || (pane.view==='side' && Math.sign(position.getX(j))!==sign)) {
      assert.equal(u,0);
      assert.equal(v,0);
      continue;
    }
    assert.ok(u>=0 && u<=1 && v>=0 && v<=1);
    assert.equal(duv.getZ(j),0);
    if (Number.isInteger(u) && Number.isInteger(v)) corners.add(u+2*v);
  }
  if (sign) assert.equal(corners.size,4);
}

test('both levels of detail keep their own opening and the opposite pane remains solid',()=>{
  const fleet=new Vehicles(new Scene());
  for(const kind of new Set([...CAR_KINDS,'roadster'])) {
    const u=cabinGlass(kind,0);
    if(!u) continue;
    const c=fleet.add(kind,14,7,.6,0x535550);
    c.ai={car:c};
    const {x,y}=seat(c),height=Math.min(y+.70,u.A[3]-.14);
    const front=()=>aim(c,x,height);
    setCarLod(c.mesh,true);
    open(c,front);
    for(const far of [false,true,false]) {
      setCarLod(c.mesh,far);
      const st=c.mesh.userData.carState;
      const g=(far ? st.far : st.body).geometry;
      for(const [i,pane] of g.userData.panes.entries()) {
        checkRim(g,pane,i===0 ? 1 : 0);
        for(let j=pane.start;j<pane.end;j++)
          assert.equal(g.attributes.cpbr.getZ(j)===0,i===0,kind);
      }
      assert.ok(['head','body'].includes(front()?.kind),kind+' far '+far);
      assert.equal(aim(c,-x,height)?.kind,'car');
      assert.equal(aim(c,x,.6)?.kind,'car');
    }
    fleet.remove(c);
  }
});

test('a restored windscreen keeps its broken edges until repair at both detail levels',async()=>{
  const {restoreParts}=await import('../js/shot-car.js');
  const {straighten}=await import('../js/garage.js');
  const fleet=new Vehicles(new Scene());
  const add=()=>fleet.add('octavia',14,7,.6,0x535550);
  const c=add(),peer=add(),healthy=add(),{x,y}=seat(c);
  const front=()=>aim(c,x,y+.7);
  open(c,front);
  restoreParts(peer,{panes:structuredClone(c.panes),damage:c.damage});
  for(const key of ['body','far']) {
    const g=peer.mesh.userData.carState[key].geometry;
    const pane=g.userData.panes[0];
    checkRim(g,pane,1);
    checkRim(healthy.mesh.userData.carState[key].geometry,pane,0);
    // The thin rows at the edge of the roof are closer together. The
    // fracture must keep its size across different mesh resolutions.
    const bottom=g.attributes.position.getZ(pane.start);
    const top=g.attributes.position.getZ(pane.end-pane.stride);
    for(let i=pane.start;i<pane.end;i+=pane.stride) {
      const z=g.attributes.position.getZ(i);
      const expected=(z-bottom)/(top-bottom);
      assert.ok(Math.abs(g.attributes.duv.getY(i)-expected)<.003);
    }
  }
  straighten(peer);
  for(const key of ['body','far']) {
    const g=peer.mesh.userData.carState[key].geometry;
    checkRim(g,g.userData.panes[0],0);
  }
  assert.equal(aim(peer,x,y+.7).part,'glass');
  for(const car of [c,peer,healthy]) fleet.remove(car);
});

test('sight and shoulder share one portrait but the shoulder cannot bypass metal or cover',()=>{
  const {traffic:t}=street();
  const c=target(t),{x,y,z}=seat(c),st=c.mesh.userData.carState;
  const views=[];
  setBaker(()=>true,(row,view,u,v)=>{
    views.push(view);
    if (Math.abs(u-.5)<.10 && v>.45) return v>.67?'head':'body';
  });
  try {
    open(c,()=>aim(c,x,y+.70));
    const at=(a,b,d)=>st.body.localToWorld(new Vector3(a,b,d));
    const eye=at(x,1.56,-6);
    const fire=(goal,shoulder,world={})=>shotPath(world,eye,goal.sub(eye).normalize(),shoulder,30,[c],[]).hit;
    const head=()=>at(x,y+.70,z-.02);
    assert.equal(fire(head(),at(x-1.6,1.4,-5)).kind,'head');
    assert.deepEqual(views,[8,8]);
    assert.equal(fire(head(),at(x,.28,-2.5)).material,'metal');
    assert.equal(fire(head(),eye,{buildingHitAt:(a,b,d)=>Math.hypot(a-eye.x,d-eye.z)>1}).kind,'wall');
    assert.equal(aim(c,x+.2,y+.70).kind,'car');
    assert.equal(c.driver,undefined);
    for(const key of ['owned','story','proxy','rescue']) {
      c[key]=true;
      assert.equal(fire(head(),eye).kind,'car');
      delete c[key];
    }
    c.seats=[{}];
    assert.equal(fire(head(),eye).kind,'car');
    c.seats=[];
    for(const who of [null,{jacket:0x303030}]) {
      setDriver(c,who);
      assert.equal(fire(head(),eye).kind,'car');
    }
    setDriver(c,undefined);
    t.steal(c);
    assert.equal(fire(head(),eye).kind,'car');
  } finally {setBaker(null)}
});

test('a private wounded portrait keeps the stock hit mask and follows the driver into the slump',()=>{
  const {traffic:t}=street();
  const c=target(t),{x,y}=seat(c),st=c.mesh.userData.carState;
  const combat=new Combat();
  setBaker(()=>true,(row,view,u,v)=>v>.67?'head':'body');
  try {
    open(c,()=>aim(c,x,y+.70));
    const body=aim(c,x,y+.55);
    assert.ok(!st.injured);
    assert.equal(combat.bullet(body,25,{pos:c}),'body');
    const f=st.injured;
    assert.equal(st.driver,undefined);
    assert.equal(f.hits.length,1);
    assert.ok(!f.hits[0].head && f.hits[0].view===8 && Math.abs(f.hits[0].u-.5)<.01);
    updateFallenDrivers(1,{position:c.mesh.position});
    assert.equal(f.t,0);
    assert.equal(combat.bullet(aim(c,x,y+.70),25,{pos:c}),'down');
    assert.equal(st.fallen,f);
    assert.equal(st.injured,null);
    assert.deepEqual(f.hits.map(h=>h.head),[false,true]);
    setDriver(c,undefined);
    assert.equal(f.materials.size,0);
    assert.equal(st.fallen,null);
  } finally {setBaker(null)}
});

test('one trip keeps wounds on reattach and the next generation starts healthy',()=>{
  const {traffic:t}=street();
  const c=target(t),p=c.ai,{x,y}=seat(c);
  open(c,()=>aim(c,x,y+.70));
  t.driverHealth(c,66);
  const attach=()=>t._attach(p,t.now(),t._nomPose(p,t.now()),{});
  t._detach(p);
  attach();
  assert.equal(p.car.driver.hp,66);
  assert.equal(aim(p.car,x,y+.70).kind,'head');
  t.driverHealth(p.car,0);
  const key=p.trip.split('#')[0];
  t._detach(p);
  const next={...p,key,ghost:0,wreck:0};
  t._attach(next,t.now(),t._nomPose(next,t.now()),{});
  assert.equal(next.car,null);
  next.gen++;
  t._attach(next,t.now(),t._nomPose(next,t.now()),{});
  assert.ok(next.car && !next.car.driver);
  assert.equal(aim(next.car,x,y+.70).part,'glass');
});

test('driver health follows the shared trip only, with no peer echo or resurrection',()=>{
  const {traffic:t}=street(),c=target(t);
  const events=[];
  const changes=new RoomChanges({uid:'a',net:{sendEvent:e=>events.push(e)}});
  new RoomCars(changes,{traffic:t});
  const id='t:'+c.ai.trip, receive=(n,key,hp)=>changes.accept(['driver',key,n,'b',[hp]]);
  assert.equal(receive(1,'p:1',0),false);
  assert.equal(receive(2,id,-1),false);
  assert.ok(receive(3,id+'1',0));
  assert.equal(c.driver,undefined);
  const {x,y}=seat(c);
  open(c,()=>aim(c,x,y+.70));
  const h=aim(c,x,y+.57);
  h.source.hurt(h.object,{dmg:34});
  assert.deepEqual(events[0].row.slice(0,2),['driver',id]);
  assert.ok(receive(5,id,32));
  assert.equal(c.driver.hp,32);
  assert.ok(receive(6,id,0));
  assert.ok(c.ai.wreck && c.driver.dead);
  receive(7,id,66);
  assert.equal(t.sharedDriverHealth(c.ai.trip),0);
  assert.equal(events.length,1);
});

test('two peers can shoot through the same window and agree on the stopped car',()=>{
  function peer(uid) {
    const {traffic}=street(), events=[];
    const changes=new RoomChanges({uid,net:{sendEvent:e=>events.push(structuredClone({...e,from:uid}))}});
    const room=new RoomCars(changes,{traffic,game:{},parked:[],player:{},ghosts:{proxies:()=>[]}});
    return {traffic,events,changes,room};
  }
  function relay(a,b) {
    for (const e of a.events.splice(0)) b.changes.receive(e);
    b.room.tick(.25);
    assert.equal(b.events.length,0);
  }
  const a=peer('a'),b=peer('b');
  const local=target(a.traffic),remote=b.traffic._liveTrips.get(local.ai.trip).car;
  const {x,y}=seat(local);
  const front=c=>aim(c,x,y+.7);
  for(let i=0;i<3;i++) {
    const h=front(local);
    applySurface({},h,'bullet',34);
    a.room.damage(local,h.pane);
    relay(a,b);
  }
  assert.equal(front(remote).kind,'head');
  const combat=new Combat(),player={pos:{x:1,z:0}};
  assert.equal(combat.bullet(aim(remote,x,y+.57),34,player),'body');
  relay(b,a);
  assert.equal(local.driver.hp,66);
  const streetRoom=new StreetRoom(), now=a.traffic.now();
  const frame=()=>readStreet(streetFrame(local,a.traffic,{peds:[]},null,now),remote,now);
  streetRoom.frame=frame();
  assert.ok(streetRoom.frame.trips.has(local.ai.trip));
  assert.equal(combat.bullet(front(local),34,player),'down');
  relay(a,b);
  streetRoom.reconcile(b.traffic,0,now,remote);
  assert.equal(remote.ai.motion,null,'a delayed driving sample cannot restart the car');
  remote.driver.gasTime=1;
  streetRoom.frame=frame();
  streetRoom.reconcile(b.traffic,0,now,remote);
  assert.equal(remote.ai.motion.impact,-1,'wreck motion continues to be shared');
  assert.equal(remote.driver.gasTime,0,'a motion handover cannot fire the pedal a second time');
  for(const [sys,c] of [[a,local],[b,remote]]) {
    assert.ok(c.ai.wreck && c.driver.dead);
    for(let i=0;i<120;i++) sys.traffic._drive(c.ai,1/30,sys.traffic.now());
    assert.ok(Math.abs(c.speed)<.1);
    assert.equal(front(c).kind,'car');
  }
});

test('the driver is exposed only from the broken side and the intact side still protects them',()=>{
  const {traffic:t}=street();
  const c=target(t),{y,z}=seat(c);
  const side=s=>aim(c,z-.02,y+.68,s);
  setBaker(()=>true,(row,view,u,v)=>Math.abs(u-.5)<.2 && v>.52 ? 'head' : undefined);
  try {
    open(c,()=>side(-1));
    for (const far of [false,true,false]) {
      setCarLod(c.mesh,far);
      const st=c.mesh.userData.carState;
      const g=(far ? st.far : st.body).geometry;
      checkRim(g,g.userData.panes[Object.values(c.panes)[0].i],-1);
      assert.equal(side(-1).kind,'head');
      assert.equal(side(1).part,'glass');
      assert.equal(aim(c,z-.02,y+.23,-1).material,'metal');
    }
    assert.equal(Object.keys(c.panes).length,1);
    setDriver(c,null);
    assert.equal(side(-1).part,'glass');
    assert.equal(side(-1).pane.sign,1);
  } finally {setBaker(null)}
});
