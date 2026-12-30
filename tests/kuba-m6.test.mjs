import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeMap} from '../js/mapcodec.js';
import {HIDEOUT} from '../js/welcome/story/m5/site.js';
import {SERVICE} from '../js/welcome/story/m6/site.js';
import {FOREST,course,offset,outOfSight,distance} from '../js/welcome/story/m6/route.js';
import {dialogue,lines} from '../js/welcome/story/m6/lines.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,PerspectiveCamera,Raycaster,Vector3}=await import('three');
const {Vehicles}=await import('../js/vehicles.js');
const {Traffic}=await import('../js/traffic.js');
const {Player}=await import('../js/player.js');
const {doorOpen}=await import('../js/cardoor.js');
const {doorStep}=await import('../js/carentry.js');
const {searchlights}=await import('../js/police-searchlight.js');
const {AirShadows}=await import('../js/webgpu/air-searchlight.js');
const {devTimeMode,overrideTod,tod}=await import('../js/worldclock.js');
const {mount,start}=await import('../js/welcome/story/m6/index.js');
const {installDummies}=await import('../js/characters/dummy.js');
installDummies();

test('M6 connects the actual Hůrka bay, obscured fork and car workshop in CZ tile 0_-1',()=>{
  const map=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/0_-1.atc',import.meta.url))));
  const road=course();
  assert.equal(start,HIDEOUT);
  const bay=map.paved.find(b=>b.o.some(([x,z])=>x===3987 && z===-2008.7));
  assert.equal(bay.t,'parking');
  assert.ok(distance(start,{x:bay.o.reduce((a,p)=>a+p[0],0)/4,z:bay.o.reduce((a,p)=>a+p[1],0)/4})<1);
  assert.ok(map.buildings.some(b=>b.u==='car_repair' && b.o.some(([x,z])=>distance(SERVICE,{x,z})<14)));
  function onRoad({x,z},roads) {
    return roads.some(r=>r.p.some(([u,v],i)=>{
      if (!i) return false;
      const [a,b]=r.p[i-1], dx=u-a, dz=v-b;
      const t=Math.max(0,Math.min(1,((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-a-dx*t,z-b-dz*t)<=r.w/2;
    }));
  }
  assert.ok(onRoad(SERVICE,map.roads.filter(r=>r.d && r.t==='service')));
  const streets=map.roads.filter(r=>r.p.some(([x,z])=>x>3600 && x<4300 && z<-2000 && z>-2700));
  for (let s=0;s<road.forest;s+=2) assert.ok(onRoad(road.at(s),streets),'path '+s);
  assert.ok(onRoad(FOREST,streets));
  assert.ok(outOfSight(road.at(road.forest-180),FOREST));
  assert.ok(!outOfSight(road.at(road.forest-15),FOREST));
});

test('each spoken line has an MP3',()=>{
  for (const id of Object.keys(lines)) {
    const bytes=readFileSync(new URL('../public/assets/sounds/dubina/m6/'+id+'.mp3',import.meta.url));
    assert.ok(bytes.length>10000,id);
    assert.ok(bytes.toString('ascii',0,3)==='ID3' || bytes[0]===255,id);
  }
});

test('a fast approach brings forward the turn cue without dropping the patrol announcement',()=>{
  const heard=[];
  let end;
  const radio=dialogue({say(id,who,words,done){heard.push(id);end=done;}});
  radio.play('stolen','tail','stop');
  const delayed=end;
  end();radio.update();
  radio.next('garages');
  delayed();radio.update();
  assert.deepEqual(heard,['stolen','tail']);
  end();radio.update();
  end();radio.update();
  assert.deepEqual(heard,['stolen','tail','garages','stop']);
});

function setup(t,own=false) {
  const scene=new Scene(),fleet=new Vehicles(scene),camera=new PerspectiveCamera(65,1.6,.04,900);
  const player=new Player(scene,start.x-3,start.z,0,'test:6');
  const traffic=Object.assign(Object.create(Traffic.prototype),{
    vehicles:fleet,cars:new Set(),patrols:new Set(),_sirens:new Set(),now:()=>1.25,
  });
  const world={walkY:()=>0,surfaceY:()=>({y:0,road:true}),supportY:()=>0,collide:()=>false,carHulls:()=>[]};
  const game={},parked=[],calls=[],events=[],road=course();
  const input={keys:new Set(),moveX:0,moveZ:0};
  const state={hint:'',target:null,paused:false};
  const storyCars={
    addCar(...args){const c=fleet.add(...args); parked.push(c); return c;},
    offer(c){if (!parked.includes(c)) parked.push(c);},
    removeCar(c){
      if (game.car===c) { player.setInCar(null);game.car=null; }
      fleet.remove(c);
      if (parked.includes(c)) parked.splice(parked.indexOf(c),1);
    },
    dropPatrol(c){fleet.remove(c);},
  };
  if (own) {
    game.car=fleet.add('fabia',start.x,start.z,start.h);
    player.setInCar(game.car);
  }
  const ctx={game,scene,player,world,traffic,parked,storyCars,camera,camReset(){state.resets=(state.resets??0)+1;},
    get active(){return !state.paused && !player.boarding && !player.exiting;}};
  const mission={
    say(id,who,words,done){
      assert.deepEqual([who,words],lines[id]);
      calls.push(id);
      // Synchronous completion also exercises the text-only path.
      done?.();
      return {stop(){}};
    },
    hint(s){ state.hint=s; },target(p){ state.target=p; },
    fail(reason){events.push(reason);},complete(...args){assert.deepEqual(args,[]);events.push('ok');},
  };
  const m=mount(ctx,mission);
  const car=parked[0];
  const tick=(n=1)=>{for(let j=0;j<n;j++){m.update(.05);m.afterCamera(.05);}};
  const board=()=>{
    player.setInCar(car);
    game.car=car;
    car.ignition='running';
    player.update(.05,{world,input,camYaw:0});
  };
  const park=(early=false)=>{
    board();
    for(let i=0;i<road.forest;i+=1) {
      const {x,z,h}=road.at(i);
      Object.assign(car,{x,z,heading:h,speed:20});
      Object.assign(player.pos,{x,z});
      tick();
    }
    Object.assign(car,{x:FOREST.x,z:FOREST.z,heading:FOREST.h,speed:0});
    car.mesh.position.set(car.x,0,car.z);
    car.mesh.rotation.y=car.heading;
    if (early) return;
    tick(3);
    assert.match(state.hint,/Vystup a hned/);
    assert.equal(m.use(),false);
  };
  const leave=(move=true)=>{
    game.car=null;
    assert.ok(player.beginExit({voluntary:true}));
    for(let i=0;i<60 && player.exiting;i++) player.update(.05,{world,input,camYaw:0});
    assert.ok(player.doorAnim?.outside);
    for(let i=0;i<15 && player.doorAnim;i++) doorStep(player,.05,{...input,moveZ:move?-1:0});
    assert.equal(doorOpen(car),move?1:0);
    Object.assign(player.pos,offset(car,0,car.len/2+.6));
    tick();
  };
  const hide=()=>{
    park();leave();
    assert.match(state.hint,/Otevři kufr/);
    assert.ok(m.use());
    tick(10);
    assert.doesNotMatch(state.hint,/E \/ Akce/);
    tick(2);
    assert.match(state.hint,/Schovej se do kufru/);
    assert.ok(car.mesh.getObjectByName('trunk-hinge').rotation.x<-1.5);
    assert.ok(m.use());
    tick(11);
    assert.doesNotMatch(state.hint,/E \/ Akce/);
    tick(3);
    assert.match(state.hint,/Zavři za sebou kufr/);
    assert.ok(!player.mesh.visible);
    assert.ok(m.use());
    tick(10);
    assert.equal(Math.abs(car.mesh.getObjectByName('trunk-hinge').rotation.x),0);
  };
  t.after(()=>{
    m.dispose();
    player.dispose();
    for (const c of fleet.cars) fleet.remove(c);
  });
  return {ctx,player,game,world,car,scene,traffic,fleet,camera,state,m,calls,events,tick,board,park,leave,hide};
}

test('voluntary exit, real BMW door and trunk, two officers, getaway and handoff',t=>{
  const {ctx,player,game,car,traffic,scene,camera,fleet,state,m,tick,calls,events,board,hide}=setup(t);
  ctx.wanted={stars:()=>1};
  hide();
  assert.equal(traffic.patrols.size,0);
  assert.equal(traffic._sirens.size,1);
  assert.equal(fleet.cars.size,2);
  let twoLights=false;
  for(let i=0;i<800 && !state.hint.includes('Vylez');i++) {
    tick();
    if (searchlights.get(scene)?.size===2) {
      twoLights=true;
      assert.equal(doorOpen(car),1);
      assert.equal(car.seats[0],null);
      assert.equal(scene.getObjectByName('M6 · policista 1').visible,true);
      assert.equal(scene.getObjectByName('M6 · policista 2').visible,true);
      assert.ok(camera.matrixWorld.elements.every(Number.isFinite));
    }
  }
  assert.ok(twoLights,state.hint);
  assert.deepEqual(events,[]);
  assert.match(state.hint,/Vylez/);
  assert.ok(m.use());
  tick(24);
  assert.ok(player.mesh.visible);
  assert.equal(scene.getObjectByName('M6 · baterka'),undefined);
  assert.equal(searchlights.get(scene),undefined);
  assert.equal(car.mesh.getObjectByName('trunk'),undefined);
  assert.equal(state.resets,1);
  Object.assign(player.pos,offset(car,-1.6,0));
  assert.equal(m.use(),false);
  board();
  tick(8);
  assert.ok(!calls.includes('driving'));
  car.speed=9;car.x-=6;
  tick(4);
  assert.ok(calls.includes('driving'));
  assert.equal(state.target,SERVICE);
  Object.assign(car,{x:SERVICE.x,z:SERVICE.z,speed:0});
  tick(20);
  assert.deepEqual(events,[]);
  player.setInCar(null);
  game.car=null;
  player.pos.x=car.x+20;
  tick();
  assert.match(state.hint,/Vrať se k BMW/);
  assert.deepEqual(events,[]);
  player.pos.x=car.x+2;
  tick(20);
  assert.deepEqual(events,['ok']);
  assert.deepEqual(calls,Object.keys(lines));
  m.dispose();m.dispose();
  assert.equal(fleet.cars.size,0);
  assert.equal(traffic._sirens.size,0);
});

test('a late step closes the door, then reboarding and leaving immediately works',t=>{
  const {park,leave,board,state,m,tick,events}=setup(t);
  park();leave(false);
  assert.match(state.hint,/Zavřel jsi/);
  board();tick();leave();
  assert.match(state.hint,/Otevři kufr/);
  assert.ok(m.use());
  tick(470);
  assert.equal(events.length,1);
  assert.match(events[0],/Hlídka/);
});

test('both hand lights reach the cabin through real openings and release their temporary geometry',t=>{
  const {hide,tick,car,scene,camera,m}=setup(t);
  hide();
  const shell=car.mesh.getObjectByName('trunk-shell'), stock=shell.geometry;
  const leaf=car._door.leaf, original=leaf.geometry;
  for(let i=0;i<650 && searchlights.get(scene)?.size!==2;i++) tick();
  const lights=searchlights.get(scene);
  assert.equal(lights?.size,2);
  assert.equal(scene.getObjectByName('M6 · paprsek'),undefined);
  const pane=shell.getObjectByName('M6 · zadní sklo');
  assert.ok(pane.geometry.index.count>0 && pane.material.transparent && !pane.material.depthWrite);
  assert.ok(leaf.geometry.index.count>0 && leaf.geometry.index.count<original.index.count);
  scene.updateMatrixWorld(true);
  const shadows=new AirShadows();
  shadows.prepare(scene,camera.position,.5);
  assert.equal(shadows.count,2);
  assert.equal(shadows.intersects(pane,null),0);
  const ray=new Raycaster();
  for (const [side,y,z] of [[-1,.72,.05],[1,1.08,.94]]) {
    const origin=new Vector3(side*1.35,y,z).applyMatrix4(shell.matrixWorld);
    const direction=new Vector3(-side,0,0).transformDirection(shell.matrixWorld);
    ray.set(origin,direction);
    ray.far=1.1;
    assert.equal(ray.intersectObject(shell,false).length,0,'opaque shell must not block the lamp');
    if (side>0) assert.ok(ray.intersectObject(pane,false).length);
  }
  for (const light of lights) {
    const bulb=light.lamp.parent.children.find(c=>c.isMesh);
    const origin=bulb.getWorldPosition(new Vector3());
    const axis=new Vector3(0,1,0).transformDirection(bulb.matrixWorld);
    assert.ok(axis.dot(light.axis)>.999);
    assert.ok(origin.addScaledVector(axis,.15).sub(light.position).dot(light.axis)>1.3);
    assert.ok(light.power>0 && light.scale.y<light.reach);
  }
  m.dispose();
  assert.equal(shell.geometry,stock);
  assert.equal(leaf.geometry,original);
  assert.equal(pane.parent,null);
  assert.equal(searchlights.get(scene),undefined);
});

test('stepping out on the first stopped frame is accepted and a close camera is released on cancel',t=>{
  const {park,leave,state,m,tick,camera}=setup(t);
  park(true);
  leave();
  assert.match(state.hint,/Otevři kufr/);
  assert.ok(m.use());
  tick(12);
  const before=camera.near;
  assert.ok(m.use());
  tick(14);
  assert.equal(camera.near,.025);
  m.dispose();
  assert.equal(camera.near,before);
});

test('pause consumes no time, cancel during the inspection restores the avatar and removes both cars',t=>{
  const {hide,tick,player,traffic,fleet,m,scene,state,events}=setup(t);
  hide();
  state.paused=true;
  tick(900);
  assert.equal(m.use(),false);
  assert.deepEqual(events,[]);
  state.paused=false;
  for(let i=0;i<650 && !scene.getObjectByName('M6 · baterka');i++) tick();
  assert.ok(scene.getObjectByName('M6 · baterka'));
  m.dispose();m.dispose();
  assert.equal(scene.getObjectByName('M6 · baterka'),undefined);
  assert.ok(player.mesh.visible);
  assert.equal(traffic._sirens.size,0);
  assert.equal(fleet.cars.size,0);
  assert.deepEqual(events,[]);
});

test('leaving the BMW at the first stop does not strand a mission on the map',t=>{
  const {player,car,tick,events}=setup(t);
  player.pos.x=car.x+102;
  tick(3);
  assert.equal(events.length,1);
  assert.match(events[0],/BMW/);
});

test('own vehicle stays in place and retains its driver on cancellation',t=>{
  const {m,game,player,car,fleet}=setup(t,true);
  const own=game.car;
  assert.ok(distance(own,car)>5);
  assert.equal(m.use(),false);
  m.dispose();
  assert.equal(game.car,own);
  assert.equal(player.inCar,own);
  assert.deepEqual([...fleet.cars],[own]);
});

test('cancelling inside restores the ordinary action and relinquishes dawn',t=>{
  const style={visibility:'visible'};
  const old=globalThis.document.getElementById;
  globalThis.document.getElementById=id=>id==='action-hint'?{style}:null;
  t.after(()=>{ globalThis.document.getElementById=old; });
  assert.equal(devTimeMode(),'auto');
  const {m,hide,tick,player,car,events}=setup(t);
  assert.equal(devTimeMode(),'script');
  assert.equal(style.visibility,'visible');
  hide();
  assert.equal(style.visibility,'hidden');
  car.damage=1;
  tick();
  assert.equal(events.length,1);
  m.dispose();
  assert.equal(style.visibility,'visible');
  assert.ok(player.mesh.visible);
  assert.equal(devTimeMode(),'auto');
});

test('a clock already owned by another scene stays untouched',t=>{
  overrideTod(.7);
  t.after(()=>overrideTod(null));
  const {m,tick}=setup(t);
  tick(20);
  assert.equal(tod(),.7);
  m.dispose();
  assert.equal(tod(),.7);
});
