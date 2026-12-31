import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {WorldRepairs,UNUSED_MS} from '../js/world-repairs.js';
import {RoomChanges} from '../js/room-changes.js';
import {Room} from '../server-city/room.js';
import {decodeMap} from '../js/mapcodec.js';
import {heightsFromBytes} from '../js/mapgrid.js';
import {Terrain,groundFor} from '../js/terrain.js';
import {HOSPITALS,MISSILE} from '../js/config.js';
import {hospitalReturn} from '../js/hospital-pardubice/exit.js';
import {HOSPITAL_EXIT} from '../js/hospital-pardubice/site.js';
import {point,nx,nz} from '../js/hospital-pardubice/plan.js';
import {worldAt,BASE,C,S} from '../js/palac/plan.js';
import {hasInterior} from '../js/interiors.js';
import {worldXZ,Y,ANGLE} from '../js/brezuvky/site.js';
import {HALL,hallSolid,hallCollide,atDesk} from '../js/anti-strike/hall-site.js';
import {stationId,atFront,front,stationFloor} from '../js/police-station/site.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {CityWorld}=await import('../js/city.js');
const {ModelDamage}=await import('../js/model-damage/world.js');
const {returnBuilding}=await import('../js/model-damage/return-sites.js');
const {pointInPolygon}=await import('../js/geo.js');
const {Interiors}=await import('../js/interiorsim.js');
const {streamPalac}=await import('../js/palac/world.js');
const {Brezuvky}=await import('../js/brezuvky/world.js');
const {buildHall}=await import('../js/anti-strike/hall-mesh.js');
const {trace,applySurface}=await import('../js/foot-trace.js');
const {Weapons}=await import('../js/weapons.js');
const {landmarkOf,LandmarkBatch}=await import('../js/landmarks.js');
const {fitFrame,Frame}=await import('../js/landmarksframe.js');
const {encode,decode}=await import('../js/geomcodec.js');
const {Player}=await import('../js/player.js');
const {approachWall,stationExit}=await import('./station-wall.mjs');
const {packVertices}=await import('../js/webgpu/geometry.js');
await import('./car-canvas.mjs');
globalThis.Path2D??=class {};
const load=path=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+path,import.meta.url)));
const tile=key=>decodeMap(load('tiles/'+key+'.atc'));
const clock=Date.now()-4000;
const close=(a,b,t=.015)=>assert.ok(Math.abs(a-b)<t,a+' != '+b);
const bullet=(w,h)=>applySurface(w,h,'bullet',30);
function client(uid='guest',room){
  const scene=new T.Scene(),city={chunkIndex:new Map(),buildings:[]}, terrain=new Terrain();
  const repairs=new WorldRepairs(()=>clock);
  const world=Object.assign(Object.create(CityWorld.prototype),{
    scene,city,repairs,terrain,built:new Map(),modelDamage:new ModelDamage(repairs),
    heightAt:()=>210,surfaceY:()=>({y:220}),_rebuildBuildings(){},events:[],
  });
  const changes=world.changes=new RoomChanges({uid,remotes:new Map(),net:{sendEvent(e,to){
    world.events.push(structuredClone(e));
    room?.onEvent(uid,e,to);
  }}});
  repairs.connect(changes);
  world._initHits();
  world.interiors=new Interiors(scene,city,world);
  return world;
}
// In-memory free play. Use the actual relay for sender stamping, authority
// snapshots and addressed ledger requests without opening any socket.
function join(room,uid){
  const w=client(uid,room),weapons=w.weapons=new Weapons(w.scene,w);
  weapons.onDetonate(({x,y,z,r,id,born})=>room.onEvent(uid,{type:'boom',
    x:+x.toFixed(1),y:+y.toFixed(1),z:+z.toFixed(1),r,id,born}));
  room.add(uid,{readyState:1,player:{world:'relaxed',nm:uid,ap:'1-m01-m01'},send(raw){
    const {t,ev,snap,role}=JSON.parse(raw);
    if(t==='welcome')w.role=role;
    if(t==='snap')w.applyHits(snap);
    if(t!=='event')return;
    if(ev.type==='boom')
      weapons.detonate(ev.x,ev.y,ev.z,null,{cars:[]},{id:ev.id,born:ev.born,remote:true});
    else w.changes.receive(ev);
  }});
  return w;
}
function mapped(w,key,match){
  const m=tile(key);
  w.terrain.grids.set(key.replace('_',','),heightsFromBytes(load('terrain/'+key+'.atg'),241));
  const b=m.buildings.find(match);
  assert.ok(b);
  b._id=m.buildings.indexOf(b)+1;
  b._home=Math.floor(b.o[0][0]/120)+','+Math.floor(b.o[0][1]/120);
  w.city.buildings.push(b);
  const cell={buildings:[b],roads:[],water:[],green:[],rails:[],barriers:[],junctions:[],trees:[]};
  for(const [x,z] of b.o)w.city.chunkIndex.set(Math.floor(x/120)+','+Math.floor(z/120),cell);
  return b;
}
function mount(w,id,key,packed=true){
  const b=mapped(w,key,f=>landmarkOf(f)?.id===id),base=groundFor(b,w.terrain);
  const batch=new LandmarkBatch();
  batch.add(landmarkOf(b),b,base,w.terrain,[]);
  const mesh=new T.Mesh(batch.geo(),new T.MeshBasicMaterial());
  mesh.userData.modelRanges=batch.ranges;
  const g=new T.Group(),root=new T.Group(),mats={landmark:mesh.material};
  root.name='buildings';g.add(root);root.add(mesh);
  const [x,z]=b.o[0];g.position.set(x,0,z);mesh.geometry.translate(-x,0,-z);
  const group=packed?decode(encode(g,mats),mats):g;
  w.scene.add(group);
  w.modelDamage.bind(group);
  const geo=group.children[0].children[0].geometry;
  const model=w.modelDamage.buildings.get(b._id);
  assert.ok(model);
  return {b,base,geo,model};
}
const expire=w=>w.repairs.tick({x:0,z:0},null,clock+UNUSED_MS+1);
const xyz=([x,z],y)=>({x,y,z});
const fire=(w,o,d,limit=6)=>trace(w,o,d,limit);
function missile(w,o,d,range) {
  return Weapons.prototype._trace.call({world:w},o.x,o.y,o.z,o.x+d.x*range,o.y+d.y*range,o.z+d.z*range,{},null,true);
}

