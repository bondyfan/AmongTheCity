import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { STATION, TURN, distance } from '../js/welcome/kuba/route.js';
import { offset, pickup } from '../js/welcome/story/m2/drive/site.js';
import { course } from '../js/welcome/story/m2/drive/road.js';
import { lines } from '../js/welcome/story/m2/lines.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const { Scene, PerspectiveCamera, Vector3 }=await import('three');
const { Vehicles }=await import('../js/vehicles.js');
const { Player }=await import('../js/player.js');
const { installDummies }=await import('../js/characters/dummy.js');
const { mount,start }=await import('../js/welcome/story/m2/drive/index.js');
const { companion }=await import('../js/welcome/story/m2/train/kuba.js');
const { traffic }=await import('../js/welcome/story/m2/drive/traffic.js');
installDummies();

test('the route covers the live CZ station forecourt and drivable roads to the station aisle',()=>{
  const tile=name=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+name+'.atc',import.meta.url))));
  const source=tile('-3_-1');
  const station=source.pois.find(p=>p.t==='station' && p.n==='Přelouč');
  assert.ok(Math.hypot(start.x-station.p[0],start.z-station.p[1])<50);
  const spots=pickup({player:{pos:start},vehicles:{cars:[]}});
  const path=course(spots.kuba);
  assert.ok(path.length>15200 && path.length<15400);
  assert.ok(distance(path.at(path.length-7),STATION)<.1);
  assert.ok(path.project(TURN).away<1);
  const segments=[];
  for (let x=-3;x<=0;x++) for (let z=-1;z<=0;z++) {
    for (const {d,p,w} of tile(x+'_'+z).roads) if (d) {
      for (let i=1;i<p.length;i++) {
        const [u,v]=p[i-1], [a,b]=p[i];
        if (u>600 || u< -13500 || v< -1100 || v>1900) continue;
        const dx=a-u,dz=b-v;
        segments.push({u,v,dx,dz,w,w2:dx*dx+dz*dz});
      }
    }
  }
  function onRoad({x,z}) {
    return segments.some(({u,v,dx,dz,w,w2})=>{
      if (Math.abs(x-u)>Math.abs(dx)+8 || Math.abs(z-v)>Math.abs(dz)+8 || !w2) return false;
      const t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/w2));
      return (x-u-dx*t)**2+(z-v-dz*t)**2<(w*.5+.15)**2;
    });
  }
  for (let s=30;s<path.length;s+=3) {
    const p=path.at(s);
    assert.ok(onRoad(p),'off road at '+s+' m '+JSON.stringify(p));
    assert.ok(p.speed>0 && p.speed<=25);
    assert.ok(Math.abs(path.project(p).s-s)<.01);
  }
});

