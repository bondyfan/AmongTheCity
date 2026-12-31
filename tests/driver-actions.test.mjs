import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {Armory} from '../js/armory.js';
import {Combat} from '../js/combat.js';
import {shotPath,applySurface} from '../js/foot-trace.js';
import {seatX} from '../js/seating.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {DriverActions}=await import('../js/driver-pose/actions.js');
const {PhonePlacement}=await import('../js/driver-pose/phone.js');
const {DriverRig}=await import('../js/driver-pose/rig.js');
const {Hands}=await import('../js/handguns.js');
const {FirstPerson}=await import('../js/first-person/view.js');
const {FootCombat}=await import('../js/foot-combat.js');
const {turnWheel,gripFrame}=await import('../js/driver-pose/wheel.js');
const {Vehicles,attachCabin,detachCabin,eyeAnchor,seatAnchor,driveStep,cabinSpec}=await import('../js/vehicles.js');
const {installDummies}=await import('../js/characters/dummy.js');
const {seatedBody}=await import('../js/characters/seated.js');
const people=installDummies();
const dt=1/60;
function setup(t,kind='octavia',slot=1) {
  const scene=new T.Scene(), fleet=new Vehicles(scene), camera=new T.PerspectiveCamera();
  const car=fleet.add(kind,0,0,0);
  fleet.update(dt);
  const seat=seatAnchor(car), eye={...eyeAnchor(car),driver:true};
  const cit=seatedBody(people[0],null,true);
  cit.group.position.x=seatX(seat.x);
  cit.group.position.y+=seat.y;
  cit.group.position.z=seat.z;
  car.mesh.userData.body.add(cit.group);
  const driver=new DriverActions(car,eye,cabinSpec(kind));
  const player={seat:0,mesh:cit.group,inCar:car,driverAction:driver,_cit:cit,heading:0};
  car.seats=[player];
  camera.position.copy(eye);
  const input={mouse:{right:false},attackHeld:false,cancelCombat(){this.attackHeld=this.mouse.right=false}};
  const foot=Object.assign(Object.create(FootCombat.prototype),{
    arms:new Armory(),hands:new Hands(),world:{},stats:{shots:0},combat:{targets:[],now:1},
    cars:()=>[],fx:{update(){},impact(){},fire(){}},sounds:{fire(){}},hud:{feedback(){},update(){}},report(){},alertAt:0,
  });
  foot.arms.equip(slot);
  function step(n,pressed=false,enabled=true) {
    for(let i=0;i<n;i++) foot.update(dt,player,camera,input,false,pressed && i===0,enabled);
  }
  t.after(()=>{ driver.detach();detachCabin(car);cit.dispose();foot.hands.dispose();fleet.remove(car) });
  return {scene,car,camera,player,foot,input,driver,eye,seat,cit,step};
}

test('one pocket reach, placement, ratchet and return across a camera cut',t=>{
  const {car,driver,eye,step,player,camera,scene}=setup(t,'golf4',0);
  const view=new FirstPerson();
  let clicks=0;
  const motion=driver.phone=new PhonePlacement(eye,driver.spec,()=>{ clicks++; });
  let last=0;
  for(let i=0;i<135;i++) {
    if(i===46) detachCabin(car);
    const {phone,panel}=attachCabin(car).userData;
    step(1);
    phone.update(driver.phone);
    view.step(dt,scene,camera,player,car,eye,false);
    assert.equal(phone.phone.children[0].material,panel.mesh.material);
    const hand=view.rig.arms[1].hand;
    if(i===23) assert.ok(!phone.phone.visible && hand.position.y<eye.y-.41);
    if(i===31) assert.ok(phone.phone.visible && !phone.phone.children[0].visible);
    if(i>=40 && i<76) {
      assert.ok(phone.phone.visible && phone.phone.children[0].visible && !clicks);
      assert.ok(hand.position.distanceTo(phone.phone.position)<.05);
      assert.ok(hand.morphTargetInfluences[6]>.99);
    }
    if(motion.closure>0) {
      assert.ok(motion.position.distanceTo(motion.docked)<.00001);
      assert.equal(clicks,1);
    }
    assert.ok(motion.closure>=last);
    last=motion.closure;
  }
  assert.equal(last,1);
  assert.equal(driver.phone,null);
  assert.equal(driver.weight,0);
  assert.equal(view.rig.arms[1].hand.morphTargetInfluences[6],0);
  assert.equal(clicks,1);
});

test('handbrake takes priority over phone placement without a delayed sound',t=>{
  const {car,driver,eye,step}=setup(t,'fabia',0);
  driver.phone=new PhonePlacement(eye,driver.spec,()=>assert.fail('cancelled latch'));
  step(33);
  car._hbPrev=true;
  step(120);
  assert.equal(driver.phone,null);
  assert.equal(driver.brake,2);
});