test('Palác, exterior lights, frames and inner glazing have independent collision and repair',t=>{
  const w=client(),sim=w.interiors;
  w.city.buildings.push({n:'Palác Pardubice'});
  w.terrain.ready=()=>true;
  const visit=()=>{do{streamPalac(sim,worldAt(161,20));}while(sim.palac?.todo.size);};
  visit();
  t.after(()=>sim.palac?.dispose());
  const ray=(v,u=173,y=1.6)=>fire(w,{...worldAt(u,v),y:BASE+y},{x:-C,y:0,z:S});
  const h=ray(17.4);
  assert.equal(h.material,'glass');
  const rocket=()=>missile(w,{...worldAt(173,17.4),y:BASE+1.6},{x:-C,y:0,z:S},2.4);
  close(rocket().x,h.point.x);
  const p=h.object.box,wall=ray(18.5);
  assert.notEqual(wall.material,'glass');
  assert.ok(!bullet(w,wall).destroyed);
  assert.equal(w.events.length,0);
  assert.equal(bullet(w,h).stage,3);
  assert.equal(w.events.length,1);
  assert.ok(p.dead);
  assert.ok(!rocket());
  assert.notEqual(ray(17.4)?.object?.box.hitFixture,p.hitFixture);
  assert.equal(ray(15.7).material,'glass');
  const pane=worldAt(171.095,17.4);
  assert.ok(!sim.palac.solid.occupied(pane.x,BASE+1.6,pane.z,0));
  const reverse=fire(w,{...worldAt(170.5,17.4),y:BASE+1.6},{x:C,y:0,z:-S},2);
  assert.ok(!reverse);
  const inner=sim.palac.k.fittings.pieces.get('181.front0');
  const ib=inner.boxes[0],along=ib.w<ib.d;
  const o={...worldAt(ib.u+(along?.18:0),ib.v+(along?0:.18)),y:BASE+(ib.top+ib.y)/2};
  const shop=fire(w,o,along?{x:-C,y:0,z:S}:{x:S,y:0,z:C},.35);
  assert.equal(shop.object.box.hitFixture,inner.hit);
  assert.ok(bullet(w,shop).destroyed);
  assert.ok(inner.hidden);
  const masonry=ray(29,173,7);
  assert.ok(!bullet(w,masonry).destroyed);
  const blast={...masonry.point,r:4,id:'afi-1'};
  const outcome={};
  assert.ok(w.applyHit(blast,false,outcome));
  assert.equal(outcome.damaged,true);
  assert.equal(w.applyHits([blast]),0);
  // The stair truss farther inside the mall is still a valid obstruction.
  const through=()=>assert.ok((ray(29,173,7)?.distance??Infinity)>masonry.distance+.8);
  through();
  assert.ok(ray(59,173,7));
  assert.equal(w.events.length,2);
  streamPalac(sim,worldAt(2400,20));
  visit();
  through();
  assert.ok(!ray(17.4));
  expire(w);
  assert.equal(ray(17.4).material,'glass');
  assert.ok(ray(29,173,7));
  console.log('AFI',w.events.map(e=>e.row[1]),'wall',blast);
});