function setup(t,{hold,own=false,walking=false}={}) {
  const scene=new Scene(), camera=new PerspectiveCamera(65,1.6,.04,900);
  const world={walkY:()=>0, surfaceY:()=>({y:0,road:true}), supportY:()=>0,collide:()=>false,carHulls:()=>[]};
  const vehicles=new Vehicles(scene), game={}, parked=[], calls=[], events=[];
  const player=new Player(scene,start.x,start.z,start.h,'driver-test');
  const input={keys:new Set(),moveX:0,moveZ:0};
  const state={paused:false,stopped:0};
  const storyCars={
    addCar(...args){const c=vehicles.add(...args); parked.push(c); return c;},
    offer(c){if (!parked.includes(c)) parked.push(c);},
    exitCar(){player.setInCar(null);game.car=null;},
    camReset(){state.resets=(state.resets??0)+1;},
    removeCar(c){vehicles.remove(c);if (parked.includes(c)) parked.splice(parked.indexOf(c),1);},
  };
  const personal=own && storyCars.addCar('fabia',STATION.x,STATION.z,-1.55);
  if (personal) personal.owned=true;
  const ctx={game,scene,player,world,vehicles,parked,storyCars,camera,roadLaw:{limit:90},
    traffic:{cars:new Set(),patrols:new Set()},
    get active(){return !state.paused && !player.boarding && !player.exiting;}};
  const mission={
    say(id,done){
      assert.ok(lines[id],id);
      calls.push(id);
      if (id===hold) state.done=done;
      else done();
      return {stop(){state.stopped++;}};
    },
    hint(text){state.hint=text;},target(p){state.target=p;},
    fail(reason){events.push(reason);},complete(...args){assert.deepEqual(args,[]);events.push('ok');},
  };
  const friend=walking ? companion(ctx,{x:start.x-1,z:start.z}) : null;
  const m=mount(ctx,mission,friend);
  const car=[...vehicles.cars].find(c=>c.kind==='rx7');
  const lead=[...vehicles.cars].find(c=>c.kind==='silvia');
  const road=course(lead);
  t.after(()=>{m.dispose();friend?.dispose();player.dispose();});
  function tick(n=1) {
    for (let i=0;i<n;i++) {
      m.update(.05);
      m.afterCamera(.05);
      if (events.length) break;
    }
  }
  function collect() {
    assert.equal(m.use(),true);
    tick(110);
    assert.ok(parked.includes(car));
    assert.equal(car.unlocked,true);
    assert.equal(lead.seats?.[0]?.inCar,lead);
  }
  function drive() {
    collect();
    player.setInCar(car);
    game.car=car;
    parked.splice(parked.indexOf(car),1);
    tick();
  }
  function move(p,speed=0) {
    Object.assign(car,{x:p.x,z:p.z,heading:p.h??-1.55,speed});
    player.update(.05,{world,input,camYaw:0});
  }
  return {ctx,car,lead,player,personal,mission,state,calls,events,m,tick,collect,drive,move,road,friend};
}

test('the walking passenger waits at the Mazda, then boards the Nissan through the driver door',t=>{
  const {m,ctx,tick,player,lead,friend}=setup(t,{walking:true});
  const {body}=friend.passenger;
  assert.equal(ctx.scene.getObjectsByProperty('name','Kuba').length,1);
  tick(180);
  assert.ok(distance(body.pos,player.pos)<2);
  assert.ok(!body.inCar && !body.boarding);
  body.setInCar=assert.fail;
  assert.ok(m.use());
  let boarded=false;
  for (let i=0;i<260 && !body.inCar;i++) {
    const old={...body.pos};
    tick();
    if (body.boarding) boarded=true;
    if (!boarded) assert.ok(distance(old,body.pos)<.3);
  }
  assert.ok(boarded);
  assert.equal(body.inCar,lead);
  assert.equal(lead.seats[0],body);
  assert.equal(ctx.scene.getObjectByName('Kuba'),body.mesh);
  assert.equal(ctx.scene.getObjectsByProperty('name','Kuba').length,1);
});

test('the Fabia parked across the street after a platform reload does not block the merge',()=>{
  const fabia={x:-13008.5854,z:-825.0287,len:4.1,speed:0,mesh:{visible:true}};
  const queue={x:-13012.6751,z:-833.6999,len:4.69,speed:.0042,mesh:{visible:true}};
  const spots=pickup({player:{pos:{x:-13046.25,z:-859.88}},vehicles:{cars:[fabia,queue]},
    traffic:{cars:new Set([queue])}});
  assert.ok(spots);
  assert.ok(course(spots.kuba).project(fabia).away>4);
});

test('a loan Golf at the saved marker stays put and both drivers have an exit',()=>{
  const golf={x:start.x-2.6,z:start.z-1.1,heading:start.h,len:4.2,speed:0,mesh:{visible:true}};
  const spots=pickup({player:{pos:start},vehicles:{cars:[golf]}});
  assert.ok(spots.player.x>golf.x+4);
  const road=course(spots.kuba);
  assert.ok(road.project(golf).away>9);
  assert.equal(golf.x,start.x-2.6);
});

