import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import { RoomChanges } from '../js/room-changes.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { spawnPose,spawnBlock,spawnKinds,envelope,touches }=await import('../js/spawn-space.js');
const { expired,placeVehicle,tickSolo }=await import('../js/spawn-life.js');
const { makePreview,Placement }=await import('../js/spawn-preview.js');
const { RoomCars }=await import('../js/room-cars.js');
const { BikeRoom }=await import('../js/bikeroom.js');
const { newBikeId }=await import('../js/bike-spawn.js');
const { MX, YZ }=await import('../js/motocross/spec.js');

function street() {
  const cell={}, scene=new T.Scene(), parked=[];
  const world={
    city:{chunkIndex:new Map([['0,0',cell]])}, built:new Map([['0,0',{}]]),
    heightAt:()=>221, supportY:()=>221, surfaceY:()=>({y:221}), terrain:{ready:()=>true}, collide:()=>false
  };
  const vehicles={cars:new Set(),add(kind,x,z,heading,color=123,look=1){
    const c={kind,x,y:221,z,heading,color,look,mesh:new T.Group(),...envelope(kind)};
    scene.add(c.mesh); this.cars.add(c);
    return c;
  },remove(c){scene.remove(c.mesh); this.cars.delete(c);}};
  return {cell,scene,parked,vehicles,world,helis:[],fighters:[],game:{},player:{pos:{x:50,z:60}},
    ghosts:{proxies:()=>[]},traffic:{cars:[]},solo:new Set()};
}
const at=(s,k='octavia',h=0)=>spawnPose(s.world,k,50,50,h);

test('all selectable models fit a clear street and reject unknown ground',()=>{
  const s=street();
  for (const k of spawnKinds) assert.equal(spawnBlock(s,at(s,k)),'',k);
  s.world.built.clear();
  assert.ok(spawnBlock(s,at(s)));
  s.world.built.set('0,0',{});
  s.world.terrain.ready=x=>x<51;
  assert.ok(spawnBlock(s,at(s)));
  s.world.terrain.ready=()=>true;
  s.world.surfaceY=x=>({y:x>51?222:221});
  assert.ok(spawnBlock(s,at(s)));
});

test('walls, fences, low overhangs, tree trunks and a thin runtime obstacle block the entire footprint',()=>{
  const s=street(), p=at(s,'bus',Math.PI/2);
  s.cell.buildings=[{o:[[55.5,49],[60,49],[60,51],[55.5,51]],y:3}];
  assert.ok(spawnBlock(s,p));
  assert.equal(spawnBlock(s,at(s)),'');
  s.cell.buildings=[];
  s.cell.barriers=[{p:[[46,47],[46,53]]}];
  assert.ok(spawnBlock(s,p));
  s.cell.barriers=[];
  s.cell.trees=[[50,50]];
  assert.ok(spawnBlock(s,p));
  s.cell.trees=[];
  const before=structuredClone(p);
  s.world.collide=(q,r)=>{
    if (Math.hypot(q.x-54.98,q.z-51.2)>r) return false;
    q.x+=1;
    return true;
  };
  assert.ok(spawnBlock(s,p));
  assert.deepEqual(p,before);
});

test('opposite corners, other players, a peer car, the rotor and wingtips count',()=>{
  const s=street(), p=at(s,'gripen');
  assert.ok(touches(p,{x:50+p.wid/2+1,z:50,heading:Math.PI/2,len:2,wid:2}));
  assert.ok(!touches(p,{x:50+p.wid/2+1.5,z:50,heading:Math.PI/2,len:2,wid:2}));
  s.ghosts.proxies=()=>[{x:55,z:50,heading:0,len:5,wid:2}];
  assert.ok(spawnBlock(s,p));
  s.ghosts.proxies=()=>[];
  s.helis.push({x:54.6,z:50,heading:0});
  assert.ok(spawnBlock(s,at(s)));
  s.helis=[];
  s.net={remotes:new Map([['peer',{x:50,z:50}]])};
  assert.ok(spawnBlock(s,at(s)));
  s.net=null;
  s.fighters.push({x:55.3,z:50,heading:0});
  assert.ok(spawnBlock(s,at(s)));
});

test('five continuous minutes at 1 km including the boundary, any returning player resets',()=>{
  const s=street(), p=at(s), life={born:0,used:true,away:null};
  const r={state:{x:1050,z:50}}, remotes=new Map([['peer',r]]);
  s.player.pos={x:650,z:850};
  const gone=now=>expired(life,p,s.player,remotes,now);
  assert.equal(gone(0),false);
  assert.equal(gone(299999),false);
  r.state.x=1049.99;
  assert.equal(gone(300000),false);
  r.state.x=1050;
  assert.equal(gone(900000),false);
  assert.equal(gone(1199999),false);
  assert.equal(gone(1200000),true);
});