test('Hotel Březůvky, the pool window and masonry in the same instanced shell',()=>{
  const w=client(),site=new Brezuvky(w.scene,w.terrain,w.modelDamage);
  w.terrain.grids.set('29,20',new Int16Array(241**2).fill(3670));
  const move=x=>site.update(.016,{pos:xyz(worldXZ(x,13),Y),y:Y},.4);
  const q=(x,z=12,y=1.45)=>xyz(worldXZ(x,z),Y+y);
  const d={x:-Math.sin(ANGLE),y:0,z:-Math.cos(ANGLE)};
  move(19);
  const h=fire(w,q(18.3),d,2),b=h.object.box;
  assert.equal(b.paneId,'hotel.pool.0.1.1');
  assert.equal(fire(w,q(17.2),d,2).material,'concrete');
  const contact=()=>site.collide(q(18.3,10.72),.21,{interior:true,yLo:Y+.4,yHi:Y+1.7});
  assert.ok(contact());
  assert.ok(bullet(w,h).destroyed);
  assert.equal(contact(),false);
  assert.equal(b.mesh.instanceMatrix.getX(b.index),0);
  assert.ok(!fire(w,q(18.3),d,2));
  assert.equal(fire(w,q(20.3),d,2).material,'glass');
  move(1800);move(19);
  assert.ok(!fire(w,q(18.3),d,2));
  const wall=fire(w,q(16.7),d,2);
  assert.equal(wall.material,'concrete');
  assert.ok(!bullet(w,wall).destroyed);
  const outcome={};
  w.applyHit({...wall.point,r:3.2},false,outcome);
  assert.equal(outcome.damaged,true);
  assert.ok(!fire(w,q(16.7),d,2));
  expire(w);
  assert.ok(contact());
  assert.equal(fire(w,q(18.3),d,2).material,'glass');
  move(1800);
  assert.equal(w.modelDamage.surfaces.size,0);
});

