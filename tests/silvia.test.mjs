import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { SILVIA_PEARL, FINISH, unpackLook } from '../js/carlook.js';
import { fuelTypeOf, tankOf } from '../js/fuel.js';
import { engineKind } from '../js/enginekinds.js';
import { CarVoices } from '../js/carvoices.js';
import { CarMixer } from '../public/worklets/carmixer.js';
import { SHOW_CARS } from '../js/stores/showlayout.js';
import { showroomOffer } from '../js/prices.js';
import { isLocked } from '../js/carlocks.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { Scene }=await import('three');
const { CAR_KINDS, kindOf, normalizeKind, carLabel, Vehicles, setCarLod, driveStep }=await import('../js/vehicles.js');
const { spawnKinds }=await import('../js/spawn-space.js');
const { placeVehicle }=await import('../js/spawn-life.js');
const { doorSpec, setDoor }=await import('../js/cardoor.js');
const kind='silvia', K=kindOf(kind);
const world={surfaceY:()=>({y:0,road:true}),collide:()=>false};

test('S15 is a selectable, unlocked, pearl coupe outside the street pools',t=>{
  assert.equal(normalizeKind(kind),kind);
  assert.equal(spawnKinds.filter(k=>k===kind).length,1);
  assert.ok(!CAR_KINDS.includes(kind));
  assert.equal(showroomOffer(kind).name,carLabel(kind));
  assert.equal(SHOW_CARS[kind].color,SILVIA_PEARL);
  const vehicles=new Vehicles(new Scene());
  const c=placeVehicle({vehicles,parked:[],solo:new Set()},{kind,x:0,z:0,heading:0});
  t.after(()=>vehicles.remove(c));
  assert.equal(isLocked(c),false);
  assert.equal(c.color,SILVIA_PEARL);
  assert.equal(unpackLook(c.look).finish,FINISH.GLOSS);
  assert.deepEqual([K.driveRear,K.thrust??0,tankOf(kind),fuelTypeOf(kind)],[1,0,65,'benzin']);
  assert.deepEqual(c.wheels.map(w=>w.position.z),[-K.axle,-K.axle,K.axle,K.axle]);
  assert.ok(doorSpec(kind).zB-doorSpec(kind).zF>1);
  assert.ok(setDoor(c,0,1));
  assert.ok(setDoor(c,0,0));
  const {carState:s,indicator}=c.mesh.userData;
  for (const far of [false,true]) {
    setCarLod(c.mesh,far);
    const g=(far?s.far:s.body).geometry;
    assert.ok(g.index.count/3 < (far?1900:10000));
    for (const a of Object.values(g.attributes)) assert.ok(a.array.every(Number.isFinite));
    const types=new Set(g.userData.shotParts.map(p=>p[2]));
    for (const part of ['head','tail','glass']) assert.ok(types.has(part),part);
    const signals=far?indicator.far:indicator.near;
    signals.computeBoundingBox();
    assert.ok(signals.boundingBox.min.z < -1.7 && signals.boundingBox.max.z > 1.7);
  }
});

test('S15 links opposite powered slides in second and recovers on lift',t=>{
  const {len,wid}=K, car={kind,len,wid,x:0,y:0,z:0,heading:0,steer:0,speed:0,ignition:'running'};
  const voice=engineKind(kind);
  assert.deepEqual([voice.eng.cyl,voice.box.kph.length,voice.vmax,voice.accel],[4,6,K.vmax,K.accel]);
  const mixer=new CarMixer(48000), audio=new CarVoices(msg=>mixer.message(msg));
  audio.playerStart(kind);
  const dt=1/60,L=new Float32Array(128),R=new Float32Array(128);
  const slides=[[],[]];
  let valve=0, peak=0;
  // Wait for the tail to cross through neutral under sustained opposite lock.
  for (let i=0;i<1020;i++) {
    const gas=i<840?1:0, brake=i>=168 && i<182, steer=i<168?0:i<450?1:i<840?-1:0;
    driveStep(car,{gas,steer,brake},dt,world);
    const lever=car._drift ? car._hbPrev : brake;
    audio.frame(dt,{speed:Math.abs(car.speed),throttle:car.driveLoad,slip:car.slip01,
      brake:lever ? .5 : 0,driftPower:gas ? car.driftPower : 0},0,[],null);
    const {gear,rpm,cut}=audio.player;
    for (let j=0;j<800;j+=128) {
      L.fill(0); R.fill(0);
      mixer.process(L,R,Math.min(128,800-j));
      for (const sample of L) peak=Math.max(peak,Math.abs(sample));
    }
    const angle=-Math.atan2(car._lat,car.speed)*180/Math.PI;
    if (i>=260 && i<840) {
      assert.equal(gear,1);
      if ((i>=300 && i<450) || i>=660) {
        assert.ok(angle*steer>60 && angle*steer<70);
        assert.ok(car.steer*steer<-.7);
        assert.ok(car.vGround>20 && car.driveLoad>0);
        slides[steer>0?0:1].push({rpm,cut});
      }
    }
    if (i>=840 && i<860) valve=Math.max(valve,mixer.voices[0].eng.bovE);
  }
  for(const rows of slides) {
    const rpm=rows.map(f=>f.rpm), cuts=rows.filter((f,i)=>f.cut && !rows[i-1]?.cut).length;
    t.diagnostic('rpm '+Math.round(Math.min(...rpm))+'..'+Math.round(Math.max(...rpm))+', pulses '+cuts);
    assert.ok(Math.min(...rpm)>6900 && Math.max(...rpm)-Math.min(...rpm)>500);
    assert.ok(cuts>12 && cuts<36);
  }
  assert.ok(peak>.1 && peak<1);
  assert.ok(Math.abs(car._lat)<.1 && Math.abs(car.steer)<.01 && car.driftPower===0);
  assert.ok(audio.player.rpm<4000);
  assert.ok(valve>.35,'no turbo pressure release after the second slide: '+valve);
});
