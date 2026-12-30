import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { makeCourse, LapClock, SITE, GATE, LIMIT, START, WIDTH, inBounds, clearForCircuit, grade } from '../js/test-drive/course.js';
import { sitePlan } from '../js/test-drive/site.js';
import * as wanted from '../js/wanted.js';
import { setPlayRules } from '../js/playrules.js';
import { applyRoomRules } from '../js/premium/rooms/environment.js';
import { tierFor } from '../js/policetune.js';
import { sanitize } from '../js/savegame.js';
import { PRICE } from '../js/prices.js';
import { _setRegionForTest } from '../js/regions.js';
import * as wallet from '../js/wallet.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Garage } = await import('../js/garage.js');
const { driveStep, kindOf } = await import('../js/vehicles.js');
const course=makeCourse();
const centre=(s,d=0)=>course.point(s,d);
function lap(clock,a,b,off=0) {
  for(let i=a;i<b;i+=2) {
    const {x,z}=centre(i,off);
    clock.step(.05,x,z);
  }
}

test('entire 3.7 km deck is graded, clear, ordered and resolves all four wheel paths',()=>{
  const plan=sitePlan();
  assert.ok(course.length>3690 && course.length<3700);
  let min=Infinity,max=0;
  for(let s=0;s<course.length;s+=2) {
    const p=centre(s),q=centre(s+2),y=grade(p.x,p.z);
    assert.ok(Math.abs(grade(q.x,q.z)-y)<.2,'drivable slope');
    min=Math.min(min,y);max=Math.max(max,y);
    for(const n of [-WIDTH+.4,0,WIDTH-.4]) {
      const t=centre(s,n),o={x:t.x+SITE.x,z:t.z+SITE.z};
      assert.equal(plan.collide(o,.48,{y}),false,'clear at '+s);
      assert.equal(plan.contact(o.x,o.z,{},{}).road,true);
      assert.equal(inBounds(o.x,o.z),true);
      assert.equal(clearForCircuit(o.x,o.z),true);
      assert.ok(Math.abs(course.project(t.x,t.z).distance-Math.abs(n))<.04);
    }
  }
  assert.ok(max-min>9);
  assert.ok(plan.collide({x:SITE.x+LIMIT.x-.25,z:SITE.z},.5));
  assert.equal(plan.collide({x:SITE.x+GATE,z:SITE.z-LIMIT.z},.5),false);
  assert.equal(inBounds(SITE.x+GATE,SITE.z-LIMIT.z-3),false);
  for(let z=249;z<429;z++) {
    const x=SITE.x+GATE;
    assert.ok(plan.covers(x,SITE.z-z));
    assert.ok(clearForCircuit(x,SITE.z-z));
    assert.ok(plan.contact(x,SITE.z-z,{},{}).road);
  }
  assert.ok(!plan.covers(SITE.x+GATE,SITE.z-431));
  assert.equal(clearForCircuit(SITE.x+LIMIT.x+8,SITE.z),false);
  assert.equal(clearForCircuit(SITE.x+GATE,SITE.z-444),false);
  for(const a of plan.rails) {
    const p={x:SITE.x+a.x+a.dz*.35,z:SITE.z+a.z-a.dx*.35};
    assert.ok(plan.collide(p,.35));
  }
});

test('lap timing requires forward travel through both sectors, rejects cuts and reverse finish',()=>{
  const c=new LapClock(course);
  lap(c,-28,course.length+5);
  assert.equal(c.lap,2);
  assert.ok(Math.abs(c.last-course.length/40)<.01);
  const best=c.best;
  lap(c,5,1700);
  lap(c,1700,1750,15);
  lap(c,1750,course.length+5);
  assert.equal(c.best,best);
  assert.equal(c.lap,3);
  assert.ok(c.valid);
  const cheat=new LapClock(course);
  lap(cheat,-28,90);
  lap(cheat,course.length-50,course.length+15);
  assert.equal(cheat.last,null);
  for(let s=14;s>=-90;s-=2) {
    const p=centre(s);
    cheat.step(.05,p.x,p.z);
  }
  assert.ok(cheat.back>80);
  assert.equal(cheat.best,null);
});

test('one continuous lap with the real Octavia steering, tyre and suspension model', t=>{
  const plan=sitePlan(),clock=new LapClock(course);
  const world={surfaceY:(x,z,y,t)=>plan.contact(x,z,t,{}),circuit:plan,collide:plan.collide};
  const {len,wid}=kindOf('octavia');
  const car={kind:'octavia',...START,speed:0,yaw:0,steer:0,len,wid,damage:0,offroad:0,ignition:'running'};
  let worst=0;
  for(let i=0;i<8000 && !clock.best;i++) {
    const x=car.x-SITE.x,z=car.z-SITE.z,p=course.project(x,z);
    assert.ok(p.distance<WIDTH,'track departure at '+p.s);
    worst=Math.max(worst,p.distance);
    const target=course.point(p.s+14);
    const right=(target.x-x)*Math.cos(car.heading)-(target.z-z)*Math.sin(car.heading);
    driveStep(car,{gas:Math.max(0,Math.min(1,(16-car.speed)*.8)),steer:.13*right,brake:false},.04,world,[]);
    clock.step(.04,car.x-SITE.x,car.z-SITE.z);
    assert.equal(car.damage,0);
    assert.equal(car.air||0,0);
  }
  assert.ok(clock.best>200 && clock.best<300);
  t.diagnostic('Lap '+clock.best.toFixed(2)+' s, max deviation '+worst.toFixed(2)+' m');
});

