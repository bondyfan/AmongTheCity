import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { register } from 'node:module';
import { HALL } from '../js/welcome/story/m4/site.js';
import { HIDEOUT } from '../js/welcome/story/m5/site.js';
import { at, local, DOOR, LOOKOUT, CAR, KEYS, tags, exposed, warehouseFloor, dist } from '../js/welcome/story/m5/layout.js';
import { nightShift, parked } from '../js/welcome/story/m5/shift.js';
import { lines, dialogue } from '../js/welcome/story/m5/lines.js';
import { mapFootprintClear } from '../js/parkspot.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { start,mount } = await import('../js/welcome/story/m5/index.js');
const { Group }=await import('three');
const { Navigation } = await import('../js/navigation.js');
const ids = ['0_-1','1_-1','0_0','1_0'];
const tiles = ids.map(id=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+id+'.json',import.meta.url))));

test('m4 to m5 to m6: no footprint in a building or behind a barrier and a route to the lay-by',()=>{
  assert.equal(start,HALL);
  const city={roads:tiles.flatMap(t=>t.roads)};
  function fits({x,z,h},tile,len,wid,lanes=false) {
    const city={chunkIndex:{get:()=>tile}};
    assert.ok(mapFootprintClear(city,x,z,h,len,wid,{lanes,rails:true}),JSON.stringify({x,z,h,len,wid}));
  }
  fits(HALL,tiles[3],4.8,2);
  fits(CAR,tiles[3],4.9,2.1);
  fits({...at(0,-6.25),h:DOOR.h},tiles[3],12.6,12.3);
  fits(HIDEOUT,tiles[0],4.9,2.15,true);
  const nav=new Navigation(city);
  nav.setDestination(HIDEOUT.x,HIDEOUT.z);
  nav.reroute(HALL.x,HALL.z);
  assert.equal(nav.partial,false);
  assert.ok(nav.route.length>15);
  const [x,z]=nav.route.at(-1);
  assert.ok(dist({x,z},HIDEOUT)<14);
});

test('the gate and crates share their collision and cover limits with the scanner',()=>{
  let open=false;
  const room=warehouseFloor(2,()=>open);
  const p=at(0,.15);
  assert.ok(room.collide(p,.33));
  assert.ok(local(p).v>.4);
  open=true;
  assert.equal(room.collide(at(0,.1),.33),false);
  assert.equal(room.collide(at(0,-1),.33),false);
  assert.ok(room.collide(at(-3.7,4.4),.33));
  assert.ok(exposed(local(at(-3.7,3)), -3.7));
  assert.equal(exposed(local(at(-3.7,5.62)), -3.7), false);
  assert.ok(exposed(local(at(0,5.62)),0));
  assert.equal(parked({...HIDEOUT,speed:5}),false);
  assert.equal(parked({x:3985.3,z:-2016.3,speed:0}),false);
});

function trial() {
  const pos={...LOOKOUT}, car={...CAR,mesh:{parent:{}},speed:0};
  const ctx={player:{pos,seat:0},active:true,game:{},storyCars:{offer:c=>assert.equal(c,car)}};
  let heat=0;
  ctx.wanted={stars:()=>heat,searching:()=>heat>0};
  const state={say:[],papers:[],results:[],frames:0,car,pos,ctx};
  const mission={
    say(id,who,words,done) {
      assert.deepEqual(lines[id],[who,words]);
      state.say.push(id); done();
      return {stop(){}};
    },
    complete(...args){assert.equal(args.length,0);state.results.push('ok');},
    fail(why){state.results.push(why);},
    target(p){state.mark=p;},hint(h){state.hint=h;},
  };
  const plate='5E1 4444';
  const view={
    car,plate,tags:tags(plate),frame(v){ state.frame=v;state.frames++; },
    alarm(){state.alarm=true;heat=1;},paper(p){if(p)state.papers.push(p);},
    foley(){},pause(){},aboard:()=>true,lock:()=>true,outside:()=>true,
  };
  const run=nightShift(ctx,mission,view);
  function step(n=1){ for(let i=0;i<n;i++) run.update(.05); }
  function move(p){ Object.assign(pos,p);step(); }
  function use(p){ if (p)move(p); assert.equal(run.use(),true,state.hint);step(5); }
  function gate() {
    use(LOOKOUT);
    step(18);
    use(at(0,1.1));
    step(17);
    assert.equal(state.frame.open,true);
    move(at(0,-1.2));
    assert.equal(state.frame.overhead,true);
  }
  function heist(beforeKey){
    gate();
    use(at(-4,-5.7));
    use(at(3,-4.7));
    use(at(3,-4.7));
    assert.deepEqual(state.papers,['plates','drivers','photo']);
    const correct=view.tags.indexOf(plate);
    use(KEYS[(correct+1)%3]);
    assert.equal(car.unlocked,undefined);
    assert.ok(state.say.includes('other'));
    if (beforeKey) return beforeKey(KEYS[correct]);
    use(KEYS[correct]);
    assert.equal(car.unlocked,true);
    assert.ok(state.alarm);
  }
  return Object.assign(state,{run,step,use,move,gate,heist,view,clear(){heat=0;},
    drive(c=car){ ctx.game.car=ctx.player.inCar=c;step(); },
    foot(p){ctx.game.car=ctx.player.inCar=null;move(p);},
  });
}

