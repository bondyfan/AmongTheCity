import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import './car-canvas.mjs';
import { atDoor, barrier, homeSpace, line, local, outside, pillar, pursuit, ramp, stop } from '../js/welcome/story/m9/road.js';
import { lines } from '../js/welcome/story/m9/dialogue.js';
import { AUCTION } from '../js/welcome/story/m8/site.js';
import { PALAC, distance } from '../js/welcome/kuba/route.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { mount,start }=await import('../js/welcome/story/m9/index.js');
const { Vehicles }=await import('../js/vehicles.js');
const { Player }=await import('../js/player.js');
const { lookCodeFor }=await import('../js/characters/appearance.js');
const { devTimeMode }=await import('../js/worldclock.js');
const { Navigation }=await import('../js/navigation.js');
const canvas=document.createElement;
const nodes=new Set();
document.body={append:n=>nodes.add(n)};
document.createElement=tag=>{
  if (tag==='canvas') return canvas(tag);
  const el={style:{},setAttribute(){},append(){},remove(){nodes.delete(el);}};
  return el;
};

test('entrance, exit, motorway and final approach are on mapped driving lanes',()=>{
  const tile=name=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+name+'.json',import.meta.url)));
  const prague=tile('-18_-2'), home=tile('0_-1');
  assert.deepEqual(start,AUCTION);
  assert.ok(prague.buildings.find(b=>b.n==='Parkovací dům Černý Most'&&b.t==='garage'));
  function lane(tile,a,b,point) {
    const road=tile.roads.find(r=>r.d&&r.p[0][0]===a&&r.p[1][0]===b);
    assert.ok(road);
    const [[x,z],[u,v]]=road.p;
    const dx=u-x,dz=v-z,t=((point.x-x)*dx+(point.z-z)*dz)/(dx*dx+dz*dz);
    assert.ok(t>0 && t<1 && distance(point,{x:x+t*dx,z:z+t*dz})<road.w/2);
  }
  lane(prague,-83708,-83714.4,start);
  for (const p of [ramp(5.2), stop, ramp(line)]) lane(prague,-83746.6,-83740.2,p);
  lane(home,664,740.8,homeSpace([]));
  lane(home,821.4,877.8,PALAC);
  for (const [city,p,q] of [[prague,stop,outside],[home,homeSpace([]),PALAC]]) {
    const gps=new Navigation(city);
    gps.setDestination(q.x,q.z);
    gps.reroute(p.x,p.z);
    assert.equal(gps.partial,false);
    const [x,z]=gps.route.at(-1);
    assert.ok(distance({x,z},q)<5);
  }
});

test('one local mp3 per subtitle',()=>{
  const base=new URL('../public/assets/sounds/dubina/m9/',import.meta.url);
  assert.deepEqual(readdirSync(base).filter(f=>f.endsWith('.mp3')).sort(),Object.keys(lines).map(k=>k+'.mp3').sort());
  for(const key of Object.keys(lines)) {
    const bytes=readFileSync(new URL(key+'.mp3',base));
    assert.ok(bytes.length>10000 && bytes.toString('ascii',0,3)==='ID3');
  }
});

test('right door only, missing the pickup while holding gas never betrays Kuba',()=>{
  const car={...stop,heading:stop.h,wid:1.86,speed:5};
  assert.ok(atDoor(car,pillar));
  assert.ok(!atDoor(car,ramp(16,-2)));
  assert.ok(!atDoor({...car,heading:car.heading+Math.PI},pillar));
  const b=barrier();
  Object.assign(car,ramp(line-2.65));
  for (let i=0;i<80;i++) assert.equal(b.step(car,1,.1),'hold');
  b.step(car,0,.1,true);
  assert.ok(!b.ready);
  assert.equal(b.step(car,1,.1,true),'hold');
  b.step(car,0,.1);
  assert.ok(b.ready);
  b.step(car,-1,.1);
  assert.equal(b.step({...car,...stop},0,.1),'approach');
  assert.ok(!b.ready);
  assert.equal(b.step(car,1,.1),'hold');
});