test('Anti Strike, lobby glazing does not give admission or move the gates',t=>{
  const w=client(),front=buildHall(w.scene,w.modelDamage);
  t.after(()=>front.dispose());
  let open=0;
  w.antiStrike={solid:(x,y,z)=>hallSolid(x,y,z,open,open)&&!front.panes.opening(x,y,z,open)};
  const at=(x,z,y=1.6)=>({x:HALL.x+x,y:HALL.y+y,z:HALL.z+z});
  const d={x:0,y:0,z:-1},q=at(4.58,148);
  w.heightAt=()=>HALL.y;
  const hit=fire(w,q,d);
  assert.ok(bullet(w,hit).destroyed);
  assert.ok(!fire(w,q,d,4));
  assert.equal(fire(w,at(7.18,148),d,4).material,'glass');
  w.applyHit({...q,r:MISSILE.blast});
  w.applyHit({...at(0,130),r:MISSILE.blast});
  w.applyHit({...at(159.7,30),r:MISSILE.blast});
  assert.ok(hallCollide(at(159.7,30),.5,{y:HALL.y+.3}));
  assert.ok(hallCollide(at(159.7,30),.32,{interior:true,yLo:HALL.y+.4}));
  assert.ok(hallCollide(at(0,130),.32,{interior:true}));
  assert.equal(fire(w,at(0,148),d,4).kind,'wall');
  assert.ok(!fire(w,at(7.18,148),d,4));
  assert.ok(hallCollide(at(4.58,146),.35,{interior:true}));
  assert.ok(hallSolid(...[HALL.x,HALL.y+1.5,HALL.z+130]));
  assert.ok(atDesk(at(4,137,.1)));
  open=1;
  front.doors(open,open);
  assert.equal(fire(w,q,d,4).kind,'wall');
  assert.ok(!fire(w,at(0,148),d,4));
  assert.ok(!hallCollide(at(0,146),.35,{interior:true},1,1));
  assert.ok(!hallCollide(at(0,130),.35,{interior:true},1,1));
  expire(w);
  assert.equal(fire(w,q,d).kind,'wall');
  open=0;
  front.doors(open,open);
  assert.equal(fire(w,q,d).material,'glass');
});

test('Only a release footprint is protected, including offices and courtyard voids',()=>{
  const ring=[[-80,-1780],[-60,-1780],[-60,-1760],[-80,-1760]];
  const station={t:'office',o:ring};
  assert.ok(returnBuilding(station));
  assert.ok(!returnBuilding({...station,i:[[[-74,-1777],[-65,-1777],[-65,-1770],[-74,-1770]]]}));
  assert.ok(!returnBuilding({...station,o:ring.map(([x,z])=>[x+20,z])}));
  assert.ok(!returnBuilding({t:'civic',o:[[1080,-643],[1090,-643],[1090,-633],[1080,-633]]}));
});

for(const [name,key,x,z] of [['Pardubice 2','-1_-1',-69.3,-1771.5],['Pardubice 3','0_-1',3719.9,-1350.6],
    ['Nemocnice Na Františku','-20_-2',-95693.3,-6732.8]]){
  test(name+' retains the generated shell and independently repaired glazing',()=>{
    const w=client(),f=mapped(w,key,b=>pointInPolygon(x,z,b.o));
    if(key==='-20_-2')assert.equal(f.n,name);
    assert.ok(returnBuilding(f));
    const m=w.interiors.activate(f,true);
    const fixed=m.pieces.filter(p=>p.kind!=='glass'&&!p.dead);
    const pane=m.pieces.find(p=>p.kind==='glass'&&p.leaf==='ext');
    assert.ok(pane);
    const index=m.pieces.indexOf(pane),at={x:pane.x,y:pane.y,z:pane.z,r:MISSILE.blast};
    assert.deepEqual(w._blastTargets(at.x,at.y,at.z,at.r),[]);
    assert.equal(w.interiors.damage(f,at.x,at.y,at.z,at.r),0);
    const shots=w.interiors.windows;
    for(let i=1;i<=3;i++)assert.equal(shots.hit(m,pane,at,pane.plain?undefined:0).stage,i);
    const first={...at,id:'first'},second={...at,x:at.x+1,id:'second'};
    assert.ok(w.applyHit(first)&&w.applyHit(second));
    assert.equal(w.applyHits([first,second]),0);
    assert.ok(pane.blastOpen);
    assert.ok(fixed.every(p=>!p.dead));
    assert.ok(!m.damaged);
    assert.equal(w.events.length,0);
    w.interiors._drop(f._id);
    assert.equal(w.modelDamage.surfaces.size,0);
    const model=w.interiors.activate(f,true),p=model.pieces[index];
    assert.ok(p.blastOpen&&(p.plain?p.dead:p.openMask===15));
    assert.ok(w.interiors.brokenWindowNear(p.x,p.y,p.z,.25));
    w.modelDamage.blast(first,true);
    assert.ok(p.blastOpen);
    w.modelDamage.blast(second,true);
    assert.ok(!p.blastOpen&&(p.plain?p.dead:p.openMask===1));
    expire(w);
    assert.ok(!p.dead&&!p.openMask);
    assert.ok(!model.damaged);
    console.log(name,f.t,at,'fixed',fixed.length,'plain',p.plain);
  });
}