test('papers, phone contact, photo, wrong then matching key, escape, lose police, stop and lock on foot',()=>{
  const t=trial();
  t.drive({ ...HALL });
  assert.equal(t.run.use(),false);
  t.foot(CAR);
  assert.equal(t.run.use(),true);
  assert.equal(t.car.unlocked,undefined);
  t.heist();
  t.move(CAR);
  assert.equal(t.run.use(),false);
  t.drive();
  assert.equal(t.run.use(),false);
  Object.assign(t.car,HIDEOUT);
  t.step(40);
  assert.match(t.hint,/hvězdy/);
  t.foot(HIDEOUT);
  assert.equal(t.run.use(),false);
  t.clear();t.drive();t.car.speed=2;t.step(30);
  assert.deepEqual(t.results,[]);
  t.car.speed=0;t.step(25);
  assert.match(t.hint,/Vystup/);
  t.foot(HIDEOUT);
  t.use();
  t.step(50);
  assert.deepEqual(t.say.slice(-3),['knew','answer','number']);
  assert.deepEqual(t.results,['ok']);
  t.run.dispose(); t.run.dispose();
  assert.equal(t.mark,null);
});

test('a star before the alarm also fails between the last frame and turning the key',()=>{
  for (const atKey of [true,false]) {
    const t=trial();
    if (atKey) t.heist(key=>{
      t.move(key);
      t.ctx.wanted.stars=()=>1;
      assert.equal(t.run.use(),true);
    });
    else {
      t.gate();
      t.ctx.wanted.stars=()=>1;
    }
    t.step(5);
    assert.equal(t.results.length,1);
    assert.match(t.results[0],/Policie/);
    assert.ok(!t.alarm && !t.car.unlocked);
  }
});

test('Kuba must stay aboard through the escape and waits by the locked BMW for the driver',()=>{
  const first=trial();
  first.heist();first.drive();
  first.view.aboard=()=>false;
  first.step(3);
  assert.equal(first.results.length,1);
  assert.match(first.results[0],/Kuba/);
  const t=trial();
  t.heist();t.drive();t.clear();
  Object.assign(t.car,HIDEOUT);
  t.step(22);t.foot(HIDEOUT);
  assert.ok(t.run.use());
  t.move({...HIDEOUT,x:HIDEOUT.x+15});
  t.step(100);
  assert.deepEqual(t.results,[]);
  assert.equal(t.mark,t.car);
  assert.match(t.hint,/čeká/);
  t.move(HIDEOUT);t.step(5);
  assert.deepEqual(t.results,['ok']);
});

test('the player cannot use the mission while paused, walk through a wall to search or ignore the scanner',()=>{
  const t=trial();
  t.ctx.active=false;
  t.step(190);
  assert.equal(t.frames,0);
  assert.equal(t.run.use(),false);
  t.ctx.active=true;
  t.use(LOOKOUT);
  t.move(at(6.6,-4.7));
  assert.equal(t.run.use(),false);
  t.move(at(0,1));
  t.step(120);
  assert.equal(t.results.length,1);
  assert.match(t.results[0],/Kamera/);
});

test('alarm deadline, wreck and walking away fail once, unrelated vehicle cannot complete the escape',()=>{
  for (const [mode,pattern] of [['time',/Ostraha/],['damage',/zničené/],['abandon',/Nechal/]]) {
    const t=trial();
    t.heist();
    if(mode==='damage') t.car.damage=1;
    if(mode==='abandon') t.move(HIDEOUT);
    if(mode==='time') t.drive({...HALL});
    t.step(1200);
    assert.equal(t.results.length,1);
    assert.match(t.results[0],pattern);
  }
});

test('ignition hint waits for the door and a parked driver can step out before the hold ends',()=>{
  const t=trial();
  t.heist();
  t.car.ignition='off';
  t.ctx.player.doorAnim={veh:t.car};
  t.drive();
  assert.match(t.hint,/dovření/);
  t.ctx.player.doorAnim=null;
  t.step();
  assert.match(t.hint,/Nastartuj/);
  t.car.ignition='running';
  t.clear();
  Object.assign(t.car,HIDEOUT);
  t.step(4);
  t.foot(HIDEOUT);
  assert.equal(t.run.use(),false);
  t.step(18);
  t.use();
  assert.deepEqual(t.results,['ok']);
});

test('partial creation rolls back only the BMW and its own set',()=>{
  const other=new Group(), scene=new Group(), old={};
  scene.add(other);
  const car={mesh:new Group(),kind:'bmw'};
  car.mesh.userData.registration='5E1 4444';
  let removed=0;
  const ctx={player:{},vehicles:{cars:[]},scene,world:{storyCoach:old,walkY:()=>0},
    storyCars:{
      addCar(){ scene.add(car.mesh);return car; },
      removeCar(c){ assert.equal(c,car);c.mesh.removeFromParent();removed++; },
    }};
  assert.throws(()=>mount(ctx,{}),/Obsazený prostor pro příběh/);
  assert.equal(removed,1);
  assert.deepEqual(scene.children,[other]);
  assert.equal(ctx.world.storyCoach,old);
});

test('each line has a local take and a cancelled callback cannot resume speech',()=>{
  const dir=new URL('../public/assets/sounds/dubina/m5/',import.meta.url);
  assert.deepEqual(readdirSync(dir).filter(n=>n.endsWith('.mp3')).sort(),Object.keys(lines).map(n=>n+'.mp3').sort());
  for(const id of Object.keys(lines))assert.ok(readFileSync(new URL(id+'.mp3',dir)).length>5000);
  const calls=[];
  const script=dialogue({say(id,who,words,done){ calls.push({id,done}); return {stop(){}}; }});
  script.add('car','watch');
  script.interrupt('alarm','hide');
  calls[0].done(); script.step();
  assert.deepEqual(calls.map(c=>c.id),['car','alarm']);
  script.stop(); calls[1].done();script.step();
  assert.equal(calls.length,2);
});