test('pursuers follow the corner, catch a stopped driver and reject teleportation',()=>{
  const p={x:0,z:0,y:8,speed:12}, chase=pursuit(p);
  let result;
  for(let i=0;i<36;i++) {
    if(i<25) p.x+=1.2;
    else p.z+=1.2;
    result=chase.step(p,.1);
  }
  assert.ok(result.cars[0].x<30 && result.cars[0].z===0);
  p.speed=0;
  for(let i=0;i<130;i++) result=chase.step(p,.1);
  assert.equal(result.outcome,'caught');
  assert.equal(chase.step({...p,x:500},.1).outcome,'jump');
});

function fixture(t) {
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(67,16/9,.05,1100);
  const world={
    walkY:()=>0,supportY:()=>0,collide:()=>false,surfaceY:()=>({y:0}),heightAt:()=>0,
    terrain:{ready:()=>true,ensure(){}},
    city:{manifestTiles:[{tx:0,tz:-1,state:2}],tile:4800,ensureTiles:async()=>{}},
  };
  const vehicles=new Vehicles(scene), game={car:null};
  const player=new Player(scene,start.x,start.z,start.h,'driver-nine');
  const owned=vehicles.add('golf4',start.x,start.z,start.h);
  owned.owned=true;
  const before=scene.children.length;
  const ctx={scene,camera,player,world,vehicles,game,input:{moveZ:0},active:true,camReset(){},
    career:{transferred(){}},storyCars:{
      addCar:(...args)=>vehicles.add(...args),
      removeCar(car){
        assert.notEqual(car,owned);
        if (game.car===car) {player.setInCar(null);game.car=null;}
        vehicles.remove(car);
      },
    }};
  const heard=[], ends=[], targets=[];
  let hint='', pending, car;
  const mission={
    say(key,who,what,done){
      assert.deepEqual([who,what],lines[key]);
      heard.push(key);
      pending=done;
      return {stop(){pending=null;}};
    },
    complete:ending=>ends.push(ending),fail:why=>ends.push('failed '+why),
    target:p=>targets.push(p),hint:text=>hint=text,
  };
  const run=mount(ctx,mission);
  function frame(n=1) {
    for(let i=0;i<n;i++) {
      if(pending){ const done=pending; pending=null; done(); }
      run.update(.05);
      run.afterCamera(.05);
    }
  }
  function drive(p,speed=0) {
    Object.assign(car,{x:p.x,z:p.z,heading:p.h??car.heading,speed});
    car.mesh.position.set(p.x,0,p.z);
    car.mesh.rotation.y=car.heading;
    player.pos.x=p.x; player.pos.z=p.z;
    frame();
  }
  function cleanup() {
    run.dispose();
    run.dispose();
    assert.equal(vehicles.cars.size,1);
    assert.ok(vehicles.cars.has(owned));
    assert.equal(owned.x,start.x);
    assert.equal(owned.z,start.z);
    assert.equal(scene.children.length,before);
    assert.equal(camera.fov,67);
    assert.equal(nodes.size,0);
    assert.equal(devTimeMode(),'auto');
    player.dispose();
    vehicles.remove(owned);
  }
  t.after(cleanup);
  game.car=owned;
  player.setInCar(owned);
  frame();
  assert.equal(run.use(),false);
  assert.equal(game.car,owned);
  player.setInCar(null);
  game.car=null;
  car=[...vehicles.cars].find(v=>v.story);
  assert.equal(run.use(),false);
  player.setInCar(car);
  game.car=car;
  frame(4);
  assert.ok(scene.getObjectByName('Černý Most · P2'));
  assert.ok(run.use());
  return {ctx,run,car,frame,drive,heard,ends,targets,get hint(){return hint;},get callback(){return pending;},
    choose(){
      const previous=lookCodeFor('welcome-kuba');
      frame(11);
      assert.equal(lookCodeFor('welcome-kuba'),previous);
      assert.ok(scene.getObjectByName('Kuba'));
      assert.ok(!scene.getObjectByName('Černý Most · P2'));
      assert.ok(heard.includes('price') && heard.includes('alarm'),hint);
    }};
}

test('cancel during offer, callback during pause and stale callback after dispose',t=>{
  const f=fixture(t);
  const old=f.callback;
  f.ctx.active=false;
  const count=f.heard.length;
  f.frame(15);
  assert.equal(f.heard.length,count);
  f.run.dispose();
  old();
  f.ctx.active=true;
  f.frame(4);
  assert.deepEqual(f.ends,[]);
});