test('Pardubice 1 protects the wall, roof and release after guest rockets, snapshot and remesh',()=>{
  const room=new Room('relaxed','coop',1),host=join(room,'owner'),w=join(room,'guest');
  const {base,model,b,geo}=mount(w,stationId,'0_0');
  const at=(u,v,h=1.6)=>({...atFront(u,v),y:base+h}),d={x:-front.nx,y:0,z:-front.nz};
  const gun=at(10,5),window=at(9,4,3.1),wall=at(10,-1),roof=at(10,-4);
  const intact=fire(w,gun,d),original=geo.attributes.position;
  assert.equal(intact.material,'concrete');
  const pane=fire(w,window,d);
  assert.equal(pane.material,'glass');
  assert.ok(bullet(w,pane).destroyed);
  assert.equal(fire(w,window,d).material,'concrete');
  const top=w.roofY(roof.x,roof.z,Infinity);
  assert.ok(top>base+16);
  for(const p of [intact.point,at(0,4.4),intact.point,{...roof,y:top}]){
    w.weapons.detonate(p.x,p.y,p.z,null,{cars:[]});
    assert.ok(w.buildingHitAt(wall.x,wall.y,wall.z));
    close(fire(w,gun,d).distance,intact.distance);
    assert.ok(missile(w,gun,d,6));
    assert.equal(w.roofY(roof.x,roof.z,Infinity),top);
    assert.equal(model.holes.length,0);
  }
  assert.ok(model.protected);
  assert.notEqual(geo.attributes.position,original);
  assert.equal(fire(w,at(11,4,3.1),d).material,'concrete');
  assert.equal(fire(w,at(25,4,3.1),d).material,'glass');
  assert.ok(bullet(w,fire(w,at(25,4,3.1),d)).destroyed);
  assert.equal(host.hitLog.length,4);
  assert.equal(host.events.length,0);
  assert.ok(room.onSnap('owner',host.hitLog));
  const peer=join(room,'late');
  assert.equal(peer.hitLog.length,4);
  assert.equal(peer.applyHits(w.hitLog),0);
  assert.equal(peer.events.length,0);
  host.changes.net.remotes.set('late',{uid:'late'});
  peer.changes.net.remotes.set('owner',{uid:'owner',state:{sync:1,joined:1}});
  peer.changes.tick();host.changes.tick();
  assert.equal(peer.modelDamage.shots.size,2);
  assert.deepEqual(peer.events.map(e=>e.type),['needChanges']);
  const first=mount(peer,stationId,'0_0',false);
  assert.ok(first.model.protected&&!first.model.holes.length);
  first.geo.dispose();
  assert.ok(!peer.modelDamage.buildings.has(b._id));
  const reloaded=mount(peer,stationId,'0_0');
  assert.equal(reloaded.model.holes.length,0);
  assert.equal(fire(peer,at(11,4,3.1),d).material,'concrete');
  assert.equal(fire(peer,at(25,4,3.1),d).material,'concrete');
  close(fire(peer,gun,d).distance,intact.distance);
  peer.terrain.ready=()=>true;
  peer.terrain.ensure=()=>{};
  peer.ready=()=>true;
  peer.city.pois=tile('0_0').pois;
  peer.walkY=peer.supportY=(x,z)=>stationFloor(peer.city,peer.terrain,x,z)??peer.terrain.heightAt(x,z);
  peer.surfaceY=(x,z)=>({y:peer.walkY(x,z),road:true});
  for(let i=8;i<=12;i++)for(let j=0;j<=4;j++)peer.built.set(i+','+j,null);
  const attempt=approachWall(peer),exit=stationExit(peer);
  console.log('Pardubice 1',attempt,exit);
  assert.ok(attempt.walker>0&&attempt.walker<.6&&attempt.car>1&&attempt.car<3);
  assert.ok(exit.grounded&&exit.error<.1&&exit.frames>300);
  assert.match(exit.name,/Pardubice 1/);
  expire(w);expire(peer);
  assert.equal(geo.attributes.position,original);
  assert.equal(fire(peer,window,d).material,'glass');
  assert.equal(fire(peer,at(25,4,3.1),d).material,'glass');
});

