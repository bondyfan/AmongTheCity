import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { fill, tankOf } from '../js/fuel.js';
import { classicReadings, gaugeDrive } from '../js/classic-gauges.js';
import { engineKind } from '../js/enginekinds.js';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE=await import('three');
const { attachCabin, detachCabin, cabinSpec, eyeAnchor, kindOf, Vehicles, driveStep }=await import('../js/vehicles.js');
const { seat }=await import('../js/driver-optics.js');
const { pineSwing }=await import('../js/cabin-mirror.js');
const { spawnKinds }=await import('../js/spawn-space.js');
const { makeInstruments }=await import('../js/instruments.js');
const { buildDashboard }=await import('../js/dashboard.js');
const { fitPhone }=await import('../js/phone-holder.js');
const { ratchetSamples }=await import('../js/driver-pose/phone-ratchet.js');

test('the phone faces the driver and clears the wheel and radio on both sides',()=>{
  for(const kind of ['golf4','fabia','miniHatch','short4x4']) {
    const s=cabinSpec(kind), side=kind==='golf4'||kind==='fabia' ? -1 : 1;
    const eye=new THREE.Vector3(side*s.seatX,s.eyeY,s.seatZ);
    const dash=buildDashboard(s,2,eye.x);
    const fascia=new THREE.Mesh(dash.fascia), wheel=new THREE.Mesh(dash.steering);
    wheel.position.set(eye.x,s.wheelY,s.wheelZ);
    wheel.rotation.x=-s.rake;
    wheel.updateMatrixWorld();
    const {position,uv}=dash.instruments.attributes;
    const root=new THREE.Group(), mount=fitPhone(root,dash.phone);
    mount.update(null,true);
    root.updateMatrixWorld(true);
    const screen=dash.phone.display.attributes;
    assert.ok(uv.getX(5)<screen.uv.getX(0),'radio and map use different atlas regions');
    const at=i=>i<8 ? new THREE.Vector3().fromBufferAttribute(position,i)
      : new THREE.Vector3().fromBufferAttribute(screen.position,i-8).applyMatrix4(mount.phone.matrixWorld);
    const centre=at(8).lerp(at(11),.5);
    const normal=at(9).sub(at(8)).cross(at(10).sub(at(8))).normalize();
    assert.ok(normal.dot(eye.clone().sub(centre).normalize())>.96,kind);
    assert.ok(at(8).distanceTo(at(10))/at(8).distanceTo(at(9))>2);
    const ray=new THREE.Raycaster();
    for(const i of [4,8]) for(const u of [.06,.5,.94]) for(const v of [.06,.5,.94]) {
      const target=at(i).lerp(at(i+1),u).lerp(at(i+2).lerp(at(i+3),u),v);
      ray.far=target.distanceTo(eye)-.0001;
      ray.set(eye,target.sub(eye).normalize());
      assert.equal(ray.intersectObjects([fascia,wheel,root]).length,0,[kind,i,u,v].join(' '));
    }
  }
});

test('the fast ratchet ends with a heavier latch and a quiet tail',()=>{
  const rate=48000, samples=ratchetSamples(rate);
  const peak=(lo,hi)=>Math.max(...samples.slice(lo*rate,hi*rate).map(Math.abs));
  assert.ok(peak(0,1)<1 && peak(.34,1)<.001);
  assert.ok(peak(.26,.30)>peak(0,.25));
  for(const start of [0,.036,.067,.094,.118,.140,.161,.182,.205,.231])
    assert.ok(peak(start,start+.003)>.1);
});