test('E selects keys only at the wheel, then the live close-up shows a real yellow tag',t=>{
  const {ctx,m,tick,state,car,lead,player,calls}=setup(t,{hold:'tag'});
  ctx.camera.near=.5;
  ctx.camera.updateProjectionMatrix();
  player.pos.x+=6;
  assert.equal(m.use(),false);
  Object.assign(player.pos,start);
  state.paused=true;
  assert.equal(m.use(),false);
  state.paused=false;
  assert.ok(m.use());
  assert.ok(!m.use());
  tick(60);
  assert.deepEqual(calls,['keys','tag']);
  const tag=car.mesh.getObjectByName('Klíče 032');
  assert.ok(lead.mesh.getObjectByName('Klíče 033'));
  ctx.camera.updateMatrixWorld();
  const centre=tag.children.at(-1).getWorldPosition(new Vector3()).project(ctx.camera);
  assert.ok(Math.abs(centre.x)<.45 && Math.abs(centre.y)<.45 && Math.abs(centre.z)<1);
  state.paused=true;
  state.done();
  tick(100);
  assert.ok(!car.unlocked && ctx.parked.includes(car));
  state.paused=false;
  tick(45);
  assert.deepEqual(calls,['keys','tag','service']);
  assert.equal(tag.parent,null);
  assert.equal(ctx.camera.near,.5);
  assert.equal(state.resets,1);
  assert.equal(m.use(),false);
});

test('Kuba drives all 15 km, waits for a straggler, offers a pass, parks and introduces the player',t=>{
  const {ctx,m,car,lead,road,state,calls,events,tick,drive,move}=setup(t,{hold:'introduce'});
  drive();
  assert.equal(state.target,TURN);
  tick(460);
  assert.ok(calls.includes('lost'));
  assert.ok(road.project(lead).s<116);
  let blink=false;
  for (let i=0;i<24000 && !events.length && !calls.includes('park');i++) {
    const old={x:lead.x,z:lead.z};
    const s=road.project(lead).s;
    move(road.at(Math.max(0,s-41)),lead.speed);
    tick();
    if (state.hint.includes('levý blinkr') && !blink) {
      blink=m.use();
      assert.ok(blink);
      assert.equal(m.use(),false);
    }
    assert.ok(distance(old,lead)<1.3,'discontinuous motion');
  }
  assert.ok(blink,JSON.stringify({s:road.project(lead),speed:lead.speed,hint:state.hint,calls,events}));
  assert.deepEqual(events,[]);
  assert.ok(!calls.includes('wait'),'no scripted warning at kilometre 2.75');
  assert.ok(calls.includes('park'));
  assert.ok(distance(lead,STATION)<7.2);
  move(STATION);
  tick(30);
  assert.match(state.hint,/Vystup/);
  assert.equal(m.use(),false);
  ctx.storyCars.exitCar();
  tick(140);
  assert.equal(calls.at(-1),'introduce');
  assert.deepEqual(events,[]);
  state.paused=true;
  state.done();
  tick();
  assert.deepEqual(events,[]);
  state.paused=false;
  tick();
  assert.deepEqual(events,['ok']);
  m.dispose();m.dispose();
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(ctx.parked.length,0);
  assert.equal(ctx.scene.getObjectByName('Kuba'),undefined);
  assert.equal(car.seats[0],null);
});

test('skip a blocked convoy, regroup behind the player and leave their own car untouched',t=>{
  const {m,ctx,car,personal,lead,tick,move,calls,drive,events,state,road}=setup(t,{own:true});
  drive();
  const q=road.at(18);
  const block=ctx.vehicles.add('bus',q.x,q.z,q.h);
  tick(260);
  assert.ok(road.project(lead).s<12);
  move(road.at(220),20);
  tick(6);
  assert.ok(road.project(lead).s>105 && road.project(lead).s<160);
  move(road.at(road.length-21));
  tick(1100);
  assert.ok(calls.includes('park'),state.hint+' '+events);
  assert.ok(distance(lead,personal)>5);
  assert.ok(distance(state.target,personal)>5);
  m.dispose();
  assert.equal(ctx.game.car,null);
  assert.equal(ctx.vehicles.cars.has(car),false);
  assert.ok(ctx.vehicles.cars.has(block));
  assert.deepEqual(ctx.parked,[personal]);
  assert.equal(distance(personal,STATION),0);
});

