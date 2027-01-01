import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {CAR} from '../js/config.js';
import {carControls} from '../js/carcontrol.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene,Vector3,Quaternion}=await import('three');
const {driveStep,kindOf,Vehicles,attachCabin,detachCabin,eyeAnchor,makeCabinShell}=await import('../js/vehicles.js');
const {handwheelSteer,gripFrame}=await import('../js/driver-pose/wheel.js');
const {FirstPerson}=await import('../js/first-person/view.js');
const {setDriver}=await import('../js/cardoor.js');

const world={collide:()=>false,surfaceY:()=>({y:0,road:true})};
const degrees=angle=>angle*11*180/Math.PI;
function fixture(kind='fabia',speed=0) {
  const {len,wid}=kindOf(kind);
  return {kind,len,wid,speed,x:0,y:0,z:0,heading:0,steer:0,offroad:0,seats:[{}]};
}
function drive(car,steer,hz=60) {
  driveStep(car,{steer},1/hz,world);
  return handwheelSteer(car);
}

test('keyboard lock, reversal and release take time at 20 to 144 Hz without wrapping the big arc',()=>{
  for (const hz of [20,30,60,90,120,144]) {
    const car=fixture();
    let angle=0, peak=0, first=0, firstRack=0, reach=0, centre=0;
    for (let i=0;i<4*hz;i++) {
      const request=i<hz ? 1 : i<2.5*hz ? -1 : 0;
      const next=drive(car,request,hz);
      if (!i) { first=degrees(next);firstRack=degrees(car.steer); }
      if (i<hz && !reach && next>=.90*CAR.steerMax) reach=(i+1)/hz;
      if (i>=2.5*hz && !centre && Math.abs(next)<.01*CAR.steerMax) centre=(i+1)/hz-2.5;
      if (i===hz-1) assert.ok(Math.abs(next-CAR.steerMax)<.0005);
      if (i===2.5*hz-1) assert.ok(Math.abs(next+CAR.steerMax)<.0005);
      peak=Math.max(peak,Math.abs(degrees(next-angle)*hz));
      assert.ok(Math.abs(next)<=CAR.steerMax+.00001);
      angle=next;
    }
    console.log({hz,first,firstRack,peak,reach,centre});
    assert.ok(first>0 && first<firstRack/5);
    assert.ok(reach>=.55 && reach<=.65 && centre>.43 && centre<.79);
    assert.ok(peak<925);
    assert.equal(angle,0);
  }
});

test('a short correction does not keep winding towards full lock after release',()=>{
  for(const sign of [-1,1]) {
    const car=fixture();
    for(let i=0;i<4;i++) drive(car,sign);
    const tap=sign*degrees(handwheelSteer(car));
    assert.ok(tap>20 && tap<40);
    for(let i=0;i<60;i++) {
      const x=sign*degrees(drive(car,0));
      assert.ok(x>=0 && x<tap+8);
    }
    assert.equal(handwheelSteer(car),0);
  }
});

test('analog input, lock at speed and drift do not change road steering, braking or trajectory',()=>{
  for (const kind of ['fabia','roadster','rx7','truck']) {
    const car=fixture(kind,18), reference=fixture(kind,18);
    reference.seats=[];
    const input={keys:new Set(),touch:{active:true},moveZ:-.9};
    let drifting=false, different=false;
    for(let frame=0;frame<220;frame++) {
      input.moveX=frame<20 ? .81 : frame<48 ? 1 : frame<92 ? -.24 : .13;
      if(frame===8) input.keys.add('Space');
      if(frame===25) input.keys.clear();
      const ctl=carControls(input);
      for(const c of [car,reference]) driveStep(c,ctl,1/60,world);
      if(car._drift?.side) drifting=true;
      for(const k of ['x','z','heading','steer','speed','_lat','yaw','_serviceBrake'])
        assert.equal(car[k],reference[k],kind+' '+k);
      different ||= Math.abs(handwheelSteer(car)-car.steer)>.04;
      assert.ok(Number.isFinite(handwheelSteer(car)));
      assert.equal(handwheelSteer(reference),reference.steer);
    }
    assert.ok(different);
    if(kind==='rx7') assert.ok(drifting);
  }
});

test('the hand wheel freezes in the air and another driver inherits only the actual rack',()=>{
  const car=fixture();
  for(let i=0;i<8;i++) drive(car,1);
  const a=handwheelSteer(car);
  Object.assign(car,{air:1,y:5,_vy:2});
  for(let i=0;i<6;i++) assert.equal(drive(car,-1),a);
  car.seats[0]={};
  assert.equal(handwheelSteer(car),car.steer);
  car.steer=0;
  assert.equal(handwheelSteer(car),0);
});

test('both hands, wheel, hub and external cabin agree across camera switches and seat changes',t=>{
  for (const kind of ['fabia','picasso','roadster']) {
    const scene=new Scene(),fleet=new Vehicles(scene),view=new FirstPerson();
    const car=fleet.add(kind,0,0,0,0x264f7c);
    const player={seat:0,inCar:car,_cit:{look:{skin:0xbba888},headTop:1.77}};
    car.seats=[player];
    setDriver(car,{jacket:0x264f7c,cit:player._cit});
    t.after(()=>{detachCabin(car);fleet.remove(car);});
    let cabin=attachCabin(car).userData;
    const eye={...eyeAnchor(car),driver:true};
    const p=new Vector3(), q=new Quaternion();
    for (let i=0;i<160;i++) {
      const angle=drive(car,i<55 ? 1 : i<97 ? -1 : 0);
      fleet.update(1/60);
      const wheel=cabin.steering;
      assert.equal(wheel.rotation.z,-angle*(wheel.geometry.userData.grip.yoke ? 1.34/CAR.steerMax : 11));
      if(cabin.badge) assert.equal(cabin.badge.rotation.z,cabin.fixedHub?0:wheel.rotation.z);
      view.step(1/60,scene,null,player,car,eye,false);
      for(const {hand,side} of view.rig.arms) {
        gripFrame(wheel,side,p,q);
        assert.ok(hand.position.distanceTo(p)<1e-6);
      }
      if(i===12 || i===70) {
        detachCabin(car);
        assert.equal(makeCabinShell(car).userData.steering.rotation.z,wheel.rotation.z);
        cabin=attachCabin(car).userData;
        assert.equal(cabin.steering.rotation.z,wheel.rotation.z);
      }
    }
    drive(car,1);
    assert.notEqual(handwheelSteer(car),car.steer);
    setDriver(car,null);
    setDriver(car,{jacket:0x264f7c,cit:player._cit});
    assert.equal(handwheelSteer(car),car.steer);
  }
});