test('a turn stays on the live phone map while the Golf radio follows its station',t=>{
  const labels=[], images=[];
  const context=document.createElement('canvas').getContext('2d');
  const g=new Proxy(context,{get:(obj,key)=>key==='fillText' ? (label,x)=>labels.push([label,x]) :
    key==='drawImage' ? image=>images.push(image) : obj[key]});
  const create=document.createElement;
  t.mock.method(document,'createElement',()=>({...create('canvas'),getContext:()=>g}));
  const car={kind:'golf4',speed:0,ignition:'running'};
  const radio={station:{name:'Evropa 2'},volume:60};
  let chart;
  const radar={waypoint:{},nav:{nextTurn:{dir:'left',dist:86}},
    drawDashboard(target,vehicle){assert.equal(vehicle,car); chart=target; return true;}};
  const panel=makeInstruments(new THREE.BufferGeometry(),car);
  t.after(()=>panel.dispose());
  const draw=(receiver=radio)=>{
    labels.length=images.length=0;
    panel.update(.12,null,radar,'Třída Míru',.5,0,receiver);
    assert.ok(chart.height===2*chart.width && images.includes(chart));
  };
  draw();
  assert.ok(labels.some(([label,x])=>label==='Evropa 2' && x>512));
  assert.ok(labels.some(([label])=>label==='60%'));
  assert.ok(labels.some(([label,x])=>label==='86 m' && x<110));
  assert.ok(!labels.some(([label])=>/↰|↱/.test(label)));
  radar.waypoint=null;
  radio.station.name='Fajn rádio';
  draw();
  assert.ok(labels.some(([label])=>label==='Fajn rádio'));
  assert.ok(!labels.some(([label])=>label==='86 m'));
  car.ignition='off';
  draw();
  assert.ok(labels.some(([label])=>label==='Fajn rádio'));
  draw(null);
  assert.ok(!labels.some(([label])=>label==='Fajn rádio'));
});

test('Golf can be selected, accelerated, steered and braked on its own chassis',()=>{
  assert.ok(spawnKinds.includes('golf4'));
  const {len,wid,axle,vmax}=kindOf('golf4');
  assert.deepEqual([len,wid,axle],[4.15,1.74,1.256]);
  assert.equal(engineKind('golf4').vmax,vmax);
  assert.equal(engineKind('golf4').box.kph.length,5);
  const c={kind:'golf4',len,wid,x:0,y:0,z:0,heading:0,steer:0,speed:0};
  const world={surfaceY:()=>({y:0,road:true}),collide:()=>false};
  const go=(frames,ctl)=>{for(let i=0;i<frames;i++)driveStep(c,ctl,1/60,world)};
  go(180,{gas:1});
  assert.ok(c.speed>9 && c.z < -12);
  go(60,{gas:.2,steer:.3});
  assert.ok(Math.abs(c.heading)>.03 && Math.abs(c.x)>.05);
  for(let i=0;i<240 && c.speed>0;i++) go(1,{gas:-1});
  assert.equal(c.speed,0);
});

test('needles read ground speed, drivetrain, ignition, tank and health',()=>{
  const car={kind:'golf4',speed:22,vGround:25,damage:.35,ignition:'running'};
  assert.equal(tankOf('golf4'),55);
  fill(car,Infinity);
  assert.deepEqual(classicReadings(car,{rpm:4321}),{kph:90,rpm:4321,tank:1,condition:.65});
  const drive=gaugeDrive(car);
  assert.ok(drive(null,1/60).rpm>1800);
  assert.equal(drive({rpm:3040},1/60).rpm,3040);
  car._fuel=11;
  assert.equal(classicReadings(car).tank,.2);
  car.ignition='off';
  assert.equal(classicReadings(car,{rpm:4321}).rpm,0);
  car.ignition='cranking';
  assert.equal(classicReadings(car).rpm,225);
});

test('scent card responds to the direction of acceleration, corners, bumps and settles',()=>{
  for(const hz of [15,60,144]){
    const step=pineSwing(), dt=1/hz;
    const c={x:0,z:0,y:0,speed:5,yaw:0};
    const run=(seconds,accel=0)=>{
      let a;
      for(let i=0;i<hz*seconds;i++) {
        c.speed+=accel*dt;
        a=step(c,dt);
      }
      return a;
    };
    step(c,dt);
    assert.ok(run(.33,4).pitch<-.23);
    assert.ok(run(.33,-6).pitch>.26);
    c.yaw=1.1;
    assert.ok(run(.4).roll>.25);
    c.yaw=-1.1;
    assert.ok(run(.4).roll<-.25);
    c.yaw=0;
    const settled={...run(4)};
    c.y=.045;
    const bump=step(c,dt);
    assert.ok(Math.abs(bump.roll-settled.roll)>.0001 && Math.abs(bump.twist-settled.twist)>.0001);
    assert.ok(Object.values(run(4)).every(v=>Math.abs(v)<.003));
    const neutral={pitch:0,roll:0,twist:0};
    c.yaw=2; run(1); c.x=1100;
    assert.deepEqual(step(c,dt),neutral);
    run(.3);
    assert.deepEqual(step(c,10),neutral);
    c.yaw=NaN;
    assert.deepEqual(step(c,NaN),neutral);
    assert.ok(Object.values(step(c,dt)).every(Number.isFinite));
  }
});

