import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const {Birds} = await import('../js/birds.js');
const {MODE} = await import('../js/birdflight.js');
const {KIND,SPECIES} = await import('../js/birdsites.js');

const tick = 1/60;
function setup(seed=42, species='pigeon', n=9, road=true) {
  const birds = new Birds(new T.Scene(), {city:{chunkIndex:new Map()},world:{walkY:()=>0},
    clock:()=>0,hourOf:()=>12});
  const home = {x:0,z:0,kind:KIND.GROUND,road};
  const f = {id:seed,seed,species,n,sp:SPECIES[species],home,cand:home,x:0,z:0,roam:99,calm:0};
  birds.flocks.set(seed,f);
  birds._seat(f);
  const th = {x:0,z:12,inCar:true,speed:0,cars:[]};
  return {birds,f,th,step(dt=tick) { birds.update(dt,th,null,th); }};
}
const vehicle = (speed,z,x=0) => ({x,z,y:0,speed,heading:0,wid:1.9,len:4.7,height:1.85});

// Independently sweep the *actual* bumper and sides between updates, even
// on a dropped frame. Include the wingtips in the height being cleared.
function pass({speed, seed, player, species, wide, hitch, offset=0}) {
  const {birds,f,th,step} = setup(seed,species,9,!!(seed%2));
  const sign = Math.sign(speed);
  const c = vehicle(speed,sign*(Math.abs(speed)*1.46+5),offset);
  if (wide) Object.assign(c,{len:11,wid:2.55,height:3.1});
  if (player) th.car = c; else th.cars = new Set([c]);
  const half = c.len/2, width = c.wid/2+.18;
  const height = c.height + .34*f.sp.size*f.sp.wing;
  const seats = f.birds.map(b=>({x:b.x,z:b.z,y:b.y,at:((c.z-b.z)*sign-half)/Math.abs(speed)}));
  let time=0, reserve=Infinity, first=Infinity, last=0;
  const frames = new Set();
  for (let frame=0; time<2.8 && c.z*sign> -half-6; frame++) {
    const dt = hitch && (frame===hitch || frame===hitch+9) ? .18 : tick;
    time += dt;
    c.z -= dt*speed;
    step(dt);
    for (let i=0; i<f.birds.length; i++) {
      const b=f.birds[i], prev=seats[i];
      if (b.y>0 && prev.y===0) {
        first=Math.min(first,time); last=Math.max(last,time); frames.add(frame);
      }
      if (b.y>=height && prev.y<height && prev.clear==null)
        prev.clear=time-dt*(b.y-height)/(b.y-prev.y);
      const z0=prev.z-c.z-dt*speed, dz=b.z-c.z-z0;
      const a=(-half-z0)/dz, d=(half-z0)/dz;
      const enter=Math.max(0,Math.min(a,d)), exit=Math.min(1,Math.max(a,d));
      if (enter<=exit) {
        const x1=prev.x+(b.x-prev.x)*enter, x2=prev.x+(b.x-prev.x)*exit;
        if (Math.min(x1,x2)<=c.x+width && Math.max(x1,x2)>=c.x-width)
          assert.ok(Math.min(prev.y+(b.y-prev.y)*enter,prev.y+(b.y-prev.y)*exit)>height,
            'bird '+i+' intersects the vehicle at '+speed+' m/s, seed '+seed+', frame '+frame);
      }
      prev.x=b.x; prev.y=b.y; prev.z=b.z;
    }
  }
  for (const seat of seats) {
    assert.ok(seat.clear>0,'every bird climbs above the roof');
    reserve=Math.min(reserve,seat.at-seat.clear);
  }
  assert.ok(reserve>.08,'roof clearance lead '+reserve+' s at '+speed+' m/s, seed '+seed);
  if (!hitch && !wide) assert.ok(frames.size>=3 && last-first>.05,'a ripple through the flock');
  birds.dispose();
  return reserve;
}

test('repeated close passes, reverse, wide buses and a fast car with two 180 ms stalls',t=>{
  for (const speed of [14,-12,28,64,111]) {
    let min=Infinity;
    for (let seed=1;seed<=12;seed++) {
      const lead=pass({speed,seed,species:['pigeon','crow','sparrow','gull'][seed%4],
        player:seed%3!==0,wide:speed===28,hitch:seed%4===0 ? 0 : 11+seed,
        offset:(seed%3-1)*1.05});
      min=Math.min(min,lead);
    }
    t.diagnostic(speed+' m/s, 12 passes, minimum roof clearance lead '+min.toFixed(3)+' s');
  }
});

