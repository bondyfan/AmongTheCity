import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {DOG_BREEDS} from '../js/pedprops.js';
import {hash32} from '../js/seeded.js';
import {yardDog,patrol,stepSignals} from '../js/dog-behavior.js';
import {yardDepth,yardClear} from '../js/dog-yard-path.js';
import {gaitStep,plantPaws} from '../js/dog-gait.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Matrix4,Vector3}=await import('three');
const {dogPose,dogRig,JOINT,POSE_SIZE}=await import('../js/dog-rig.js');
const {PLAYER_SCALE}=await import('../js/config.js');
const {selectedDogYard}=await import('../js/garden-dog-yard.js');

const yard=(seed=3)=>({
  seed,id:'lot',
  ring:[[-12,0],[12,0],[12,14],[-12,14]],
  points:[{x:-7,z:3.15},{x:7,z:3.15}],
});

test('watchdog seeds select all four sizes, with a large guard on the Pardubice plot',()=>{
  const sizes=new Set();
  for(let i=0;i<200;i++) {
    const seed=hash32('watchdog/cz/garden/'+i);
    if(selectedDogYard(seed)) sizes.add(yardDog(yard(seed)).breed.key);
  }
  assert.deepEqual(sizes,new Set(DOG_BREEDS.map(b=>b.key)));
  const seed=hash32('watchdog/cz/garden/141563914');
  assert.equal(yardDog(yard(seed)).breed.key,'large');
});

for (const fps of [30,60,120]) test('runner approaches, passes and stops by a gate at '+fps+' Hz',()=>{
  const plot=yard();
  plot.blocks=[{p:[[-2,0],[1,0]],fold:true}];
  const d=yardDog(plot), rig=dogRig(d.breed);
  Object.assign(d,{x:0,z:3.15,h:1.04,pause:7,head:-.93});
  const walker={x:-11.75,z:-3,y:0,bite:()=>assert.fail('outside bite')};
  const calls=[],env={hourOf:()=>17,sound:()=>calls.push(t)};
  const dt=1/fps, pose=new Float32Array(POSE_SIZE);
  let t,started,top=0,maxJaw=0,air=0,minDistance=Infinity,movedAlong=false;
  for(let frame=0;frame<fps*5;frame++) {
    t=frame*dt;
    walker.x=Math.min(7,-11.75+5.57*t);
    walker.z=Math.min(-1,-3+.6*t);
    const x=d.x,z=d.z,h=d.h;
    const prev=d.gait?.feet.map(p=>({...p}));
    stepSignals(d,dt);
    patrol(d,dt,t,env,[],walker);
    plantPaws(d,rig);
    for (let j=0;prev && j<4;j++) {
      const a=prev[j], b=d.gait.feet[j];
      if (!a.lift && !b.lift)
        assert.ok(Math.hypot(a.wx-b.wx,a.wz-b.wz)<.00001,'slip '+j+' at '+frame);
    }
    const root=new Matrix4().makeRotationY(d.h).scale(new Vector3().setScalar(PLAYER_SCALE)).setPosition(d.x,0,d.z);
    dogPose(pose,root,rig,d,t,0,0);
    const M=j=>new Matrix4().fromArray(pose,16*j);
    const nose=new Vector3(0,rig.hy,rig.hz-rig.muzzle-.021).applyMatrix4(M(JOINT.head)).applyMatrix4(root);
    minDistance=Math.min(minDistance,yardDepth(plot.ring,nose.x,nose.z));
    assert.ok(yardClear(d,d.x,d.z));
    const speed=Math.hypot(d.x-x,d.z-z)/dt;
    assert.ok(speed<6.7 && Math.abs(h-d.h)<7*dt);
    top=Math.max(top,speed);
    if (speed>.1) started??=t;
    if (d.bark) maxJaw=Math.max(maxJaw,Math.acos(M(JOINT.head).invert().multiply(M(JOINT.jaw)).elements[5]));
    if (d.gait.feet.every(p=>p.lift>.001)) air++;
    if (d.x>4 && d.z<1.6) movedAlong=true;
  }
  assert.ok(started>.2 && started<calls[0]);
  assert.ok(minDistance>.25 && top>4 && movedAlong && air>0);
  assert.ok(calls.length===2 && calls[0]>=1.66 && maxJaw>.68);
  assert.ok(d.v===0 && d.x>6.7 && d.gait.feet.every(p=>!p.lift));
  for (let i=0;i<fps*7;i++) patrol(d,dt,t+=dt,env,[],null);
  assert.equal(d.home,null);
  assert.equal(d.z,3.15);
});

test('planted paws stay on the same spot through support at a walk, trot and gallop',()=>{
  for (const [seed,speed] of [[0,1.1],[1,.85],[2,2],[3,1],[3,2.4],[3,5.6]]) {
    const d=yardDog(yard(seed)),rig=dogRig(d.breed);
    const dt=1/60;
    const visited=[0,0,0,0];
    d.h=0;
    for (let i=0;i<160;i++) {
      const last=d.gait?.feet.map(p=>({...p}));
      d.z-=speed*dt;
      gaitStep(d,dt,speed*dt);
      plantPaws(d,rig);
      if (i<40) continue;
      for(let j=0;j<4;j++) {
        const a=last[j],b=d.gait.feet[j];
        if(a.lift || b.lift) continue;
        visited[j]++;
        assert.ok(Math.hypot(a.wx-b.wx,a.wz-b.wz)<.00001,d.breed.key+' '+speed+' '+j);
      }
    }
    assert.ok(visited.every(n=>n>8));
  }
});
