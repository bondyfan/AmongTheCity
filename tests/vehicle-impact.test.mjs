import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {ignitionStep,turnKey} from '../js/ignition.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Vehicles,driveStep,kindOf}=await import('../js/vehicles.js');
const {CityWorld}=await import('../js/city.js');
const {Traffic}=await import('../js/traffic.js');
const {straighten}=await import('../js/garage.js');
const {restoreParts}=await import('../js/shot-car.js');

const coast={gas:0,steer:0};
const flat={surfaceY:()=>({y:0,road:true}),collide:()=>false};
const wall={...flat,collide(p,r) {
  if (p.z>=r) return false;
  p.z=r;
  return true;
}};
const cityWith=(...cars)=>({...flat,city:{chunkIndex:new Map()},carHulls:()=>cars,collide:CityWorld.prototype.collide});
const rates=[20,30,60,120];
const speed=c=>Math.hypot(c.speed,c._lat??0);
const energy=c=>kindOf(c.kind).mass*.5*(speed(c)**2+1.15*.45*.55*(.6*c.len)**2*(c.yaw??0)**2);
const close=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
function fleet(t) {
  const cars=new Vehicles(new Scene());
  t.after(()=>{ for (const c of [...cars.cars]) cars.remove(c); });
  return (v=0,z=2.8,h=0,x=0,kind='octavia')=>{
    const car=cars.add(kind,x,z,h,0x842122,0);
    car.speed=v;
    car.ignition='running';
    return car;
  };
}

test('parking, bumper pressure and driving parallel leave the engine and wheels intact',t=>{
  const add=fleet(t);
  for (const hz of rates) {
    const park=add(6/3.6), slide=add(30,1.31,Math.PI/2);
    for(let i=0;i<3*hz;i++) {
      driveStep(park,i<hz/2 ? coast : {gas:1},1/hz,wall);
      driveStep(slide,coast,1/hz,wall);
    }
    for (const c of [park,slide]) {
      assert.equal(c.damage??0,0);
      assert.equal(c.crush,undefined);
      assert.ok(!c.flatTyres);
      assert.equal(ignitionStep(c,3000),undefined);
    }
    assert.ok(speed(park)<.01 && speed(slide)>15);
  }
});

test('same 72 km/h approach, normal work separates scrapes from head-on crashes across frame rates',t=>{
  const add=fleet(t);
  for (const degrees of [5,25,90]) {
    const damage=[];
    for (const hz of rates) {
      const c=add(20,degrees===90 ? 2.8 : 1.6,(90-degrees)*Math.PI/180);
      let peak=0;
      for (let i=0;i<hz;i++) {
        const before=energy(c);
        driveStep(c,coast,1/hz,wall);
        assert.ok(energy(c)<=before+.001,'a passive wall added energy');
        peak=Math.max(peak,c.impactV);
      }
      assert.ok(peak>1);
      damage.push(c.damage??0);
      if (degrees===90) {
        assert.ok(c.damage>.5 && c.damage<.6 && c.crush.power>.35);
        assert.equal(c.brokenLamps,3);
        assert.equal(c.flatTyres,3);
      } else {
        assert.ok((c.damage??0)<(degrees===5 ? .002 : .06));
        assert.ok(!c.flatTyres && !c.crush?.power);
        assert.ok(speed(c)>10);
      }
    }
    assert.ok(Math.max(...damage)-Math.min(...damage)<.006,String(damage));
  }
});

test('overlapping wall sections cannot repeatedly crush the same panel under sustained load',t=>{
  const add=fleet(t), c=add(10,2.65);
  const position=()=>c.mesh.userData.carState.body.geometry.attributes.position;
  driveStep(c,coast,1/60,wall);
  const initial={damage:c.damage,power:c.crush.power,bent:c.crush.bent.slice(),vertices:position().array.slice()};
  // Impose the same closing velocity at successive solver passes, as a
  // second body pushing into a wall can do. Include one short seam.
  for(let i=0;i<120;i++) {
    c.speed=10;
    driveStep(c,coast,1/60,i===60?flat:wall);
    if(i===60) c.z=2.645;
  }
  close(c.damage,initial.damage);
  close(c.crush.power,initial.power);
  assert.deepEqual(c.crush.bent,initial.bent);
  assert.deepEqual(position().array,initial.vertices);
  c.speed=15;
  driveStep(c,coast,1/60,wall);
  const direct=add(15,2.65);
  driveStep(direct,coast,1/60,wall);
  close(c.damage,direct.damage);
  close(c.crush.power,direct.crush.power);
  assert.equal(c.flatTyres,direct.flatTyres);
});