test('every showroom model drives on real tyres without becoming a purchasable car',()=>{
  const plan=sitePlan();
  const world={surfaceY:(x,z,y,t)=>plan.contact(x,z,t,{}),circuit:plan,collide:plan.collide};
  const h={parked:[],game:{}},garage=new Garage(h);
  wallet.setMoney(100_000_000);
  for(const kind of Object.keys(PRICE.showroom)) {
    const {len,wid}=kindOf(kind);
    const c=h.game.car={kind,...START,speed:0,yaw:0,steer:0,len,wid,damage:0,offroad:0,
      ignition:'running',testDrive:'loan'};
    for(let i=0;i<100;i++)driveStep(c,{gas:1,steer:0,brake:false},.04,world,[]);
    assert.ok(c.x-START.x>10 && c.speed>4 && c.offroad===0,kind);
    c.speed=0;
    for(const mode of ['loan','stolen']) {
      c.testDrive=mode;
      assert.equal(garage.view(c).offer,null);
      assert.equal(garage.buy(c),false);
    }
    assert.equal(garage.snapshot(),null);
    assert.equal(wallet.money(),100_000_000);
  }
});

test('theft alert is six stars with no fake victims, top pursuit tier and live locator',()=>{
  wanted.reset();
  assert.equal(wanted.testDriveTheft(),true);
  assert.equal(wanted.stars(),6);
  assert.equal(wanted.victims(),0);
  assert.equal(tierFor(wanted.stars()).stars,5);
  for(let i=0;i<300;i++)wanted.update(.25,{car:{testDrive:'stolen'}});
  assert.equal(wanted.stars(),6);
  const checkpoint=sanitize({wanted:wanted.snapshot()});
  wanted.restore(checkpoint.wanted);
  assert.equal(wanted.stars(),6);
  assert.equal(wanted.victims(),0);
  for(let i=0;i<260;i++)wanted.update(.25,{});
  assert.equal(wanted.stars(),0);
  wanted.add(260,'other');
  assert.equal(wanted.stars(),4);
  wanted.reset();
});

test('police-free rooms and relaxed worlds recall the loan, briefly show six, and save no pursuit',()=>{
  for(const room of [true,false]) {
    if(room)applyRoomRules({police:false});
    else setPlayRules({mode:'single',freeroam:true,realistic:false});
    try {
      assert.equal(wanted.testDriveTheft(),false);
      assert.equal(wanted.stars(),6);
      assert.equal(wanted.snapshot().heat,0);
      for(let i=0;i<28;i++)wanted.update(.25,{});
      assert.equal(wanted.stars(),0);
    } finally { wanted.reset();setPlayRules(null);applyRoomRules(null); }
  }
});

test('repeat trips return to the same seller, flight forfeits return, no loan survives',async()=>{
  const { TestDrive }=await import('../js/test-drive/session.js');
  const { civilian }=await import('../js/theft/trade/market.js');
  const { carId }=await import('../js/room-cars.js');
  const { frac }=await import('../js/fuel.js');
  const player={pos:{x:12,z:21},heading:.6,y:211,setInCar(c){this.inCar=c;}};
  const fleet=new Set(),game={car:null};
  const world={terrain:{ready:()=>true,ensure(){}},circuit:sitePlan(),surfaceY:(x,z)=>({y:grade(x-SITE.x,z-SITE.z)})};
  const host={world,player,game,ready:()=>true,camera(){},enter(){},toast(){},repair(){},
    vehicles:{add(kind,x,z,heading,color,look) {
      const c={kind,x,z,heading,color,look,mesh:{position:{set(){}},rotation:{set(){}}}};
      fleet.add(c);
      return c;
    }},
    leave(){player.inCar=game.car=null;}, discard(car){fleet.delete(car);}
  };
  const ride=new TestDrive(host,()=>({tick(){},dispose(){}}));
  const take=async kind=>{
    assert.equal(await ride.start(kind,0x367062,7,()=>true),'');
    const c=game.car;
    assert.equal(player.inCar,c);
    assert.equal(c.kind,kind);
    assert.equal(c.look,7);
    assert.equal(frac(c),1);
    assert.equal(civilian(c),false);
    assert.equal(carId(c),undefined);
    assert.equal(c.x,START.x);
    assert.equal(fleet.size,1);
    return c;
  };
  wanted.reset();
  assert.ok(await ride.start('unknown',1,1,()=>true));
  assert.equal(fleet.size,0);
  for(const kind of Object.keys(PRICE.showroom)) {
    const c=await take(kind);
    c.z+=19;
    ride.update(.05);
    assert.equal(wanted.stars(),0);
    ride.restart();
    assert.equal(c.z,START.z);
    ride.finish();
    assert.deepEqual(player.pos,{x:12,z:21});
    assert.equal(fleet.size,0);
  }
  const car=await take('silvia');
  car.z=SITE.z-LIMIT.z-5;
  ride.update(.05);
  assert.equal(car.testDrive,'stolen');
  assert.equal(wanted.stars(),6);
  ride.finish();
  assert.equal(game.car,car);
  host.leave();ride.update(.05);
  assert.equal(fleet.size,0);
  wanted.reset();
  Object.assign(player.pos,{x:12,z:21});
  await take('octavia');
  ride.finish();
  assert.equal(fleet.size,0);
  _setRegionForTest('be-liege');
  try {
    await take('silvia');
    ride.finish();
    assert.deepEqual(player.pos,{x:12,z:21});
    const abroad=await take('roadster');
    abroad.z=SITE.z-LIMIT.z-5;
    ride.update(.05);
    assert.equal(wanted.stars(),6);
    assert.deepEqual(player.pos,{x:12,z:21});
    assert.equal(fleet.size,0);
  } finally { _setRegionForTest(null);wanted.reset(); }
});