test('solo cleanup protects a boarding player, remembers first use and leaves permanent cars alone',()=>{
  const s=street(), c=placeVehicle(s,at(s)), fixed=s.vehicles.add('bus',8,8,1);
  const t=c.spawnLife.born;
  s.player.boarding={veh:c};
  tickSolo(s,t+1800000);
  assert.ok(s.vehicles.cars.has(c));
  s.player.boarding=null;
  s.player.inCar=c;
  tickSolo(s,t+1800001);
  s.player.inCar=null;
  tickSolo(s,t+2400000);
  assert.ok(s.vehicles.cars.has(c));
  s.player.pos.x+=2000;
  tickSolo(s,t+2400001);
  tickSolo(s,t+2700001);
  assert.deepEqual([...s.vehicles.cars],[fixed]);
  assert.equal(c.mesh.parent,null);
  assert.equal(s.parked.length,0);
});

test('both aircraft ghosts are translucent, independent of the fleet and release their scene objects',()=>{
  for (const kind of ['heli','gripen']) {
    const s=street(),p=at(s,kind);
    const preview=makePreview(kind);
    s.scene.add(preview.group);
    preview.show(p,true);
    const mesh=preview.group.children.find(c=>c.isMesh);
    assert.ok(mesh.material.transparent && mesh.material.opacity<1);
    const green=mesh.material.color.getHex();
    preview.show(p,false);
    assert.notEqual(mesh.material.color.getHex(),green);
    preview.dispose();
    assert.equal(s.scene.children.length,0);
    const v=placeVehicle(s,p);
    tickSolo(s,v.spawnLife.born+1799999);
    assert.equal(s.scene.children.length,1);
    tickSolo(s,v.spawnLife.born+1800000);
    assert.equal(s.helis.length+s.fighters.length,0);
    assert.equal(s.scene.children.length,0);
  }
});

function client(uid='a',other='b') {
  const s=street(), events=[];
  const remotes=new Map([[other,{x:50,z:60,state:{x:50,z:60}}]]);
  s.net={uid,remotes,net:{sendEvent(ev){events.push(structuredClone({...ev,from:uid}));}}};
  s.changes=new RoomChanges(s.net);
  s.roomCars=new RoomCars(s.changes,s);
  s.events=events;
  return s;
}

test('picker has each requested model once, with real two-wheel previews and hub clearance',()=>{
  assert.deepEqual(spawnKinds.slice(1,5),['golf4','picasso','bike',YZ.key]);
  assert.equal(new Set(spawnKinds).size,spawnKinds.length);
  for (const kind of ['bike',YZ.key]) {
    const s=street(), p=at(s,kind), preview=makePreview(kind);
    preview.show(p,true);
    assert.equal(preview.group.children.filter(o=>o.isMesh).length,kind==='bike'?5:6);
    const size=new T.Box3().setFromObject(preview.group).getSize(new T.Vector3());
    assert.ok(size.x<1.2 && size.y>.7 && size.z<3.1);
    preview.dispose();
    s.world.supportY=(x,z)=>z<50 ? 218 : 221;
    assert.ok(spawnBlock(s,p));
  }
});

test('shared two-wheel spawns validate type, recover on disconnect and retire across peers',()=>{
  for (const [kind,type] of [['bike',0],[YZ.key,MX]]) {
    const a=client(), b=client('b','a');
    const src=new BikeRoom(), dest=new BikeRoom();
    src.share(a.changes);
    dest.share(b.changes);
    const id=newBikeId(kind), born=Date.now()-2000000;
    const v={...at(a,kind),type,paint:YZ.paint,rev:1,id,pitch:0,crank:0,
      spawnLife:{born,used:false,away:null}};
    src.park(v);
    const spawn=a.events.shift(), invalid=structuredClone(spawn);
    invalid.row[4][2]=type===MX?0:MX;
    b.changes.receive(invalid);
    assert.ok(!dest.parked.has(id));
    b.changes.receive(structuredClone(spawn));
    assert.equal(dest.parked.get(id).type,type);
    const r=b.net.remotes.get('a');
    Object.assign(r,{uid:'a',h:0,y:221,state:src.packet({...v,rev:2,roll:0,steer:0,stand:0,cadence:0})});
    dest.sync(b.net.remotes,null,'b');
    assert.equal(dest.taken.get(id),r);
    dest.expireSpawns(b.player,null,born+1800001);
    assert.ok(dest.parked.get(id).spawnLife.used);
    b.net.remotes.clear();
    dest.sync(b.net.remotes,null,'b');
    a.changes.receive(b.events.shift());
    assert.equal(src.parked.get(id).rev,3);
    assert.equal(src.parked.get(id).z,60);
    b.player.pos.x+=1200;
    dest.expireSpawns(b.player,null,born+1800002);
    dest.expireSpawns(b.player,null,born+2100002);
    a.changes.receive(b.events.shift());
    assert.ok(!src.parked.has(id));
    b.changes.receive(spawn);
    assert.ok(!dest.parked.has(id));
  }
});