test('a red signal or opposing car suppresses the overtaking invitation',t=>{
  const {ctx,car,lead,road}=setup(t);
  const s=road.straights[0][0]+60;
  const p=road.at(s);
  Object.assign(lead,{x:p.x,z:p.z,heading:p.h});
  const a=road.at(s-30), b=road.at(s+60);
  Object.assign(car,{x:a.x,z:a.z,heading:a.h});
  const edge={pts:[[a.x,a.z],[b.x,b.z]],sig:{},sigStop:50};
  ctx.traffic.edgesNear=(x,z,visit)=>visit(edge);
  ctx.traffic.lightOf=()=>2;
  const flow=traffic(ctx,lead,car,road);
  flow.scan(.1,s);
  assert.ok(flow.red && !flow.open && Math.abs(flow.room-19)<.5);
  ctx.traffic.lightOf=()=>0;
  const oncoming=offset(p,-4.5,230);
  const blocker=ctx.vehicles.add('octavia',oncoming.x,oncoming.z,p.h+Math.PI);
  flow.scan(.1,s);
  assert.ok(!flow.red && !flow.open);
  ctx.vehicles.remove(blocker);
  flow.scan(.1,s);
  assert.ok(flow.open);
});

test('cancellation during boarding releases only the mission seat',t=>{
  const {m,ctx,car,collect,player,tick,events}=setup(t);
  collect();
  assert.ok(player.boardVehicle(car,0));
  assert.equal(m.use(),false);
  tick(4);
  m.dispose();
  assert.equal(player.boarding,null);
  assert.equal(car.seats[0],null);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.deepEqual(events,[]);
});

test('a late callback after cancellation cannot release the key or complete the mission',t=>{
  const {m,ctx,state,events,tick}=setup(t,{hold:'tag'});
  m.use();
  tick();
  m.dispose();
  state.done();
  tick(120);
  assert.equal(state.stopped,1);
  assert.ok(!m.use());
  assert.deepEqual(events,[]);
  assert.equal(ctx.vehicles.cars.size,0);
});

function firstDriver(t,options={}) {
  const run=setup(t,options);
  const {ctx,car,player,drive,move,tick,state,calls,events}=run;
  ctx.input={moveX:0,moveZ:0,keys:new Set()};
  ctx.worldMap={open:false};
  ctx.exitThroughDoor=c=>{
    assert.equal(c,car);
    assert.equal(ctx.game.car,car);
    assert.equal(car.speed,0);
    assert.equal(car._lat,0);
    assert.equal(car.yaw,0);
    assert.equal(car.ignition,'off');
    ctx.game.car=null;
    ctx.parked.push(c);
    assert.ok(player.beginExit({voluntary:true}));
    state.exits=(state.exits??0)+1;
  };
  ctx.speakClip=(path,cues,{done})=>{
    assert.equal(path,'dubina/m4/go');
    assert.deepEqual(cues,[[0,'Ty','Tak tam jdem.']]);
    calls.push('go');
    state.reply=done;
    return {stop(){state.stopped++;}};
  };
  function frames(n) {
    for (let i=0;i<n && !events.length;i++) {
      if (!state.paused) player.update(.05,{input:ctx.input,camYaw:0,world:ctx.world});
      tick();
    }
  }
  drive();
  move({...STATION,h:-1.55});
  function until(check) {
    for (let i=0;i<1200 && !events.length && !check();i++) frames(1);
    assert.ok(check(),state.hint+' '+events);
  }
  return {...run,frames,until,leaning:()=>player._cit.parts.body.position.z>.27};
}