test('backing clear rearms the wall, repeated hard crashes stop the engine and repair resets contact',t=>{
  const add=fleet(t), c=add(20);
  driveStep(c,coast,1/60,wall);
  const first=c.damage;
  assert.ok(first>0 && first<1);
  assert.equal(ignitionStep(c,0),undefined);
  for (let i=0;i<10;i++) driveStep(c,{gas:-1},1/60,wall);
  assert.ok(c.z>2.95);
  c.speed=20;
  for (let i=0;i<10 && c.damage===first;i++) driveStep(c,coast,1/60,wall);
  assert.ok(c.damage>=1 && c.crush.power>.7);
  assert.equal(ignitionStep(c,500),'stop');
  assert.equal(turnKey(c,600),false);
  c.speed=0;
  driveStep(c,{gas:1},1/20,flat);
  assert.equal(speed(c),0);
  straighten(c);
  assert.equal(turnKey(c,700),true);
  c.speed=20;
  driveStep(c,coast,1/60,wall);
  close(c.damage,first,.005);
});

test('a moving neighbour cannot also act as masonry in CityWorld, even on duplicate lists',t=>{
  const add=fleet(t);
  for (const hz of rates) {
    const c=add(20), b=add(20,-1.92,0,.65), w=cityWith(c,b);
    for(let i=0;i<hz*.2;i++) {
      b.z-=b.speed/hz;
      driveStep(c,coast,1/hz,w,[c,b,b]);
      assert.equal(c.impactWith,null);
      assert.ok(!c.damage && !b.damage && !c.crush && !b.crush);
    }
    assert.ok(speed(c)>19);
    // Hull-only obstacles and pedestrians still use CityWorld.
    assert.equal(w.collide({x:b.x,z:b.z-1.6},.5,{y:0}),true);
  }
});

test('relative velocity includes both cars sliding and spinning at the contact point',t=>{
  const add=fleet(t);
  for (const yaw of [0,2]) {
    const a=add(12,0,0), b=add(12,0,0,1.82);
    a._lat=b._lat=5;
    a.yaw=b.yaw=yaw;
    driveStep(a,coast,1/120,cityWith(b),[b]);
    assert.ok(!a.damage && !b.damage);
  }
  // The target's rear axle swings toward a stationary nose.
  const a=add(0,0,0), b=add(0,-3.24,Math.PI/2,-1.25);
  b.yaw=-3;
  driveStep(a,coast,1/120,flat,[b]);
  assert.ok(a.impactV>3 && a.impactV<4);
});

test('one T-bone shares momentum once, including the traffic body and the next traffic tick',t=>{
  const add=fleet(t);
  for(const hz of rates) {
    const a=add(15), b=add(0,-2.2,Math.PI/2);
    const body={...b,yaw:0,_lat:0};
    b.ai={body,rx:b.x,rz:b.z,rh:b.heading,rv:b.speed,sx:b.x,sz:b.z,px:b.x,pz:b.z};
    const w=cityWith(b);
    let debris=0;
    w.crashDebris=()=>debris++;
    for(let i=0;i<hz && !a.impactV;i++) driveStep(a,coast,1/hz,w,[b,b]);
    assert.equal(a.impactWith,'car');
    assert.ok(a.damage>.055 && a.damage<.08);
    close(a.damage,b.damage);
    assert.ok(body._lat>7);
    const initial=body._lat;
    const traffic={cars:[b],_pvx:0,_pvz:-15};
    Traffic.prototype._absorbHits.call(traffic,a);
    close(body._lat,initial);
    assert.ok(energy(a)+energy(body)<.6*kindOf(a.kind).mass*.5*15**2);
    assert.equal(debris,1);
  }
});

test('lamps, glass and tyres do not add a second bill, including on shared part restoration',t=>{
  const add=fleet(t), c=add(20), bare={...add(20),mesh:null}, copy=add();
  for(const a of [c,bare]) driveStep(a,coast,1/60,wall);
  assert.ok(c.flatTyres && c.brokenLamps && c.panes);
  close(c.damage,bare.damage);
  for(let i=0;i<5;i++) restoreParts(copy,c);
  close(copy.damage,c.damage);
  assert.equal(copy.flats.count,2);
  assert.equal(copy.brokenLamps,3);
});