test('the actual rear lock moves the lever after contact, including a tap, while the pedal leaves both hands on the rim',t=>{
  const {car,driver,step}=setup(t,'fabia',0);
  const road={collide:()=>false,surfaceY:()=>({y:0,road:true})};
  car.speed=6;
  driveStep(car,{gas:-1,steer:.6},dt,road,[]);
  step(25);
  assert.ok(car._serviceBrake && !driver.weight && !driver.brake);
  driveStep(car,{brake:true,steer:.8},dt,road,[]);
  step(1);
  driveStep(car,{brake:false,steer:.8},dt,road,[]);
  const rest=driver.parking.contact.clone();
  let rise=0;
  for(let i=0;i<60;i++) {
    step(1);
    const y=driver.parking.contact.y-rest.y;
    rise=Math.max(rise,y);
    if(y>0) {
      assert.equal(driver.weight,1);
      assert.equal(driver.position.distanceTo(driver.parking.contact),0);
    }
  }
  assert.ok(rise>.08);
  assert.equal(driver.brake,0);
  assert.equal(driver.weight,0);
});

test('one shot for a tap after raising, no queued fire during the brake, blocked input or an impossible rear shot',t=>{
  const {car,driver,step,foot,input,camera}=setup(t);
  step(1,true);
  assert.equal(foot.stats.shots,0);
  step(24);
  assert.equal(foot.stats.shots,1);
  assert.equal(foot.stats.last.material,'glass');
  assert.equal(foot.arms.ammo.rounds,11);
  assert.equal(foot.hands.current,null);
  step(40);
  assert.equal(driver.raise,0);
  assert.ok(!driver.model);
  input.attackHeld=true;
  step(6,true);
  car._hbPrev=true;
  step(30,true);
  assert.equal(driver.brake,2);
  assert.ok(!driver.model);
  car._hbPrev=false;
  step(50);
  assert.equal(foot.stats.shots,1);
  input.attackHeld=false;
  step(1);
  step(1,true);
  step(3,false,false);
  step(30);
  assert.equal(foot.stats.shots,1);
  camera.rotation.y=Math.PI;
  step(32,true);
  assert.equal(driver.raise,0);
  assert.equal(foot.stats.shots,1);
});

test('automatic fire keeps the original magazine, cadence and reload, a launcher stays safe',t=>{
  const {driver,foot,input,step}=setup(t,'bmw',2);
  input.mouse.right=true;
  step(26);
  input.attackHeld=true;
  step(60,true);
  assert.equal(foot.stats.shots,11);
  assert.equal(foot.arms.ammo.rounds,19);
  input.attackHeld=false;
  foot.reload();
  step(120);
  assert.deepEqual(foot.arms.ammo,{rounds:30,reserve:139});
  foot.arms.equip(19);
  step(40,true);
  assert.equal(foot.stats.shots,11);
  assert.equal(foot.arms.ammo.rounds,1);
  assert.ok(!driver.model);
});

test('switches pass through a lowered hand, keeping the muzzle inside intact glass and restoring the walking model',t=>{
  const {driver,car,step,foot,input,camera}=setup(t);
  input.mouse.right=true;
  for (const slot of [1,2,3,9]) {
    foot.arms.equip(slot);
    if (driver.model) {
      const old=driver.model;
      step(1);
      assert.ok(driver.raise<1 && driver.model===old);
      step(9);
      assert.ok(!old.root.parent);
    }
    for (const yaw of [0,1.52,-1.52]) {
      camera.rotation.y=yaw;
      step(35);
      const glass=car.mesh.userData.traceCar(car,driver.origin,driver.direction,2,driver.origin,true);
      assert.equal(glass?.part,'glass');
      const tip=driver.model.tip.getWorldPosition(new T.Vector3());
      assert.ok(tip.distanceTo(driver.origin)<glass.distance);
      assert.equal(driver.model.root.name,foot.arms.gun.label);
    }
  }
  const gun=driver.model.root;
  input.mouse.right=false;
  step(9);
  assert.equal(gun.visible,false);
  driver.detach();
  assert.ok(!gun.parent && gun.visible && gun.scale.z===1);
});

test('the real cabin and exterior wrists agree in a turn, through release and regrip',t=>{
  for (const kind of ['octavia','roadster','golf4','picasso','truck']) {
    const {driver,car,eye,seat,cit,player,step,input,camera,scene}=setup(t,kind);
    const cabin=attachCabin(car).userData;
    const rig=new DriverRig(cit,seat,cabin.spec);
    const fp=new FirstPerson();
    const left=new T.Vector3(), rotation=new T.Quaternion(), old=new T.Vector3();
    input.mouse.right=true;
    for(let i=0;i<134;i++) {
      if(i===46) car._hbPrev=true;
      if(i===90) { car._hbPrev=false; input.mouse.right=false; }
      turnWheel(cabin,.47*Math.sin(i*.065));
      step(1);
      fp.step(dt,scene,camera,player,car,eye,false);
      rig.update(cabin.steering,i,driver);
      gripFrame(cabin.steering,-1,left,rotation);
      assert.ok(left.distanceTo(rig.arms[0].position)<1e-6);
      for(const [j,arm] of rig.arms.entries()) {
        const hand=fp.rig.arms[j].hand;
        assert.ok(hand.position.distanceTo(arm.position)<1e-6,kind+' contact');
        assert.ok(Math.abs(arm.shoulder.distanceTo(arm.elbow)-arm.start.distanceTo(arm.mid))<1e-5);
        assert.ok(Math.abs(arm.elbow.distanceTo(arm.wrist)-arm.mid.distanceTo(arm.end))<1e-5);
        if(j===1) {
          if(i) assert.ok(old.distanceTo(arm.position)<.2,kind+' discontinuity '+i+' '+old.distanceTo(arm.position));
          old.copy(arm.position);
          if(driver.brake>=1) assert.ok(arm.position.distanceTo(driver.parking.contact)<1e-5);
          if(driver.raise===1) assert.ok(arm.position.distanceTo(driver.model.root.position)<.02);
        }
      }
    }
    assert.ok(!driver.weight && !driver.model && !driver.brake);
    driver.detach();
    assert.ok(!car.mesh.getObjectByName('Parking brake'));
  }
});