test('first driver steps through the door, rests against the RX-7 and answers Kuba after both park',t=>{
  const {ctx,car,lead,m,player,frames,until,state,events,calls,leaning}=firstDriver(t,{hold:'introduce'});
  frames(10);
  assert.equal(player.inCar,car);
  frames(10);
  assert.equal(player.exiting?.veh,car);
  assert.equal(state.exits,1);
  frames(90);
  assert.equal(ctx.game.car,null);
  assert.equal(player.inCar,null);
  assert.ok(!player.exiting && !player.doorAnim);
  assert.ok(leaning());
  assert.ok(player._cit.parts.kneeL.rotation.x<-.3);
  assert.ok(distance(player.pos,offset(car,-car.wid/2-.42,-1.15))<.04);
  assert.equal(distance(car,STATION),0);
  assert.ok(!calls.includes('park') && !calls.includes('introduce'));
  const p={...player.pos}, last={x:lead.x,z:lead.z};
  ctx.worldMap.open=true;
  frames(45);
  assert.equal(m.use(),false);
  assert.ok(distance(lead,last)>1);
  assert.deepEqual(player.pos,p);
  ctx.worldMap.open=false;
  until(()=>state.done);
  assert.equal(lead.speed,0);
  assert.equal(lead.ignition,'off');
  assert.ok(lead.x<car.x && distance(lead,car)>6);
  assert.ok(!lead.seats[0]);
  assert.ok(!calls.includes('park'));
  assert.equal(calls.at(-1),'introduce',state.hint+' '+events);
  assert.equal(state.target.x,136);
  assert.ok(!leaning());
  const friend=ctx.scene.getObjectByName('Kuba');
  const h=Math.atan2(player.pos.x-friend.position.x,player.pos.z-friend.position.z);
  assert.ok(Math.cos(player.heading-h)>.99 && Math.cos(friend.rotation.y-h)<-.99);
  assert.equal(m.use(),true);
  state.paused=true;
  state.done();
  frames(10);
  assert.equal(calls.at(-1),'introduce');
  state.paused=false;
  frames(1);
  assert.deepEqual(calls.slice(-2),['introduce','go']);
  assert.deepEqual(events,[]);
  state.reply();
  frames(5);
  assert.deepEqual(events,['ok']);
  assert.equal(state.exits,1);
});

test('wrong alignment, skid, spin, flight, held controls, map and blocked driver door never force an exit',t=>{
  const {ctx,car,player,move,frames,state,events}=firstDriver(t);
  move({...STATION,h:0});
  frames(22);
  move({...STATION,h:-1.55});
  for (const [k,v] of Object.entries({speed:1,_lat:.2,yaw:.15,air:.2,airborne:true,_pivot:true,vGround:.1})) {
    car[k]=v;
    frames(19);
    car[k]=0;
    assert.equal(player.inCar,car,k);
  }
  ctx.input.moveZ=1;
  frames(25);
  ctx.input.moveZ=0;
  ctx.worldMap.open=true;
  frames(18);
  ctx.worldMap.open=false;
  ctx.world.collide=()=>true;
  frames(8);
  assert.equal(player.inCar,car);
  assert.equal(state.exits,undefined);
  assert.match(state.hint,/dveří/);
  ctx.world.collide=()=>false;
  frames(3);
  assert.equal(player.exiting?.veh,car);
  assert.deepEqual(events,[]);
});

test('walking away releases the pose and camera, cancellation drops both cars and leaves no callback',t=>{
  const {ctx,player,car,m,frames,state,events,leaning}=firstDriver(t);
  frames(110);
  assert.ok(leaning());
  const resets=state.resets;
  ctx.input.moveZ=-1;
  frames(7);
  assert.ok(!leaning() && state.resets>resets);
  assert.ok(distance(player.pos,car)>2);
  assert.equal(m.use(),false);
  assert.deepEqual(events,[]);
  m.dispose();
  assert.equal(ctx.vehicles.cars.size,0);
  assert.ok(player.grounded && !player.boarding && !player.inCar);
  assert.deepEqual(events,[]);
});

test('the early pair shifts behind an occupied pin and the organizer remains the final destination',t=>{
  const {move,car,personal,lead,frames,until,state,events,leaning,calls}=firstDriver(t,{own:true});
  move({...STATION,x:STATION.x-7,h:-1.55});
  frames(110);
  assert.ok(leaning());
  assert.equal(distance(personal,STATION),0);
  assert.ok(distance(personal,car)>6);
  until(()=>state.reply);
  assert.ok(distance(car,lead)>6 && lead.x<car.x);
  assert.deepEqual(calls.slice(-2),['introduce','go'],state.hint);
  assert.equal(state.target.x,136);
  state.reply();
  frames(3);
  assert.deepEqual(events,[]);
  assert.match(state.hint,/pořadateli/);
});

test('damage during the reply wins over a late audio callback and releases the parked pair',t=>{
  const {m,car,frames,until,state,events,ctx}=firstDriver(t);
  until(()=>state.reply);
  car.damage=1;
  frames(1);
  m.dispose();
  state.reply();
  frames(2);
  assert.deepEqual(events,['Mazda je mimo provoz.']);
  assert.equal(ctx.vehicles.cars.size,0);
  assert.equal(state.stopped,1);
});
