import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {installDummies}=await import('../js/characters/dummy.js');
const {Player}=await import('../js/player.js');
const {Vehicles}=await import('../js/vehicles.js');
const {DriverlessCars}=await import('../js/driverless.js');
const {hullPushOut}=await import('../js/carhull.js');
installDummies();

function ride(t,speed,{seat=0,kind='octavia',road=true,deck=8,edge=false,lat=0,hz=60}={}) {
  const scene=new Scene(),fleet=new Vehicles(scene), p=new Player(scene,0,0,0,'ride:1');
  const c=fleet.add(kind,0,0,0,0x446699,0);
  t.after(()=>fleet.remove(c));
  const world={
    supportY:(x,z,limit)=>limit>=deck && (!edge || x>-.9) ? deck : 0,
    surfaceY:(x,z,y)=>({y:y>deck-1 ? deck : 0, road}),
    collide:(pos,r,band)=>band.ignoreVehicle!==c && band.aboveY>deck-1 && hullPushOut(pos,r,c), carHulls:()=>[c],
  };
  Object.assign(c,{speed,_lat:lat,y:deck,proxy:!!seat,ignition:'running'});
  const rolling=new DriverlessCars(),input={moveX:0,moveZ:0,keys:new Set()},dt=1/hz;
  if(seat) {
    c.seats=[{},p]; p.inCar=c; p.seat=seat;
  } else p.setInCar(c);
  p.update(dt,{world,input,camYaw:0});
  const events=[];
  if(!seat) rolling.release(c);
  assert.ok(p.beginExit({voluntary:true,onShut:()=>events.push('shut'),onOut:()=>events.push('out'),
    onHit:(u,what)=>events.push({u,what})}));
  const phases=new Set();
  let elapsed=0, low=Infinity, spin=0, last;
  function step() {
    elapsed+=dt;
    if(seat) c.z-=c.speed*dt;
    rolling.step(dt,world,fleet.cars,[c],null,()=>[c]);
    p.update(dt,{world,input,camYaw:0});
    assert.ok(p._cit.pose().every(Number.isFinite));
    assert.ok(p.mesh.position.toArray().every(Number.isFinite));
    const st=p.ragdoll;
    if(st) {
      phases.add(st.phase);
      low=Math.min(low,st.gy);
      if(st.landed && st.phase!=='rise') {
        if(last!=null) spin+=Math.abs(Math.atan2(Math.sin(st.pitch-last),Math.cos(st.pitch-last)));
        last=st.pitch;
      }
    }
  }
  function until(fn) {
    for(let i=0;i<15*hz && !fn();i++) step();
    assert.ok(fn(),'time limit in '+(p.exiting?.phase??p.ragdoll?.phase));
    return elapsed;
  }
  function finish() {
    until(()=>!p.exiting&&!p.ragdoll&&!p.doorAnim);
    assert.ok(p.grounded && p.mesh.parent===scene && !c.seats[seat]);
    assert.equal(c._door??null,null);
    assert.equal(events.filter(e=>e==='out').length,1);
    return {elapsed,low,spin};
  }
  return {p,c,step,phases,events,until,finish,input,rolling};
}

test('crawl follows the car during the opening, moderate pace steps out faster without falling',t=>{
  const slow=ride(t,2/3.6), medium=ride(t,3.8);
  const a=slow.finish(), b=medium.finish();
  assert.ok(a.elapsed>b.elapsed);
  assert.ok(slow.c.z<0 && Math.abs(slow.p.pos.z-slow.c.z)<.6);
  assert.equal(slow.c.speed,0);
  assert.equal(slow.phases.size+medium.phases.size,0);
  assert.deepEqual(slow.events,['out','shut']);
  assert.ok(medium.p.pos.z < -2);
});

for (const hz of [20,60,120]) test('fast exit at '+hz+' Hz clears the hull, rolls, lies, rises and returns control',t=>{
  const r=ride(t,18,{hz});
  r.until(()=>!!r.p.ragdoll);
  const {p,c}=r;
  assert.ok(p.pos.x < -c.wid/2-.2);
  assert.ok(p.ragdoll.vx<-1 && p.ragdoll.vz<-15);
  assert.ok(Math.abs(c.z-p.pos.z)<1);
  assert.equal(c.seats[0],null);
  const {low,spin}=r.finish();
  assert.deepEqual([...r.phases],['fly','slide','lie','rise']);
  assert.ok(spin>Math.PI*2,'post-contact rotation '+spin);
  assert.equal(low,8);
  assert.ok(p.pos.z<-14 && c.z<p.pos.z-10);
  assert.equal(r.events.filter(e=>e.what==='ground').length,1);
  assert.equal(r.events.filter(e=>e==='shut').length,1);
  const z=p.pos.z;
  r.input.moveZ=-1;
  for(let i=0;i<hz/2;i++) r.step();
  assert.ok(p.pos.z<z-.3);
});

test('reverse, broadside and passenger exits inherit signed travel without stealing the driver',t=>{
  const reverse=ride(t,-8), side=ride(t,0,{lat:-16}), rider=ride(t,16,{seat:1});
  for (const r of [reverse,side,rider]) r.until(()=>!!r.p.ragdoll);
  assert.ok(reverse.p.ragdoll.vz>6);
  assert.ok(side.p.ragdoll.vx<-9 && Math.abs(side.p.ragdoll.vz)<1);
  assert.ok(rider.p.ragdoll.vx>0 && rider.p.pos.x>1);
  rider.finish();
  assert.equal(rider.c.speed,16);
  assert.deepEqual(rider.c.seats[0],{});
  assert.equal(rider.rolling.active.size,0);
});

test('a disconnected passenger keeps momentum, an interrupted door cannot be left open',t=>{
  const rider=ride(t,-12,{seat:1});
  rider.c.mesh.removeFromParent();
  rider.c.gone=true;
  rider.until(()=>!!rider.p.ragdoll);
  assert.ok(rider.p.ragdoll.vz>10 && rider.p.ragdoll.vx>0);
  rider.finish();
  const interrupted=ride(t,12);
  interrupted.until(()=>interrupted.c._door?.k>.2);
  interrupted.p.die(interrupted.p._world);
  assert.equal(interrupted.c._door,null);
});

test('grassy shoulder absorbs speed, dropping off a deck takes longer and hits harder',t=>{
  const hard=ride(t,16), soft=ride(t,16,{road:false}), drop=ride(t,16,{edge:true});
  const contact=r=>r.until(()=>!!r.p.ragdoll?.landed);
  assert.ok(contact(drop)>contact(hard)+.25);
  const hit=r=>r.events.find(e=>e.what==='ground').u;
  assert.ok(hit(drop)>hit(hard));
  hard.finish(); soft.finish(); drop.finish();
  assert.equal(drop.p.y,0);
  assert.ok(soft.p.pos.z>hard.p.pos.z+1);
});

test('a truck without a swinging leaf releases its driver, a held body waits for permission to rise',t=>{
  const r=ride(t,14,{kind:'truck'});
  assert.equal(r.p.exiting.door,null);
  r.until(()=>r.p.ragdoll?.phase==='lie');
  r.p.ragdoll.stay=true;
  for(let i=0;i<200;i++) r.step();
  assert.equal(r.p.ragdoll.phase,'lie');
  r.p.ragdoll.stay=false;
  r.finish();
});