test('both views hit the car from inside before a target, then fire through the broken pane without hitting the local driver',t=>{
  for (const kind of ['octavia','golf4','fabia','bmw','tesla','picasso','roadster']) {
    const {driver,car,player,foot,input,step,camera}=setup(t,kind);
    input.mouse.right=true;
    camera.rotation.x=-.026;
    step(30);
    const origin=driver.origin.clone();
    const view=camera.getWorldDirection(new T.Vector3());
    const aimed=camera.position.clone().addScaledVector(view,12);
    const wall={interiors:{traceImpact(o,d,max) {
      const distance=(aimed.z-o.z)/d.z;
      if(distance>=0 && distance<=max) return {distance,kind:'wall',point:new T.Vector3().copy(o).addScaledVector(d,distance)};
    }}};
    const seats={nearest(x,z,r,want){want(player);want({mesh:player.mesh,cit:player._cit})}};
    const cast=()=>shotPath(wall,camera.position,camera.getWorldDirection(new T.Vector3()),origin,foot.arms.gun.range,[car],[seats],player);
    for(let i=1;i<=3;i++) {
      if(i===2) {
        camera.position.set(0,3.8,8);
        camera.lookAt(aimed);
      }
      const hit=cast().hit;
      assert.equal(hit?.part,'glass',kind+' windscreen');
      assert.ok(hit.object===car && hit.distance>0);
      assert.equal(applySurface({},hit,'bullet',34).stage,i);
    }
    const through=cast();
    assert.equal(through.hit?.kind,'wall',kind);
    assert.ok(aimed.distanceTo(through.end)<1e-5,kind+' parallax');
    const metal=shotPath({},origin,new T.Vector3(0,-.55,-1).normalize(),origin,60,[],[],player);
    assert.equal(metal.hit?.material,'metal',kind+' bonnet');
  }
});

test('only the round after the glass breaks reaches the NPC and applies the equipped pistol damage once',t=>{
  const {foot,player,car,input,step,eye}=setup(t);
  const target={x:eye.x,y:0,z:-10,hp:100};
  const injuries=[];
  const crowd={
    nearest(x,z,r,want) { want(player); want(target); },
    hurt(p,hit) { injuries.push(hit.dmg); p.hp-=hit.dmg; },
  };
  player.pos={x:0,z:0};
  Object.assign(foot.combat,{targets:[crowd],bullet:Combat.prototype.bullet,sfx:{grunt(){}},_crime(){}});
  foot.cars=()=>[car];
  input.mouse.right=true;
  for(let i=1;i<=3;i++) {
    step(32,true);
    assert.equal(foot.stats.shots,i);
    assert.equal(foot.stats.last.part,'glass');
    assert.equal(injuries.length,0);
  }
  step(32,true);
  assert.equal(foot.stats.last.kind,'body');
  assert.deepEqual(injuries,[34]);
  assert.equal(target.hp,66);
  assert.equal(foot.arms.ammo.rounds,8);
});

test('mirrored side windows break independently and a bent, moving body carries the same firing origin',t=>{
  const {driver,car,player,input,step,camera,eye}=setup(t);
  const body=car.mesh.userData.body;
  car.mesh.position.set(15,3,-177);
  car.mesh.rotation.y=1.3;
  body.rotation.set(.04,0,-.07);
  camera.position.copy(eye);
  body.localToWorld(camera.position);
  input.mouse.right=true;
  for(const sign of [-1,1]) {
    body.getWorldQuaternion(camera.quaternion);
    camera.rotateY(-sign*Math.PI/2);
    step(28);
    const origin=driver.origin.clone();
    assert.ok(body.worldToLocal(origin.clone()).distanceTo(eye)<.4);
    const path=()=>shotPath({},camera.position,camera.getWorldDirection(new T.Vector3()),origin,60,[],[],player);
    for(let i=1;i<=3;i++) {
      const hit=path().hit;
      assert.equal(hit?.pane?.sign,sign);
      assert.equal(applySurface({},hit,'bullet',34).stage,i);
    }
    assert.equal(path().hit,null);
  }
  assert.equal(Object.keys(car.panes).length,2);
});