test('the kerb is safe until a body corner clips an outer seat, even during calm',()=>{
  const {birds,f,th,step}=setup(13,'pigeon',11,false);
  const edge=Math.max(...f.birds.map(b=>b.x));
  const car=vehicle(28,38,edge+1.6);
  th.cars=[car];
  for (let i=0;i<105;i++) {car.z-=car.speed*tick;step()}
  assert.equal(f.state,'sit');
  Object.assign(car,{x:edge+1.18,z:29,wid:2.55,len:11});
  f.calm=4;
  for (let i=0;i<6;i++) step();
  assert.notEqual(f.state,'sit');
  birds.dispose();
});

test('an approaching vehicle wins over one receding or on a bridge, including a lateral slide',()=>{
  const {birds,f,th,step}=setup();
  th.car=vehicle(-22,7);
  th.cars=[{...vehicle(14,8),y:8}];
  for (let i=0;i<9;i++) step();
  assert.equal(f.state,'sit');
  const slide={...vehicle(0,0,-12),_lat:16};
  birds.env.otherCars=visit=>visit(slide);
  for (let i=0;i<9;i++) step();
  assert.notEqual(f.state,'sit');
  birds.dispose();
});

test('start close to a feeding flock, including the first few cm/s and a delayed reaction to a bang',()=>{
  for (const bang of [false,true]) {
    const {birds,f,th,step}=setup(92);
    const nearest=Math.max(...f.birds.map(b=>b.z));
    const car=th.car=vehicle(0,nearest+2.35+1.5);
    step();
    assert.equal(f.state,'sit');
    if (bang) birds._flushFlock(f,0,12,true,true,.6);
    for (let i=0;i<60;i++) {
      car.speed=.05+i*tick*12;
      car.z-=car.speed*tick;
      step();
      if (i===6) assert.ok(f.birds.every(b=>b.mode===MODE.FLY));
      for (const b of f.birds)
        if (Math.abs(b.x)<1.1 && Math.abs(car.z-b.z)<car.len/2) assert.ok(b.y>2.2);
    }
    birds.dispose();
  }
});

test('a late tile cannot put live birds under a car, and a landing is interrupted before touchdown',()=>{
  const {birds,f,th,step}=setup(9);
  birds._release(f);
  th.car=vehicle(15,1);
  step();
  assert.equal(f.birds,null);
  th.car=null;
  for (let i=0;i<20;i++) step();
  birds._flushFlock(f,0,5,false);
  for (let i=0;i<360 && !f.birds.some(b=>b.mode===MODE.LAND);i++) step();
  assert.ok(f.birds.some(b=>b.mode===MODE.LAND));
  th.car=vehicle(26,f.z+20,f.x);
  for (let i=0;i<52;i++) { th.car.z-=26*tick; step(); }
  assert.equal(f.state,'leaving');
  assert.ok(f.birds.every(b=>b.mode===MODE.FLY && b.y>2.3));
  birds.dispose();
});

test('a bend is visible before a straight projection of the nose reaches the birds',()=>{
  const {birds,f,th,step}=setup();
  const speed=22, yaw=.8, r=speed/yaw;
  const car=th.car=vehicle(speed,r*Math.sin(yaw),r*(1-Math.cos(yaw)));
  car.yaw=yaw;
  assert.ok(car.x>8);
  step();
  assert.notEqual(f.state,'sit');
  for (let i=0;i<50;i++) {
    car.heading+=yaw*tick;
    car.x-=Math.sin(car.heading)*speed*tick;
    car.z-=Math.cos(car.heading)*speed*tick;
    step();
  }
  assert.ok(f.birds.every(b=>b.y>2.3));
  birds.dispose();
});

test('a far destination cannot reclaim the rows of birds still taking off in front of the player',()=>{
  const {birds,f,th,step}=setup();
  const target={kind:KIND.GROUND,x:0,z:-93};
  birds._destFor=()=>target;
  th.z=98;
  th.car=vehicle(111,98);
  step();
  assert.equal(f.cand,target);
  birds._activate(null,0,85);
  assert.equal(f.birds.length,9);
  for(let i=0;i<46;i++) {
    th.z=th.car.z-=th.car.speed*tick;
    step();
  }
  assert.ok(f.birds.every(b=>b.mode===MODE.FLY && b.y>2.3));
  birds.dispose();
});

test('only live rows take off and two successive visits of the same car both clear the lane',()=>{
  const {birds,f,th,step}=setup();
  const car=th.car=vehicle(20,25);
  for (let pass=0;pass<2;pass++) {
    const down=f.birds[0];
    down.down=true; down.mode=MODE.GONE;
    car.z=25;
    for(let i=0;i<70;i++) { car.z-=car.speed*tick;step(); }
    assert.equal(down.mode,MODE.GONE);
    assert.equal(down.y,0);
    assert.ok(f.birds.slice(1).every(b=>b.y>2.3));
    if (!pass) {
      car.z=-40;
      birds._release(f);
      for (let i=0;i<20;i++) step();
      assert.equal(f.state,'sit');
    }
  }
  birds.dispose();
});