test('multiplayer ages even streamed-out vehicles, across a rejoin and a drive by another player',()=>{
  const a=client(), b=client('b','a');
  const c=placeVehicle(a,at(a));
  const spawn=a.events.shift();
  // Put the entire exercise in the past so the receiver's date guard is real.
  const born=c.spawnLife.born-=2200000;
  spawn.row[4][8].born=born;
  b.changes.receive(spawn);
  b.roomCars.tick(1,born);
  const remote=b.parked[0];
  assert.equal(remote.spawnLife.born,born);
  b.roomCars.start(remote);
  remote.x=130;
  b.roomCars.park(remote);
  a.changes.receive(b.events.shift());
  a.roomCars.tick(1,born+1000);
  assert.equal(c.x,130);
  assert.equal(c.spawnLife.used,true);
  a.player.pos.x=2100;
  a.roomCars.tick(1,born+1800001);
  assert.equal(a.parked.length,1,'peer alone kept it nearby after 30 minutes');
  a.net.remotes.clear();
  a.roomCars.tick(1,born+1805000);
  const guest=client('c','a');
  guest.player.pos.x=2500;
  guest.net.remotes.get('a').state.x=2100;
  guest.changes.asked='a';
  guest.changes.receive({type:'changes',from:'a',rows:structuredClone([...a.changes.rows.values()])});
  guest.roomCars.tick(1,born+2104999);
  assert.equal(guest.parked.length,0);
  assert.equal(guest.changes.rows.get('park|'+c.cid)[4][8].away,born+1805000);
  guest.roomCars.tick(1,born+2105000);
  const gone=guest.events.shift();
  assert.deepEqual(gone.row[4],[]);
  a.changes.receive(gone);
  a.roomCars.tick(1,born+2105001);
  assert.equal(a.parked.length,0);
  assert.equal(a.vehicles.cars.size,0);
  a.changes.receive(spawn);
  a.player.pos.x=100;
  a.roomCars.tick(1,born+2105002);
  assert.equal(a.parked.length,0,'a stale park cannot recreate the expired car');
});

test('unused shared spawns expire at 30 minutes, or at five with no player close',()=>{
  for (const kind of ['heli','gripen','bus']) for (const far of [false,true]) {
    const a=client(), b=client('b','a');
    const v=placeVehicle(a,at(a,kind));
    b.changes.receive(a.events.shift());
    const t=v.spawnLife.born;
    b.roomCars.tick(1,t);
    assert.equal(b.scene.children.length,1);
    if (far) {
      b.player.pos.x=1050;
      b.net.remotes.clear();
    }
    const limit=far?300000:1800000;
    b.roomCars.tick(1,t+100);
    b.roomCars.tick(1,t+limit+(far?99:-1));
    assert.equal(b.scene.children.length,1);
    b.roomCars.tick(1,t+limit+(far?100:0));
    assert.equal(b.scene.children.length,0);
    assert.equal(b.parked.length+b.fighters.length+b.helis.length,0);
    assert.deepEqual(b.events.at(-1).row[4],[]);
  }
});

test('pending placement rechecks moving traffic and simultaneous peer requests before creating anything',()=>{
  const a=client(), b=client('b','a');
  function start(s) {
    const pl=new Placement({...s,allowed:()=>true});
    pl.view={}; pl.pos=at(s); pl.status=()=>{};
    pl.confirm();
    return pl;
  }
  const pa=start(a), pb=start(b);
  const qa=a.events.shift(), qb=b.events.shift();
  pb.receive(qa); pa.receive(qb);
  pa.receive(b.events.shift()); pb.receive(a.events.shift());
  assert.equal(pa.pending,null);
  assert.equal(pb.pending,null);
  assert.equal(a.parked.length+b.parked.length,0);
  pa.confirm();
  pb.receive(a.events.shift());
  a.vehicles.add('bus',50,50,1);
  pa.receive(b.events.shift());
  assert.equal(a.parked.length,0);
  assert.match(pa.error,/obsazené/);
});

test('boarded aircraft use a stable shared id, release on disconnect and remain after 30 minutes',()=>{
  const a=client(), b=client('b','a');
  const v=placeVehicle(a,at(a,'heli'));
  const t=v.spawnLife.born;
  b.changes.receive(a.events.shift());
  b.roomCars.tick(1,t);
  const packet={k:'heli',cid:v.cid,x:58,y:221,z:57,h:2};
  b.roomCars.drive('a',packet);
  b.roomCars.tick(1,t+50);
  assert.equal(b.helis.length,0);
  b.roomCars.release('a',packet,true);
  b.roomCars.tick(1,t+1800000);
  assert.equal(b.helis.length,1);
  assert.equal(b.helis[0].x,58);
  assert.ok(b.helis[0].spawnLife.used);
});

test('busy streets keep active spawn clocks through ledger turnover and send vehicles first',()=>{
  const s=client();
  s.changes.register('data',()=>true,()=>{});
  s.changes.put('data','first',[1]);
  const v=placeVehicle(s,at(s));
  for (let i=0;i<550;i++) s.changes.put('data',String(i),[i]);
  assert.ok(s.changes.rows.has('park|'+v.cid));
  s.changes.receive({type:'needChanges',from:'b'});
  s.changes.tick();
  assert.equal(s.events.at(-1).rows[0][1],v.cid);
  s.roomCars.tick(1,v.spawnLife.born+1800000);
  assert.equal(s.vehicles.cars.size,0);
  assert.equal(s.changes.rows.size,512);
});
