import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
import { bindIgnition, crankTime, ignitionStep, toggleIgnition, releaseWheel } from '../js/ignition.js';
import { fill } from '../js/fuel.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group, Scene, Vector3 } = await import('three');
const { FirstPerson } = await import('../js/first-person/view.js');
const { mechanicalKey } = await import('../js/first-person/ignition.js');
const { gripFrame } = await import('../js/driver-pose/wheel.js');
const { handbrake } = await import('../js/driver-pose/handbrake.js');
const { driverHand } = await import('../js/webgpu/driver-hands.js');
const { attachCabin, detachCabin, eyeAnchor } = await import('../js/vehicles.js');

function setup(t,kind='fabia',height=1.77) {
  const view=new FirstPerson(), scene=new Scene(), motion=view.ignition;
  const car={kind,color:0x264f7c,mesh:new Group(),speed:0,ignition:'off'};
  const player={seat:0,inCar:car,_cit:{look:{skin:0xbba888},headTop:height}};
  fill(car,Infinity);
  scene.add(car.mesh);
  const cabin=attachCabin(car), eye={...eyeAnchor(car),driver:true};
  const wheel=cabin.userData.steering;
  t.after(()=>detachCabin(car));
  let time=0, taps=0;
  const input=bindIgnition({addEventListener(){}},()=>player.inCar,()=>null,
    c=>toggleIgnition(c,time),()=>taps++);
  function step(now,look=false) {
    time=now;
    input.check();
    ignitionStep(car,now);
    motion.update(view.root,car,eye,player.driverAction,input.preview(car,now),now,look);
    view.step(1/60,scene,null,player,car,eye,false);
    scene.updateMatrixWorld(true);
    input.step(now);
  }
  step(0);
  const [left,right]=view.rig.arms;
  return {car,view,scene,player,cabin,wheel,eye,left,right,input,motion,step,taps:()=>taps};
}

function onRim(arm,wheel) {
  const {hand,side}=arm;
  const pos=new Vector3();
  gripFrame(wheel,side,pos,hand.quaternion.clone());
  assert.ok(pos.distanceTo(hand.position)<1e-6);
  assert.equal(hand.morphTargetInfluences[7],0);
}

test('electric, push-button, scripted, unkeyed and remote starts never get the mechanical key',()=>{
  for (const kind of ['tesla','roadster','trolleybus','tram','octavia','octaviaCombi','sedan','kombi'])
    assert.equal(mechanicalKey({kind,ignition:'off'}),false,kind);
  for (const props of [{hotwire:true},{scriptedIgnition:true},{proxy:true},{armourKind:'tank'},
    {ai:true},{sinking:true},...['open','starting','started','shared'].map(theftAccess=>({theftAccess}))])
    assert.equal(mechanicalKey({kind:'fabia',ignition:'running',...props}),false);
});

test('tap, fuel, interrupted holds, manual look, seat loss and a failed crank',t=>{
  const {car,input,step,view,scene,player,motion,eye,right,wheel,taps}=setup(t);
  input.press('KeyF',0,'keyboard');step(95);
  assert.equal(motion.weight,0);
  input.release('KeyF',100,'keyboard');
  assert.equal(taps(),1);
  input.press('KeyF',200,'touch');step(610);
  assert.equal(motion.grasp,1);
  assert.ok(motion.glance>0);
  step(615,true);
  input.release('KeyF',620,'touch',true);
  step(810);
  assert.equal(motion.glance,0);
  step(1120);
  onRim(right,wheel);
  assert.equal(car.ignition,'off');
  car._fuel=0;
  input.press('KeyF',1200,'keyboard');step(1870);
  assert.equal(motion.weight,0);
  assert.equal(car.ignition,'off');
  input.release('KeyF',1920,'keyboard');
  fill(car,Infinity);
  input.press('KeyF',2000,'touch');step(2500);step(2600);step(2840);
  assert.equal(car.ignition,'cranking');
  car.damage=1;
  step(2870);step(3220);step(3590);
  assert.equal(car.ignition,'off');
  onRim(right,wheel);
  assert.ok(motion.key.position.distanceTo(motion.pocket)<1e-6);
  car.damage=0;
  input.release('KeyF',3600,'touch');
  input.press('KeyF',3700,'keyboard');step(4300);step(4490);
  releaseWheel(car);
  view.step(1/60,scene,null,player,car,{...eye,driver:false},false);
  assert.equal(motion.model.group.parent,null);
  assert.equal(motion.weight,0);
  assert.equal(right.hand.morphTargetInfluences[7],0);
  assert.equal(car.ignition,'off');
});

test('phone makes way once, brake and weapon reach take priority, no key on foot',t=>{
  const {car,player,view,scene,input,step,motion}=setup(t);
  let cancelled=0;
  const action=player.driverAction={car,weight:1,phone:{cancel(){cancelled++;}}};
  input.press('KeyF',0,'keyboard');step(300);step(600);
  assert.equal(cancelled,1);
  assert.equal(action.phone,null);
  assert.ok(motion.weight);
  player.driverAction={car,side:1,weight:1,trigger:0,grasp:1,transfer(){}};
  step(790);
  assert.equal(motion.weight,0);
  step(car.fireAt);
  assert.equal(car.ignition,'running');
  view.step(1/60,scene,null,player,null,null,false);
  assert.equal(motion.model.group.parent,null);
  assert.equal(motion.car,null);
});

