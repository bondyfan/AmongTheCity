import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { START, FINISH } from '../server-city/races/course.js';
import { chaseRig } from '../js/driving-view.js';
import { INTRO_MS } from '../js/race/start-timing.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {startCamera}=await import('../js/race/start-camera.js');
const {raceCrowd,STATION_ROWS,GATE_ROWS,OFFICIALS}=await import('../js/race/start-crowd.js');
const {startSignal}=await import('../js/race/start-signal.js');
const {buildJoints}=await import('../js/bodyjoints.js');
const {bodyDims}=await import('../js/bodyshape.js');
const {fitShorts}=await import('../js/race/start-kit.js');

function rig() {
  const group=new T.Group(),body=new T.Group();
  group.add(body);
  return buildJoints(bodyDims('f30',1.72),group,body).J;
}

test('signal: upward throughout the lift, rigid grip, single flash and detached plume, even on a retry',()=>{
  for (const reduced of [true,false]) {
    const p=rig(), signal=startSignal(p,reduced);
    const find=name=>p.group.getObjectByName('signal-'+name);
    const gun=find('pistol'),flash=find('flash'),smoke=find('smoke'),tip=find('muzzle');
    const up=new T.Vector3(),hand=new T.Quaternion(),grip=new T.Vector3();
    const pose=t=>{
      signal(50+t,t);
      signal.attach(t);
      p.group.updateMatrixWorld(true);
      up.set(0,-1,0).applyQuaternion(gun.quaternion);
      assert.ok(up.y>.86,'barrel stays up');
      assert.ok(p.handR.getWorldQuaternion(hand).angleTo(gun.quaternion)<1e-6);
      grip.set(-.011,-.069,0).applyMatrix4(p.handR.matrixWorld);
      assert.ok(grip.distanceTo(gun.position)<1e-6);
      return tip.getWorldPosition(new T.Vector3());
    };
    for(let i=0;i<2;i++) {
      const idle=pose(-3);
      let flashes=0,lit=false;
      for(let ms=-3000;ms<=1900;ms+=10) {
        const pos=pose(ms/1000);
        if (flash.visible && !lit) flashes++;
        lit=flash.visible;
        if (ms<0 || ms>=150) assert.ok(!lit);
        if (ms===0) {
          assert.ok(lit && up.y>.98);
          assert.ok(pos.y-idle.y>.36 && pos.y>2);
          assert.ok(pos.distanceTo(flash.position)<.15);
        }
      }
      assert.equal(flashes,1);
      const release=pose(0);
      assert.ok(pose(.06).distanceTo(release)>.005);
      assert.ok(smoke.visible && smoke.position.y>release.y);
      pose(.91);
      assert.ok(!flash.visible && !smoke.visible);
      pose(-3);
      assert.ok(!flash.visible && !smoke.visible);
    }
  }
});

test('signal: the final second preserves every live camera component, including after rotating the phone',()=>{
  const camera=new T.PerspectiveCamera(54,16/9,.5,1400), film=startCamera(camera);
  const car={...START,y:221};
  const crowd=new T.Scene(), animate=raceCrowd(crowd,ground());
  animate(START,0,10,0,1,car);
  const tip=crowd.getObjectByName('signal-muzzle').getWorldPosition(new T.Vector3());
  for(const aspect of [21/9,16/9,1,390/844,.4]) {
    const rig=chaseRig(car,5,0,aspect),pitch=.26*rig.pitchScale;
    const d=Math.cos(pitch)*rig.distance;
    camera.aspect=aspect;
    camera.updateProjectionMatrix();
    const projection=camera.projectionMatrix.clone();
    for(const [intro,remaining] of [[INTRO_MS,3000],[900,3000],[0,2950],[0,1420],[0,1000],[0,15],[0,0]]) {
      camera.position.set(car.x+Math.sin(car.heading)*d,car.y+rig.aim+rig.lift+Math.sin(pitch)*rig.distance,car.z+Math.cos(car.heading)*d);
      camera.lookAt(car.x,car.y+rig.aim,car.z);
      const before=camera.position.clone(),q=camera.quaternion.clone();
      film(car,{intro,remaining});
      assert.ok(projection.equals(camera.projectionMatrix));
      assert.equal(camera.position.equals(before),remaining<=1000);
      if (remaining<=1000) {
        assert.ok(camera.quaternion.equals(q));
        camera.updateMatrixWorld();
        const point=tip.clone().project(camera);
        assert.ok(point.x>0 && point.x<1 && Math.abs(point.y)<.8 && Math.abs(point.z)<1);
      }
    }
  }
});

function ground() {
  const walkY=(x,z)=>221+.024*x-.012*z;
  return {walkY,surfaceY:(x,z)=>({y:walkY(x,z)}),interiors:{models:new Map()}};
}

test('signal: fallback cast follows the slope, parks in transit and cheers at Lidl without a second shot',()=>{
  const scene=new T.Scene(),world=ground(),play=raceCrowd(scene,world);
  let now=0;
  const frame=(at,go)=>play(at,0,now+=.05,go,1,at);
  for (let i=0;i<12;i++) frame(START,-3);
  const bank=scene.getObjectByName('dubina-fans'), starters=bank.getObjectByName('dubina-starters');
  const flag=bank.getObjectsByProperty('name','race-flag');
  assert.equal(flag.length,2);
  assert.ok(flag.every(o=>o.visible));
  const check=(at,rows)=>{
    const spots=rows.flatMap(row=>Array.from({length:10},(_,i)=>row(i)));
    if (at===START) spots.push(...OFFICIALS);
    for(const [i,[r,f]] of spots.entries()) {
      for(const [x,z] of spots.slice(i+1)) assert.ok(Math.hypot(x-r,z-f)>.78);
    }
    const actors=bank.children.filter(g=>g.isGroup && g.visible).flatMap(g=>g.children.filter(o=>o.isGroup));
    assert.equal(actors.length,spots.length);
    for(const actor of actors) {
      const {x,y,z}=actor.getWorldPosition(new T.Vector3());
      assert.ok(Math.abs(y-world.walkY(x,z)-.012)<1e-5);
    }
  };
  check(START,STATION_ROWS);
  frame(START,0);
  const flash=bank.getObjectByName('signal-flash');
  assert.ok(flash.visible);
  frame(null);
  assert.ok(!bank.parent);
  for(let i=0;i<12;i++) frame(FINISH,87);
  check(FINISH,GATE_ROWS);
  assert.ok(!starters.visible);
  assert.ok(flag.some(o=>!o.visible));
  let draws=0;
  bank.traverseVisible(o=>{if(o.isMesh)draws++;});
  assert.ok(draws<=5);
  frame(START,-3);
  assert.equal(scene.getObjectByName('dubina-fans'),bank);
  assert.ok(starters.visible && !flash.visible);
  frame(START,0);
  assert.ok(flash.visible);
});

test('signal: shorten only the outer fabric island, retain distinct thigh and torso geometry',()=>{
  const p=new Float32Array([0,.72,0, .1,.72,0, 0,1.1,0]);
  fitShorts(p,0,290,655);
  fitShorts(p,1,227,725);
  fitShorts(p,2,512,645);
  assert.ok(p[1]>.8 && p[1]<.84);
  assert.ok(Math.abs(p[4]-.72)<1e-6 && Math.abs(p[7]-1.1)<1e-6);
});