test('the driver can see the centre and numbered arc of both big dials',()=>{
  const fleet=new Vehicles(new THREE.Scene());
  for(const kind of ['golf4','fabia','miniHatch','short4x4']){
    const c=fleet.add(kind,0,0,0,0x384f79);
    const root=attachCabin(c);
    root.updateMatrixWorld(true);
    const eye=eyeAnchor(c), origin=new THREE.Vector3(eye.x,eye.y,eye.z);
    const panel=root.userData.panel.mesh, pos=panel.geometry.attributes.position;
    const at=i=>new THREE.Vector3().fromBufferAttribute(pos,i);
    for(const x of [174,338]) for(let i=0;i<=12;i++){
      const a=i/12*Math.PI*2, r=i===12 ? 0 : 52;
      const u=(x+r*Math.cos(a))/512, v=(110+r*Math.sin(a))/224;
      const target=at(2).lerp(at(3),u).lerp(at(0).lerp(at(1),u),v);
      const ray=new THREE.Raycaster(origin,target.sub(origin).normalize());
      assert.ok(ray.intersectObject(root)[0]?.object===panel,kind+' dial '+x+' sample '+i);
    }
    detachCabin(c);
    fleet.remove(c);
  }
});

test('mirror and 3D pendant are in the windscreen, remain attached, and release with the seat',()=>{
  const fleet=new Vehicles(new THREE.Scene());
  try {
    for(const kind of ['golf4','fabia','miniHatch','short4x4','tesla']){
      const c=fleet.add(kind,0,0,0,0x243456);
      const root=attachCabin(c);
      seat(c,.016);
      const tree=root.getObjectByName('Hanging pine');
      if(kind==='tesla') {assert.ok(!tree); continue}
      const lens=root.getObjectByName('Driver lens 0');
      assert.ok(lens && tree,kind);
      assert.equal(tree.parent,lens.parent);
      assert.ok(tree.material.vertexColors && tree.material.roughness > .9);
      const ink=tree.geometry.getAttribute('color');
      const lit=new Set();
      for(let j=0;j<ink.count;j++) {
        if(ink.getX(j)>.9 && ink.getY(j)>.4) lit.add(Math.sign(tree.geometry.attributes.position.getZ(j)));
      }
      assert.ok(lit.has(1) && lit.has(-1),'highlights on both sides of the card');
      tree.geometry.computeBoundingBox();
      const size=tree.geometry.boundingBox.getSize(new THREE.Vector3());
      assert.ok(size.x>.04 && size.y>.08 && size.z>.003);
      const eye=eyeAnchor(c), camera=new THREE.PerspectiveCamera(68,1.65,.05,30);
      camera.position.set(eye.x,eye.y,eye.z);
      camera.rotation.x=-.126;
      camera.updateMatrixWorld();
      const centre=tree.localToWorld(new THREE.Vector3(0,-.071,0)).project(camera);
      assert.ok(centre.x>.22 && centre.x<.97 && Math.abs(centre.y)<.9,kind+' '+centre.toArray());
      let disposed=0;
      lens.geometry.addEventListener('dispose',()=>disposed++);
      seat(c,.03);
      assert.equal(tree,root.getObjectByName('Hanging pine'));
      detachCabin(c);
      assert.equal(disposed,1);
      assert.ok(!root.getObjectByName('Interior mirror'));
      fleet.remove(c);
    }
  } finally {seat(null)}
});