test('departing alone requires a fresh press, then both reactions play once',t=>{
  const f=fixture(t);
  f.ctx.wanted={stars:()=>1};
  f.choose();
  f.ctx.input.moveZ=-1;
  f.drive(ramp(line-2.5),12);
  f.frame(60);
  assert.deepEqual(f.ends,[]);
  f.ctx.input.moveZ=0;
  f.frame();
  f.ctx.input.moveZ=-1;
  f.drive(ramp(line+.02),6);
  f.frame(20);
  assert.deepEqual(f.heard.slice(-2),['lost','message']);
  assert.deepEqual(f.ends,['betray']);
});

test('reverse for Kuba, real right door animation, escape, cut and arrival at Palác',t=>{
  const f=fixture(t);
  f.ctx.wanted={stars:()=>1};
  f.choose();
  f.drive(ramp(23.4),7);
  f.frame(23);
  f.drive(ramp(16),-1);
  f.ctx.input.moveZ=1;
  f.drive(stop);
  f.frame(15);
  assert.ok(!f.car.seats[1]);
  f.ctx.input.moveZ=0;
  f.drive(stop);
  f.frame(110);
  assert.ok(f.car.seats?.[1]?.inCar===f.car, f.hint);
  assert.deepEqual(f.heard.slice(-2),['jump','tail']);
  for(let i=0;i<360;i++) f.drive(ramp(16+i*1.7),34);
  assert.ok(f.heard.includes('safe'),f.hint);
  f.car.speed=0;
  f.frame(85);
  assert.equal(devTimeMode(),'script',f.hint);
  const {x,z}=f.car;
  for(let i=1;i<=30;i++) f.drive({x:x+(PALAC.x-x)*i/30,z:z+(PALAC.z-z)*i/30},9);
  f.drive(PALAC);
  f.frame(100);
  assert.deepEqual(f.heard.slice(-2),['station','again']);
  assert.deepEqual(f.ends,['save']);
});

test('losing Kuba after pickup fails once instead of paying for a betrayal',t=>{
  const f=fixture(t);
  f.choose();
  f.drive(stop);
  f.frame(110);
  assert.ok(f.heard.includes('tail'));
  f.car.seats[1]=null;
  f.frame(10);
  assert.deepEqual(f.ends,['failed Kuba už není v autě.']);
});

test('destroyed vehicle and interrupted boarding leave no active mission objects',t=>{
  const f=fixture(t);
  f.choose();
  f.drive(stop);
  f.frame(14);
  assert.ok(f.car.seats[1].boarding);
  f.car.damage=1;
  f.frame();
  assert.match(f.ends[0],/^failed/);
  f.run.dispose();
  assert.ok(!f.car.seats[1]);
});

test('a collision with Kuba is a failure, never an accepted deal',t=>{
  const f=fixture(t);
  f.choose();
  f.drive(pillar,9);
  f.frame(30);
  assert.equal(f.ends.length,1);
  assert.match(f.ends[0],/^failed Srazil/);
});

test('a failed tile request leaves both occupants in Prague until disposal',async t=>{
  const f=fixture(t);
  f.ctx.world.city.ensureTiles=async()=>{throw Error('offline');};
  f.choose();
  f.drive(stop);
  f.frame(105);
  for(let i=0;i<360;i++) f.drive(ramp(16+i*1.7),34);
  const p={x:f.car.x,z:f.car.z};
  f.car.speed=0;
  f.frame(20);
  await Promise.resolve();
  f.frame(20);
  assert.equal(f.ends.length,1);
  assert.match(f.ends[0],/^failed Trasu/);
  assert.equal(distance(p,f.car),0);
  assert.ok(f.car.seats[1]?.inCar===f.car);
});

test('the cut tolerates eviction of buildings and waits under cover for the street',t=>{
  const f=fixture(t);
  const city=f.ctx.world.city;
  const tile=city.manifestTiles[0];
  city.tileAt=(x,z)=>x===0&&z===-1?tile:null;
  tile.state=3;
  f.choose();
  f.drive(stop);
  f.frame(105);
  for(let i=0;i<360;i++) f.drive(ramp(16+i*1.7),34);
  f.car.speed=0;
  f.frame(105);
  assert.ok(distance(f.car,PALAC)<200);
  assert.equal(nodes.size,1);
  tile.state=2;
  f.frame(2);
  assert.equal(nodes.size,0);
  assert.deepEqual(f.ends,[]);
});
