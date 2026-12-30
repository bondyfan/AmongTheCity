import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs',import.meta.url));
const {Group,Vector3}=await import('three');
const {makeAnimal,poseAnimal,disposeAnimal}=await import('../js/wildlife/models.js');
const {placement,roofSpace,luggageSpace,rig}=await import('../js/hunting/cargo-space.js');
const {restoreCargo,stow}=await import('../js/hunting/trunk-cargo.js');
const {settleStag}=await import('../js/hunting/cargo-joints.js');

function load(t,kind,scale=1) {
  const root=makeAnimal('stag'), animal={species:'stag',root,scale};
  t.after(()=>disposeAnimal(root));
  root.scale.setScalar(scale);
  poseAnimal(root,{fall:1});
  const body=new Group(),car={kind,heading:0,mesh:{userData:{body}},speed:0};
  const e=placement(animal,kind==='ranger'?luggageSpace(kind):roofSpace(car),[]);
  assert.ok(e);
  restoreCargo(car,e);
  const skin=rig(animal), [rib,neck,skull]=skin.skeleton.bones;
  const point=b=>b.getWorldPosition(new Vector3());
  const home=point(rib),h=point(skull).distanceTo(point(neck));
  const head=()=>point(skull);
  const p=new Vector3();
  function clearance() {
    root.updateMatrixWorld(true);
    let gap=Infinity;
    for(let i=0;i<skin.geometry.attributes.position.count;i++) {
      skin.getVertexPosition(i,p).applyMatrix4(root.matrix);
      if(e.overGate && p.z>e.space.gateEnd) continue;
      gap=Math.min(gap,p.y-(e.overGate?e.space.floor:e.space.topAt(p.z,p.x)));
    }
    return gap;
  }
  function step(n,dt=1/60) {
    for(let i=0;i<n;i++) {
      car.heading+=(car.yaw||0)*dt;
      settleStag(car,e,dt);
      assert.ok(point(rib).distanceTo(home)<1e-8);
      assert.ok(Math.abs(head().distanceTo(point(neck))-h)<1e-8);
      assert.equal(root.scale.x,scale);
    }
  }
  return {car,e,step,head,clearance,skull,root};
}

for(const [kind,scale] of [['fabia',1],['octaviaCombi',1],['compactSUV',.93]]) {
  test(kind+': gravity lowers the head, antlers clear the glass and settle without idle motion',t=>{
    const {head,step,clearance,skull}=load(t,kind,scale);
    const start=head(), q=skull.quaternion.clone();
    step(3);
    const early=head();
    assert.ok(early.y<start.y);
    for(let i=0;i<24;i++) {
      step(5);
      const gap=clearance();
      assert.ok(gap>-.012,kind+' contact '+gap);
    }
    const rest=head();
    assert.ok(early.y-rest.y>.07,'sag '+(start.y-rest.y));
    assert.ok(q.angleTo(skull.quaternion)>.09);
    step(180);
    assert.ok(head().distanceTo(rest)<.012);
    const still=head();
    step(30);
    assert.ok(head().distanceTo(still)<.0003);
  });
}

test('road springs, steering and braking move the skull independently of the tied torso',t=>{
  const {car,e,step,head,clearance,skull}=load(t,'fabia');
  e.bag={};
  car.speed=11;
  step(190);
  const base=head(), q=skull.quaternion.clone();
  car._heaveV=1.4;step(2);
  car._heaveV=-.9;step(3);
  car._heaveV=0;step(4);
  assert.ok(q.angleTo(skull.quaternion)>.01 || base.distanceTo(head())>.01);
  step(130);
  const side=[];
  for(const direction of [1,-1]) {
    car.yaw=.79*direction;
    for(let i=0;i<12;i++) {
      step(4);
      const gap=clearance();
      assert.ok(gap>-.012,'turn clearance '+gap);
    }
    side.push(head().x);
  }
  assert.ok(Math.abs(side[0]-side[1])>.1,JSON.stringify(side));
  car.yaw=0;
  step(150);
  const before=head();
  for(let i=0;i<48;i++) {
    car.speed-=.18;
    step(1);
  }
  assert.ok(head().distanceTo(before)>.04);
  step(240);
  assert.ok(head().distanceTo(base)<.025);
});

test('same settled pose on short and long frames, stream return and first unloading frame',t=>{
  const s=load(t,'fabia'),other=load(t,'fabia');
  s.step(90,1/30);
  other.step(360,1/120);
  const initial=s.head();
  assert.ok(initial.distanceTo(other.head())<.015);
  s.root.removeFromParent();
  restoreCargo(s.car,s.e);
  s.step(1,.32);
  assert.ok(initial.distanceTo(s.head())<.01);
  const move=stow(s.car,s.e,null,-1);
  assert.ok(initial.distanceTo(s.head())<.001);
  move(.6);
  assert.ok(initial.distanceTo(s.head())>.1);
  move(1);
  assert.ok(initial.distanceTo(s.head())<.001);
});

test('aft-facing head stays supported on an open Ranger gate while the trunk remains secured',t=>{
  const {car,e,step,head,clearance}=load(t,'ranger');
  assert.ok(e.overGate);
  e.bag={};
  car.speed=9;
  step(120);
  const start=head();
  car.yaw=.75;
  let travel=0;
  for(let i=0;i<18;i++) {
    step(3);
    travel=Math.max(travel,head().distanceTo(start));
    const gap=clearance();
    assert.ok(gap>-.012,'gate clearance '+gap);
  }
  assert.ok(travel>.006 && travel<.24,'gate travel '+travel);
});