test('lamp masts only yield to approaching motion and absorb more energy from faster blows',async t=>{
  const {Poles}=await import('../js/poles.js');
  const add=fleet(t);
  function hit(v,x,z) {
    const car=add(v,0);
    const poles=new Poles();
    poles.register('test',[[x,z,0]]);
    let fell=0;
    poles.fell=p=>{ fell++; poles.unregister(p.key); };
    const before=energy(car);
    driveStep(car,coast,1/120,{...flat,poles});
    assert.ok(energy(car)<=before);
    return {damage:car.damage??0,fell};
  }
  assert.deepEqual(hit(24,1.42,-2),{damage:0,fell:0});
  assert.deepEqual(hit(-7,0,-2.62),{damage:0,fell:0});
  const slow=hit(5,0,-2.79), fast=hit(16,0,-2.79);
  assert.equal(slow.fell,1);
  assert.equal(fast.fell,1);
  assert.ok(fast.damage>slow.damage*4 && fast.damage<.15);
});

test('a hard broadside at zero forward speed counts, a separating pair has no impulse',t=>{
  const add=fleet(t), c=add(0,1.34,Math.PI/2);
  c._lat=13;
  driveStep(c,coast,1/120,wall);
  assert.ok(c.impactV>12 && c.damage>.15);
  assert.ok(!c.crush.power && !c.brokenLamps);
  const a=add(5), b=add(18,-1.7);
  driveStep(a,coast,1/120,cityWith(b),[b]);
  assert.ok(!a.impactV && !a.damage && !b.damage && !b._rammedT);
  assert.ok(speed(a)<=5 && speed(b)===18);
});

test('in a head-on both cars lose energy and the lighter one absorbs a larger share',t=>{
  const add=fleet(t), a=add(18,3,0,0,'fabia'), b=add(12,-2.75,Math.PI,0,'van');
  const w=cityWith(b);
  const initial=energy(a)+energy(b);
  for (let i=0;i<20 && !a.impactV;i++) {
    b.z+=b.speed/60;
    driveStep(a,coast,1/60,w,[b]);
  }
  assert.equal(a.impactWith,'car');
  assert.ok(a.impactV>29 && energy(a)+energy(b)<initial);
  assert.ok(a.damage>b.damage && b.damage>0);
});

test('a parked car cannot store a shove and launch when its next driver gets in',()=>{
  const cars=new Vehicles(new Scene());
  const a=cars.add('octavia',0,0,0,0x111111,0);
  const b=cars.add('octavia',.45,-4.76,0,0x444444,0);
  a.speed=15;
  driveStep(a,coast,1/60,cityWith(b),[b]);
  assert.ok(speed(b)>1 && b.damage>0);
  const damage=b.damage;
  cars.remove(a);
  for (let i=0;i<60;i++) cars.update(1/60);
  const {x,z,heading}=b;
  b.ignition='off';
  driveStep(b,coast,1/60,flat);
  assert.equal(speed(b),0);
  assert.deepEqual([b.x,b.z,b.heading,b.damage],[x,z,heading,damage]);
  cars.remove(b);
});

test('replaying the same shared condition and part masks does not multiply crash damage',async t=>{
  const {RoomChanges}=await import('../js/room-changes.js');
  const {RoomCars}=await import('../js/room-cars.js');
  const add=fleet(t), c=add(20), copy=add();
  c.parkIdx=copy.parkIdx=1;
  driveStep(c,coast,1/60,wall);
  function room(uid,car) {
    const changes=new RoomChanges({uid,net:{sendEvent(){}}});
    const cars=new RoomCars(changes,{game:{},player:{pos:{x:0,z:0}},parked:[car],
      traffic:{cars:[]},ghosts:{proxies:()=>[]}});
    return {changes,cars};
  }
  const host=room('host',c), peer=room('peer',copy);
  host.cars.damage(c);
  const row=host.changes.rows.get('parts|p:1');
  for(let n=1;n<6;n++) {
    const update=structuredClone(row);
    update[2]=n;
    peer.changes.accept(update);
    peer.cars.tick(1);
    peer.cars.damage(copy);
  }
  close(copy.damage,c.damage,.00051);
  assert.equal(copy.flats.count,2);
  assert.equal(copy.brokenLamps,3);
  assert.equal(copy.ignition,'running');
});

test('a real gap and a different obstacle both count immediately, without a global cooldown',t=>{
  const add=fleet(t), c=add(10,2.7);
  driveStep(c,coast,1/60,wall);
  const first=c.damage;
  assert.ok(first>.1);
  // One free sample 20 cm clear followed by a second, weaker approach.
  c.z=2.85;
  driveStep(c,coast,1/120,wall);
  c.z=2.7;
  c.speed=7;
  driveStep(c,coast,1/60,wall);
  assert.ok(c.damage>first && c.damage<first*2);
  const before=c.damage;
  const other=add(11,c.z-4.65,Math.PI);
  c.speed=0;
  driveStep(c,coast,1/120,cityWith(other),[other]);
  assert.ok(c.damage>before && other.damage>0);
});