test('Pardubice hospital, a guest shoots the sidelight, then a late peer returns safely through the blasted entrance',()=>{
  const room=new Room('relaxed','coop',1);
  const host=join(room,'owner'),w=join(room,'guest'),site=mount(w,'pardubice-cup','0_0');
  assert.equal(w.role,'guest');
  assert.equal(host.role,'authority');
  const y=w.terrain.heightAt(...point(0,0))+1.64;
  const d={x:-nx,y:0,z:-nz},o=xyz(point(2.52,2),y);
  const h=fire(w,o,d);
  assert.equal(h.material,'glass');
  const original=site.geo.attributes.position;
  assert.ok(bullet(w,h).destroyed);
  assert.notEqual(site.geo.attributes.position,original);
  assert.equal(fire(w,o,d).material,'metal');
  const doorPoint=xyz(point(0,0),y);
  w.weapons.detonate(doorPoint.x,y,doorPoint.z,null,{cars:[]});
  const [blast]=w.hitLog;
  assert.equal(host.hitLog.length,1);
  assert.equal(host.hitLog[0].id,blast.id);
  assert.equal(host.modelDamage.shots.size,1);
  assert.equal(host.events.length,0);
  assert.equal(w.events.length,1);
  assert.equal(room.onSnap('guest',w.hitLog),false);
  assert.equal(room.onSnap('owner',host.hitLog),true);
  const peer=join(room,'late');
  host.changes.net.remotes.set('late',{uid:'late'});
  peer.changes.net.remotes.set('owner',{uid:'owner',state:{sync:1,joined:1}});
  peer.changes.tick();host.changes.tick();
  assert.equal(peer.modelDamage.shots.size,1);
  assert.equal(peer.hitLog.length,1);
  assert.equal(peer.applyHits(structuredClone(w.hitLog)),0);
  const {geo,model}=mount(peer,'pardubice-cup','0_0',false);
  assert.ok(model.protected);
  assert.equal(model.holes.length,0);
  assert.equal(fire(peer,o,d).material,'metal');
  assert.equal(fire(peer,xyz(point(-2.52,2),y),d).material,'metal');
  const after=geo.attributes.position;
  assert.equal(peer.applyHit(blast),false);
  peer.changes.receive({...w.events[0],from:'guest'});
  assert.equal(geo.attributes.position,after);
  assert.deepEqual(peer.events.map(e=>e.type),['needChanges']);
  const panel=xyz(point(2.52,-.2),y);
  for(const p of [panel,xyz(point(0,4.5),y),panel]) {
    peer.applyHit({...p,r:MISSILE.blast});
    assert.ok(peer.collide({...panel},.5,{y:y-1.3}));
    assert.ok(peer.collide({...panel},.32,{interior:true,yLo:y-1.1,yHi:y+.1,aboveY:y-1.3}));
    assert.equal(model.holes.length,0);
  }
  const {outside,door}=HOSPITAL_EXIT;
  const player=new Player(peer.scene,outside.x,outside.z,0,'patient');
  const input={keys:new Set(),moveX:0,moveZ:0,touch:{}};
  const route=hospitalReturn(HOSPITALS[0],player,input);
  player.heading=route.heading;
  peer.viewChunks=2;
  peer.shellChunks=peer.farChunks=0;
  peer.readyFull=()=>true;
  peer.walkY=peer.supportY=(x,z)=>peer.terrain.heightAt(x,z);
  for(let i=17;i<=21;i++)for(let j=0;j<=4;j++)peer.built.set(i+','+j,null);
  let frames=0,min=Infinity;
  while(route.step(1/60,peer)){
    route.load.present({},false);
    assert.ok(++frames<800);
    min=Math.min(min,Math.hypot(player.pos.x-door.x,player.pos.z-door.z));
    assert.ok(!peer.collide({...player.pos},.33,{interior:true,yLo:y-1.1,yHi:y+.1,aboveY:y-1.3}));
  }
  assert.ok(min<.1);
  close(player.pos.x,outside.x);close(player.pos.z,outside.z);
  assert.ok(player.grounded);
  assert.ok(peer.buildingHitAt(...[point(2.52,-.2)[0],y,point(2.52,-.2)[1]]));
  expire(w);expire(peer);
  assert.equal(site.geo.attributes.position,original);
  assert.equal(fire(peer,o,d).material,'glass');
  console.log('CUP',h.object.box.paneId,frames,player.pos.x,player.pos.z);
});

