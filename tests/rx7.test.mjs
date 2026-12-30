import {test} from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {CarVoices} from '../js/carvoices.js';
import {seatsOf} from '../js/netride.js';
import {fuelTypeOf,tankOf} from '../js/fuel.js';
import {RX7_WINE} from '../js/carlook.js';
import {SHOW_CARS} from '../js/stores/showlayout.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene} = await import('three');
const {CAR_KINDS,Vehicles,cabinSpec,normalizeKind,driveStep,kindOf} = await import('../js/vehicles.js');
const {spawnKinds}=await import('../js/spawn-space.js');
const {paintFinish}=await import('../js/carbodymat.js');
const {setDoor}=await import('../js/cardoor.js');

test('FD is a two-seat showroom and spawn model with folding lamps, off the traffic roster',t=>{
  const fleet=new Vehicles(new Scene());
  const c=fleet.add('rx7',0,0,0);
  t.after(()=>fleet.remove(c));
  assert.equal(normalizeKind(c.kind),'rx7');
  assert.ok(!CAR_KINDS.includes(c.kind));
  assert.ok(spawnKinds.includes(c.kind));
  assert.equal(c.color,RX7_WINE);
  assert.equal(SHOW_CARS.rx7.color,c.color);
  assert.ok(paintFinish(c.color).metalness>0);
  assert.equal(seatsOf(c.kind),2);
  assert.equal(cabinSpec(c.kind).nSeats,2);
  assert.equal(fuelTypeOf(c.kind),'benzin');
  assert.equal(tankOf(c.kind),76);
  const K=kindOf(c.kind);
  assert.equal(K.driveRear,1);
  assert.ok(!K.thrust);
  assert.equal(c.wheels.length,4);
  const state=c.mesh.userData.carState;
  const pod=state.rx7Lights;
  const {indicator}=c.mesh.userData;
  for(const geo of [indicator.near,indicator.far]) {
    geo.computeBoundingBox();
    const {min,max}=geo.boundingBox;
    assert.ok(min.x>.2 && min.z < -1.9 && max.z > 1.9);
  }
  for (const mesh of [state.body,state.far,pod,...c.wheels]) {
    const pos=mesh.geometry.attributes.position;
    assert.ok(pos.count>100 && pos.array.every(Number.isFinite));
  }
  for(let i=0;i<30;i++) fleet.update(1/60);
  assert.equal(pod.rotation.x,0);
  c.speed=5;
  fleet.update(1/60);
  assert.ok(pod.rotation.x>0 && pod.rotation.x<.1);
  for(let i=0;i<30;i++) fleet.update(1/60);
  assert.ok(pod.rotation.x>.5);
  assert.equal(pod.material,state.body.material);
  assert.ok(setDoor(c,0,.7));
  setDoor(c,0,0);
});

test('driveStep and the sound engine keep second through two powered slides, then unwind',()=>{
  const world={collide:()=>false,surfaceY:()=>({y:0,road:true})};
  const {len,wid}=kindOf('rx7');
  const car={kind:'rx7',len,wid,speed:0,steer:0,x:0,z:0,y:0,heading:0,offroad:0};
  const voices=new CarVoices(()=>{});
  voices.playerStart(car.kind);
  let cuts=0,live=0;
  for(let i=0;i<11*60;i++) {
    const t=i/60;
    const ctl={gas:t<9.5?1:0,steer:t<2.75||t>=9.5?0:t<6.45?1:-1,brake:t>=2.75&&t<9.5};
    driveStep(car,ctl,1/60,world);
    voices.frame(1/60,{speed:car.speed,slip:car.slip01,throttle:car.driveLoad,
      driftPower:ctl.gas?car.driftPower:0},0,[],null);
    const d=voices.player;
    const angle=-Math.atan2(car._lat,car.speed)*180/Math.PI;
    if(t>3.9 && t<9.5) {
      assert.equal(d.gear,1);
      assert.ok(d.rpm>7400 && d.rpm<9150);
      if (d.cut) cuts++; else live++;
      if(t<6.45 || t>8) {
        assert.ok(Math.abs(angle)>60 && Math.abs(angle)<76);
        assert.ok(car.steer*angle<0);
        assert.equal(Math.sign(angle),Math.sign(ctl.steer));
      }
    }
    if (t>10.9) assert.ok(Math.abs(angle)<2 && !d.cut && d.rpm<4900);
  }
  assert.ok(cuts>50 && live>50);
});
