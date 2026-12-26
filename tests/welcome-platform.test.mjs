import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { definitions, prepare, worldAt, local, flightY, landing } from '../js/station-layout.js';
import { freeTrack, railPath } from '../js/welcome/film/arrival/platform.js';
import { atPlatforms, gradeStationYard, stationSleeper } from '../js/pardubice-railway.js';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE=await import('three');
const {createShot}=await import('../js/welcome/film/arrival/index.js');
const {buildPaving,platformPlan}=await import('../js/pardubice-paving.js');
const {StationPassages}=await import('../js/station-passages.js');
const s=prepare(definitions[1]);
const ground=(x,z)=>221+.0013*x-.0003*z;
const {surface,plan}=platformPlan(s,{terrain:{heightAt:ground}});
const over=new THREE.Group();
over.position.y=221;
buildPaving(over,plan);
over.updateMatrixWorld(true);
const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(0,-1,0),0,4);
function hit(u,v) {
  ray.ray.origin.set(u,223,v);
  return ray.intersectObject(over)[0]?.point.y;
}
function close(a,b,tolerance=.0001) {
  assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);
}

test('Pardubice: subgrade clears both sealed ground and paving only around the platforms',()=>{
  const position=new THREE.Float32BufferAttribute([100,221.1,-10, 500,221.1,50],3);
  const color=new THREE.Float32BufferAttribute([1,1,1, 1,1,1],3);
  const g={attributes:{position,color}};
  gradeStationYard(g,[50,-45,130,0]);
  close(position.getY(0),221.1);
  gradeStationYard(g,[-560,-120,1010,304]);
  close(position.getY(0),221.06);
  close(position.getY(1),221.1);
  assert.ok(atPlatforms(100,-10) && !atPlatforms(500,50));
});

test('Pardubice: sleeper shoulders embed into ballast and the rail seats follow both rails',()=>{
  const quads=[];
  stationSleeper({quad:(...p)=>quads.push(p)},{x:0,z:0,dx:1,dz:0},.14,.7175,1.2);
  const [top,left,right,...seats]=quads;
  assert.equal(top[1],.14);
  assert.ok(left[1]<.115 && right[4]<.115);
  assert.equal(seats.length,2);
  for (const seat of seats) {
    assert.ok(seat[1]>.14 && seat[1]<.18);
    close(Math.abs((seat[2]+seat[8])/2),.7175);
  }
});

test('Pardubice: the same triangles support people, edge, guide ribs and inset stripe',()=>{
  for (const {sections} of plan) {
    for (let i=1;i<sections.length;i+=Math.max(1,Math.floor(sections.length/5))) {
      const a=sections[i-1], b=sections[i];
      const u=(a.u+b.u)*.5, v=(a.hi+b.hi)*.5;
      const level=surface(u,v-.12);
      close(hit(u,v-.12),level);
      close(hit(u,v-.36),level+.006);
      close(hit(u,v-.85),level);
      assert.equal(hit(u,v+.04),undefined);
      assert.equal(surface(u,v+.04),null);
    }
  }
});

test('Pardubice: stair mouths stay open, with continuous support at both underpasses',()=>{
  s.bottom=217;
  for (const f of s.flights) {
    if (f.to==='hall') continue;
    const u=(f.a+f.b)*.5;
    for (const offset of [-1.6,0,1.6]) assert.equal(hit(u,f.c+offset),undefined);
    const top=landing(f,.01);
    f.top=surface(f.b,f.c);
    close(hit(top.u,top.v),flightY(s,f,f.b,f.c),.002);
  }
});

test('Pardubice: every free track keeps both travellers on their own platform and all wheels off the paving',()=>{
  const root=new THREE.Group(), trains=new Set();
  const stationPassages={walkSurface(x,z) {
    const {u,v}=local(s,x,z);
    return surface(u,v);
  }};
  const ctx={trains:{trains},world:{stationPassages}};
  const shot=createShot({ctx,root,ground});
  const train=root.getObjectByName('arrival-pendolino');
  for (let i=0;i<7;i++) {
    const track=freeTrack(trains,null,6.6);
    for (const t of [3.3,4.2,5.75,6.6]) {
      const {eye:[x,y,z]}=shot.sample(t);
      const floor=stationPassages.walkSurface(x,z);
      assert.ok(y-floor>1 && y-floor<1.6);
      for (const group of root.children.filter(g=>g!==train)) {
        const {x,y,z}=group.position, {u,v}=local(s,x,z);
        close(hit(u,v),y);
        assert.ok(y-ground(x,z)>.62);
      }
      for (const coach of train.children) {
        const {x,y,z}=coach.position;
        const {u,v}=local(s,x,z);
        assert.equal(surface(u,v),null);
        close(y,ground(x,z)+.04);
      }
    }
    trains.add(worldAt(s,0,track.at(0)));
  }
  shot.dispose();
});

test('Pardubice: portrait keeps the foreground passenger to the side of the cab',()=>{
  const root=new THREE.Group(), aspect=390/844;
  const shot=createShot({ctx:{},root,ground,mobile:true});
  const camera=new THREE.PerspectiveCamera(50,aspect,.045,900);
  for (let i=0;i<=33;i++) {
    const {eye,target,fov}=shot.sample(3.3+i*.1);
    camera.position.fromArray(eye);
    camera.lookAt(...target);
    camera.fov=fov*(1+(1-aspect/1.6)*.82);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const shoulder=root.children.at(-1).position.clone();
    shoulder.y+=1.46;
    shoulder.project(camera);
    assert.ok(shoulder.x>-.99 && shoulder.x<-.62,shoulder.x.toString());
  }
  shot.dispose();
});

test('Pardubice: an overhead surface never supplies the railhead of a coach',()=>{
  const track=freeTrack([],null,6.6);
  const rail=railPath(track,()=>228.5,(x,z)=>ground(x,z)+.18);
  const [x,y,z]=rail(74.85);
  close(y,ground(x,z)+.18);
});

test('Pardubice: the other station can stream in without replacing foot support',()=>{
  const sp=new StationPassages({},{});
  const pardubice=sp.nearby(0,0);
  pardubice.dress={surface};
  sp.stations.at(-1).dress={surface:()=>205};
  const {x,z}=worldAt(s,244,42);
  close(sp.walkSurface(x,z),hit(244,42));
  assert.equal(sp.walkSurface(20000,0),null);
});