test('Východočeské divadlo, quantized mesh, real pane grid, retained frame, hole and overlapping repairs',()=>{
  const w=client(),{geo,base,b,model}=mount(w,'divadlo','0_-1');
  const {F}=fitFrame(null,b.o,-.35,-.94);
  const d={x:-F.nx,y:0,z:-F.nz},at=(u,y,v=24)=>xyz(F.xz(u,v),base+y);
  const o=at(.51,8.52),h=fire(w,o,d);
  assert.equal(h.material,'glass');
  const original=geo.attributes.position;
  assert.ok(original.normalized);
  assert.ok(bullet(w,h).destroyed);
  assert.ok(!fire(w,o,d,3.2));
  assert.ok(!missile(w,o,d,3.2));
  assert.equal(fire(w,at(1.54,8.52),d).material,'glass');
  assert.equal(fire(w,at(0,8.52),d).material,'metal');
  const q=at(12.4,2),wall=fire(w,q,d,6);
  assert.equal(wall.material,'concrete');
  assert.ok(!bullet(w,wall).destroyed);
  const before=geo.attributes.position;
  const p={...wall.point,r:4};
  const outcome={};
  assert.ok(w.applyHit(p,false,outcome));
  assert.equal(outcome.damaged,true);
  assert.ok(!fire(w,q,d,6));
  assert.ok(!missile(w,q,d,6));
  assert.equal(model.holes.length,1);
  assert.ok(w.modelDamage.open(b._id,p.x,p.y,p.z,.35,p.y+1));
  assert.notEqual(geo.attributes.position,before);
  assert.ok(packVertices(geo.attributes).every((v,i)=>i%12>=3||Number.isFinite(v)));
  assert.equal(w.applyHit(p),false);
  const second={...p,id:'other'};
  w.applyHit(second,false,outcome);
  assert.equal(outcome.damaged,false,'no new damage in the same opening');
  w.modelDamage.blast(p,true);
  assert.ok(!fire(w,q,d,6));
  expire(w);
  assert.equal(geo.attributes.position,original);
  assert.ok(fire(w,q,d,6));
  assert.equal(fire(w,o,d).material,'glass');
  geo.dispose();
  assert.equal(w.modelDamage.surfaces.size,0);
  console.log('Divadlo',h.object.box.paneId,'wall',p);
});