test('switching back to the driver follows the existing starter, including a mirrored seat',t=>{
  const {car,view,scene,player,input,step,motion,wheel,eye,left,right}=setup(t,'golf4');
  motion.reset();
  eye.x*=-1;
  wheel.position.x*=-1;
  input.press('KeyF',0,'keyboard');
  step(600);
  const deadline=car.fireAt;
  view.step(1/60,scene,null,player,null,null,false);
  assert.equal(motion.model.group.parent,null);
  step(deadline-75);
  assert.equal(car.fireAt,deadline);
  assert.ok(motion.key.position.x<wheel.position.x);
  assert.equal(left.hand.morphTargetInfluences[7],1);
  onRim(right,wheel);
  step(deadline+650);
  onRim(left,wheel);
  assert.equal(motion.glance,0);
  assert.equal(car.ignition,'running');
});

// Sample the same morphed vertices the WebGPU hand renderer uploads.
function clearance(mesh,geometry,wheel) {
  const p=geometry.attributes.position, v=new Vector3();
  const local=wheel.matrix.clone().invert().multiply(mesh.matrix);
  const {tube,path}=wheel.geometry.userData.grip;
  let gap=Infinity;
  for(let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i).applyMatrix4(local);
    const d=Math.hypot(Math.hypot(v.x,v.y)-path[0],v.z)-tube;
    gap=Math.min(gap,d);
  }
  return gap;
}

test('high RX-7 handbrake clears the fingers and cuff during pickup and insertion',t=>{
  for (const height of [1.6,1.77,1.91]) {
    const {motion,cabin,eye,right,step,input}=setup(t,'rx7',height);
    const brake=handbrake(eye,cabin.userData.spec,1);
    brake.move(0);
    const v=new Vector3();
    input.press('KeyF',0,'keyboard');
    let gap=Infinity;
    for(let i=0;i<=1100;i+=10) {
      step(i);
      if (motion.weight!==1) continue;
      for (const mesh of [right.hand,right.fore,motion.key]) {
        const geo=mesh===right.hand ? driverHand(mesh) : mesh.geometry;
        const p=geo.attributes.position;
        for(let j=0;j<p.count;j++) {
          v.fromBufferAttribute(p,j).applyMatrix4(mesh.matrix);
          gap=Math.min(gap,v.distanceTo(brake.contact)-.021);
        }
      }
    }
    assert.ok(gap>0,'clearance at '+height+' m = '+gap);
  }
});

for (const [kind,height] of [['fabia',1.6],['golf4',1.91],['van',1.77],['picasso',1.77],['truck',1.77],['rx7',1.77]]) {
  test(kind+' reaches, inserts, twists, springs back, returns and withdraws at the actual ignition edges',t=>{
    const {car,input,motion,left,right,step,wheel}=setup(t,kind,height);
    const {housing,key,plug}=motion.model;
    const {hand,fore,size}=right;
    const pinch=new Vector3(), grip=new Vector3();
    const resting=key.position.clone();
    if (kind==='van') car.story=true;
    input.press('KeyF',0,'keyboard');
    let min=Infinity, wrist=Infinity, tip=Infinity, travel=0, bend=0;
    const previous=fore.position.clone();
    const palmAxis=new Vector3(), foreAxis=new Vector3();
    for(let i=0;i<=600+crankTime(kind)+600;i+=10) {
      wheel.rotation.z=.38*Math.sin(i/270);
      step(i);
      onRim(left,wheel);
      assert.equal(car.speed,0);
      assert.equal(car.ignition,i<600?'off':i<car.fireAt?'cranking':'running');
      if(i===600) {
        assert.equal(car.fireAt,600+crankTime(kind));
        assert.ok(key.position.distanceTo(plug.position)<1e-6);
      }
      if(i===800) input.release('KeyF',i,'keyboard');
      assert.ok(fore.position.toArray().every(Number.isFinite));
      travel=Math.max(travel,previous.distanceTo(fore.position));
      previous.copy(fore.position);
      if (motion.grasp===1) {
        pinch.set(0,.034,-.047).multiplyScalar(size).applyQuaternion(hand.quaternion).add(hand.position);
        grip.set(0,0,.042).applyQuaternion(key.quaternion).add(key.position);
        assert.ok(pinch.distanceTo(grip)<1e-6);
      }
      if (motion.weight===1) {
        min=Math.min(min,clearance(hand,driverHand(hand),wheel));
        wrist=Math.min(wrist,clearance(fore,fore.geometry,wheel));
        palmAxis.set(0,0,1).applyQuaternion(hand.quaternion);
        foreAxis.set(0,0,1).applyQuaternion(fore.quaternion);
        bend=Math.max(bend,palmAxis.angleTo(foreAxis));
      }
      tip=Math.min(tip,clearance(key,key.geometry,wheel));
      if (i>=550 && i<car.fireAt) {
        assert.ok(key.position.clone().sub(plug.position).cross(motion.axis).length()<1e-6);
        assert.ok(key.quaternion.angleTo(plug.quaternion)<1e-6);
      }
      if(i>=800 && i<car.fireAt) {
        assert.ok(housing.position.distanceTo(key.position)<1e-6);
        assert.ok(plug.quaternion.angleTo(housing.quaternion)<.24);
      }
    }
    console.log(kind,{min,wrist,tip,travel,bend});
    assert.ok(min>0 && wrist>0 && tip>0 && travel<.05 && bend<1.17);
    onRim(right,wheel);
    assert.ok(key.position.distanceTo(plug.position)<1e-6);
    assert.ok(plug.quaternion.angleTo(housing.quaternion)>.65);
    input.press('KeyF',3000,'keyboard');
    for(let i=3000;i<4400;i+=10) step(i);
    assert.equal(car.ignition,'off');
    assert.ok(key.position.distanceTo(resting)<1e-6);
    onRim(right,wheel);
  });
}