test('Koupaliště Cihelna uses its mapped shell. Three shots open one light and a blast removes nearby masonry',()=>{
  const w=client(),b=mapped(w,'0_-1',f=>f.n==='Koupaliště Cihelna');
  assert.ok(hasInterior(b));
  const m=w.interiors.activate(b,true);
  const panes=m.pieces.filter(p=>p.kind==='glass');
  let o,d,h;
  for(const p of panes){
    const c=Math.cos(p.yaw),s=Math.sin(p.yaw);
    d={x:-s,y:0,z:-c};
    o={x:p.x+.5*s+.5*c*p.hx,y:p.y,z:p.z+.5*c-.5*s*p.hx};
    h=fire(w,o,d,1);
    if(h?.material==='glass')break;
  }
  assert.equal(h?.material,'glass','glass count '+panes.length);
  for(let stage=1;stage<=3;stage++)assert.equal(bullet(w,fire(w,o,d,1)).stage,stage);
  assert.notEqual(fire(w,o,d,1)?.object?.box,h.object.box);
  const wall=m.pieces.find(p=>p.kind==='ext'&&!p.dead);
  w.applyHit({x:wall.x,y:wall.y,z:wall.z,r:MISSILE.blast});
  assert.ok(wall.dead);
  console.log('Cihelna',panes.length,'glass',h.point,'wall',wall.x,wall.y,wall.z);
});

test('Pardubice hospital gatehouse, glass breaks while the canopy, wall and drive-through survive',()=>{
  const w=client(),{base,model}=mount(w,'pardubice-hospital-gate','0_0');
  assert.ok(model.protected);
  const F=new Frame(null,2414.7,238,.18,.984),d={x:-F.nx,y:0,z:-F.nz};
  const at=(u,v,h=1.65)=>xyz(F.xz(u,v),base+h);
  const o=at(1.23,17),probe=()=>fire(w,o,d,3);
  assert.equal(probe().material,'glass');
  const canopy=at(5,0,5),lane=at(5,0),wall=at(1.23,14.95);
  const occupied=p=>w.buildingHitAt(p.x,p.y,p.z);
  assert.ok(occupied(canopy)&&occupied(wall)&&!occupied(lane));
  w.applyHit({...probe().point,r:MISSILE.blast});
  w.applyHit({...canopy,r:MISSILE.blast});
  assert.equal(probe().material,'concrete');
  assert.ok(occupied(canopy)&&occupied(wall)&&!occupied(lane));
  assert.equal(model.holes.length,0);
  expire(w);
  assert.equal(probe().material,'glass');
});

test('Zelená brána, one pierced stone pier changes player collision without filling the arch or removing the other pier',()=>{
  const w=client(),{base,model,b}=mount(w,'zelena-brana','0_-1');
  const {F,hu,hv}=fitFrame(null,b.o,.907,-.421);
  const at=(u,v)=>xyz(F.xz(u,v),base+1.6),d={x:-F.nx,y:0,z:-F.nz};
  const cast=u=>fire(w,at(u,hv+1.6),d,3);
  const side=(hu+1.9)/2;
  const solid=()=>w.collide(at(side,hv-.25),.32,{interior:true,yLo:base+.4,yHi:base+1.7,aboveY:base+.3});
  assert.equal(cast(side).material,'concrete');
  assert.ok(!cast(0)&&cast(-side)&&solid());
  const h=cast(side);
  assert.ok(!bullet(w,h).destroyed);
  w.applyHit({...h.point,r:2.8});
  assert.equal(model.holes.length,1);
  assert.ok(!cast(side)&&!cast(0)&&cast(-side));
  assert.ok(!solid());
  expire(w);
  assert.ok(cast(side)&&solid());
  console.log('Zelená brána',h.point);
});
