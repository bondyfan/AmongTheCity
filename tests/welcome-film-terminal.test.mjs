import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const {createShot} = await import('../js/welcome/film/terminal/index.js');
const {makeCarMesh} = await import('../js/vehicles.js');
const {setDriver} = await import('../js/cardoor.js');
const {LOOK_FLEET} = await import('../js/carlook.js');
const {carInstanceStats} = await import('../js/carinstances.js');
// Node only needs a canvas for the fleet's plates and destination labels.
const paint = new Proxy({}, {get:(_,key)=>key==='measureText' ? ()=>({width:200}) : ()=>{}});
globalThis.document ??= {createElement:()=>({getContext:()=>paint})};
const fleet = makeCarMesh(0xb5271f,'bus',LOOK_FLEET);
setDriver({mesh:fleet.group},null);
const shared = new Set();
fleet.group.traverse(o=>{
  if (o.isMesh) {
    shared.add(o.geometry);
    shared.add(o.material);
    if (o.material.map) shared.add(o.material.map);
  }
});

function setup(mobile=false,reduced=false,cars=[],extended=false) {
  const ground = (x,z) => 213+.003*x+.007*z;
  const root = new THREE.Group(), scene = new THREE.Scene();
  scene.add(root);
  const player = Object.freeze({pos:Object.freeze({x:25,z:-122}),y:ground(25,-122),heading:0});
  let car = Object.freeze({x:27.298,z:-119.702,heading:1.75*Math.PI});
  const ctx = { player, scene, get loanCar() {return car;},
    get camera() {assert.fail('cinematic lens is owned by the director');},
    traffic:Object.freeze({cars:Array.isArray(cars) ? new Set(cars) : cars}) };
  const shot = createShot({ctx,root,ground,mobile,reduced,extended});
  return { root, scene, player, car, changeCar(c) {car=c;}, ...shot };
}

function pose(shot,t) {
  const result = [shot.sample(t)];
  shot.root.updateMatrixWorld(true);
  shot.root.traverse(o=>result.push(...o.matrixWorld.elements));
  return result;
}

test('terminal: independent, reversible wheel, suspension, door and traveller poses', () => {
  const shot=setup(), {root,sample}=shot;
  try {
    const axle=root.getObjectByName('terminal-bus'), leaf=root.getObjectByName('terminal-door');
    const hub=root.getObjectByName('terminal-wheel'), cabin=root.getObjectByName('terminal-cabin');
    assert.equal(hub.geometry,fleet.wheels[0].geometry);
    assert.equal(carInstanceStats(shot.scene).members,0);
    const standard = fleet.group.userData.hulls[0];
    assert.notEqual(cabin.children[0].children[0].geometry,standard.geometry);
    assert.equal(cabin.children[0].children[0].material,standard.material);
    assert.ok(leaf.children.some(m=>m.geometry.attributes.cfx));
    const first=pose(shot,0), x=axle.position.x, spin=hub.rotation.x;
    sample(1.65);
    const braking=axle.position.x;
    assert.ok(x>braking && hub.rotation.x<spin);
    sample(2.58);
    assert.ok(cabin.rotation.x<0);
    sample(2.75);
    const stop=axle.position.x;
    assert.ok(braking>stop && braking-stop<3);
    assert.equal(hub.rotation.x,0);
    sample(2.9);
    assert.equal(Math.abs(leaf.rotation.y),0);
    const opening=pose(shot,3.25);
    assert.ok(Math.abs(leaf.rotation.y)>.65 && Math.abs(leaf.rotation.y)<.85);
    const bag=root.getObjectByName('terminal-suitcase');
    const before=bag.getWorldPosition(new THREE.Vector3());
    sample(3.6);
    assert.ok(Math.abs(leaf.rotation.y)>1.5);
    assert.ok(cabin.position.y<-.05);
    sample(5.2);
    assert.equal(axle.position.x,stop);
    assert.ok(bag.getWorldPosition(new THREE.Vector3()).z>before.z+1);
    assert.deepEqual(pose(shot,3.25),opening);
    assert.deepEqual(pose(shot,0),first);
  } finally {shot.dispose();}
});

for (const mobile of [false,true]) for (const reduced of [false,true])
test('terminal: continuous view, real player and car, clean exit '+(mobile?'mobile':'wide')+(reduced?' reduced':''), () => {
  const shot=setup(mobile,reduced);
  const {root,player,car,sample}=shot;
  const queue=['m05','f17','f01'].map(id=>root.getObjectByName('terminal-'+id));
  const camera = new THREE.PerspectiveCamera(45,mobile ? 390/844 : 16/9,.045,150);
  let last;
  try {
    for (let n=0;n<=567;n++) {
      const t=n/60;
      const {eye,target,fov}=sample(t);
      assert.ok([...eye,...target,fov].every(Number.isFinite));
      const postDistance=Math.hypot(eye[0]-22.1,eye[2]+135.3);
      assert.ok(postDistance>.27,'camera inside the timetable at '+t);
      for (const {position:p} of queue)
        assert.ok(Math.hypot(p.x-eye[0],p.z-eye[2])>1.05,'camera in crowd at '+t);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      camera.fov=Math.min(92,fov*(1+Math.max(0,1-camera.aspect/1.6)*.82));
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      if (last) {
        assert.ok(camera.position.distanceTo(last.eye)<.21,'camera position at '+t);
        assert.ok(camera.quaternion.angleTo(last.q)<.066,'camera angle at '+t);
      }
      last={eye:camera.position.clone(),q:camera.quaternion.clone()};
      if (n===312) {
        const subjects=[[25,0,-122],[25,1.8,-122],[car.x,1,car.z]];
        // Front and rear bumper corners from vehicles.js, Octavia IV.
        const s=Math.sin(car.heading),c=Math.cos(car.heading);
        for (const x of [-.85,.85]) for (const z of [-2.24,2.44])
          subjects.push([car.x+x*c+z*s,.56,car.z+z*c-x*s]);
        for (const [x,y,z] of subjects) {
          const v=new THREE.Vector3(x,player.y+y,z).project(camera);
          assert.ok(Math.abs(v.x)<.94 && Math.abs(v.y)<.94 && v.z<1,JSON.stringify(v));
        }
      }
      if (n===359 || n===516 || n===567) {
        root.updateMatrixWorld(true);
        const frustum=new THREE.Frustum().setFromProjectionMatrix(
          new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        root.traverseVisible(o=>{
          if (!o.isMesh) return;
          const box=new THREE.Box3().setFromObject(o);
          assert.ok(!frustum.intersectsBox(box),'in frame at '+t+' '+o.parent.name);
        });
      }
    }
    shot.changeCar({x:25,z:-119.2});
    assert.ok(sample(5.2).target[2]>-121);
    shot.changeCar(null);
    assert.equal(sample(5.2).target[0],25);
  } finally {shot.dispose();}
});

test('terminal: both doorways open through the real merged hull from sill to top', () => {
  const {root,sample,dispose}=setup();
  try {
    const body=root.getObjectByName('terminal-cabin');
    const ray=new THREE.Raycaster(new THREE.Vector3(),new THREE.Vector3(-1,0,0),0,1.08);
    for (const t of [2.9,3.6]) {
      sample(t);
      root.updateMatrixWorld(true);
      const shell=[];
      body.traverse(o=>{if(o.isMesh && o.geometry.attributes.cfx) shell.push(o);});
      assert.equal(shell.length,5);
      ray.ray.direction.set(-1,0,0).transformDirection(body.matrixWorld);
      for (const z of [-4.55,-.2]) for (const side of [-.21,.21]) {
        for (const y of [.51,1.23,1.81,2.14]) {
          ray.ray.origin.set(2,y,z+side).applyMatrix4(body.matrixWorld);
          assert.equal(ray.intersectObjects(shell,false).length>0,t===2.9,'door at '+[t,z,side,y]);
        }
      }
    }
  } finally {dispose();}
});

test('terminal: queued service keeps its space and the rig never moves live traffic', () => {
  const route=Object.freeze({kind:'bus',x:29,z:-131.8,speed:0});
  const cars=new Set([route]);
  const {root,sample,dispose}=setup(false,false,cars);
  try {
    const bus=root.getObjectByName('terminal-bus');
    const start=sample(0);
    assert.ok(start.eye[0]>38);
    // A change in live traffic after the cut must not shift the shot.
    cars.clear();
    assert.deepEqual(sample(0),start);
    const camera=new THREE.PerspectiveCamera();
    let last;
    for (let i=0;i<=567;i++) {
      const {eye,target}=sample(i/60);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      if (last) assert.ok(camera.quaternion.angleTo(last)<.066,'queued turn at '+i/60);
      last=camera.quaternion.clone();
      assert.ok(bus.getWorldPosition(new THREE.Vector3()).x>route.x+12);
    }
    assert.ok(Math.abs(sample(5.72).eye[0]-25)<1);
  } finally {dispose();}
});

test('terminal: skip before first frame and mid-shot releases only owned resources once', () => {
  for (const time of [null,2.4]) {
    const {root,scene,sample,dispose}=setup(true);
    if (time!==null) sample(time);
    const owned=new Set();
    root.traverse(o=>{
      if (!o.isMesh) return;
      owned.add(o.geometry);
      owned.add(o.material);
      if (o.isInstancedMesh) owned.add(o);
      if (o.skeleton) owned.add(o.skeleton);
      if (o.material.map) owned.add(o.material.map);
    });
    for (const resource of shared) owned.delete(resource);
    const calls=[];
    const unexpected=()=>assert.fail('released shared fleet geometry or material');
    for (const resource of shared) resource.addEventListener('dispose',unexpected);
    for (const o of owned) if (o.addEventListener) o.addEventListener('dispose',()=>calls.push(o));
    dispose();
    dispose();
    for (const resource of shared) resource.removeEventListener('dispose',unexpected);
    assert.equal(calls.length,new Set(calls).size);
    for (const o of owned) if (o.addEventListener) assert.ok(calls.includes(o));
    assert.equal(root.children.length,0);
    assert.equal(root.parent,scene);
  }
});

test('free opening holds the boarding lane only during the camera pass',async()=>{
  const service={x:28,z:-131.4,mesh:new THREE.Group()};
  const other={x:28,z:-126.5,mesh:new THREE.Group()};
  const shot=setup(false,false,[service,other],true);
  const {root,player,sample}=shot;
  try {
    const bus=root.getObjectByName('terminal-bus');
    const guest=root.getObjectByName('terminal-f17');
    const camera=new THREE.PerspectiveCamera();
    const at=sample(-7.6), initial=bus.position.x;
    assert.equal(service.mesh.visible,false);
    assert.equal(other.mesh.visible,true);
    await Promise.resolve();
    assert.equal(service.mesh.visible,true);
    assert.notDeepEqual(sample(0),at);
    assert.ok(initial-bus.position.x>26);
    const end=sample(9.45);
    const [x,y,z]=end.eye;
    assert.equal(x,player.pos.x);
    assert.ok(Math.abs(z-player.pos.z-5*Math.cos(.26))<1e-8);
    assert.ok(Math.abs(y-player.y-2.3-5*Math.sin(.26))<1e-8);
    assert.ok(Math.abs(end.target[1]-player.y-1.5)<1e-8);
    assert.equal(end.fov,55);
    let last;
    for(let i=-456;i<=567;i++){
      const t=i/60, {eye,target,far}=sample(t);
      if(t<=7.5) assert.equal(far,245);
      if(t>=9.2) assert.equal(far,undefined);
      camera.position.fromArray(eye);
      camera.lookAt(...target);
      const radius=Math.hypot(eye[0]-x,eye[2]-z+10.63);
      assert.ok(Math.abs(radius-10.63)<1e-8);
      if(last) {
        const step=camera.position.clone().sub(last.eye);
        const right=new THREE.Vector3(1,0,0).applyQuaternion(last.q);
        assert.ok(step.dot(right)>0,'rightward travel at '+t);
        assert.ok(step.y>=-1e-8 && step.y<.006,'level glide at '+t);
        assert.ok(step.length()<.064,'orbit step at '+t);
        assert.ok(camera.quaternion.angleTo(last.q)<.008,'orbit turn at '+t);
      }
      last={eye:camera.position.clone(),q:camera.quaternion.clone()};
      assert.ok(Math.hypot(eye[0]-22.1,eye[2]+135.3)>1.07,'clear timetable');
      if(i===0) assert.ok(guest.position.z>-132.7,'aboard before the lens leaves');
    }
    assert.equal(root.getObjectByName('terminal-platform').visible,false);
    sample(1);
    assert.equal(service.mesh.visible,false);
  } finally {shot.dispose();}
  assert.equal(service.mesh.visible,true);
  assert.equal(other.mesh.visible,true);
});

test('the coach hands off at the occupied berth or rolls clear of an empty one',async()=>{
  const service={kind:'bus',x:28.24,z:-131.46,mesh:new THREE.Group()};
  const occupied=setup(false,false,new Set([service]),true);
  const empty=setup(false,false,new Set(),true);
  try {
    const bus=shot=>shot.root.getObjectByName('terminal-bus');
    const door=empty.root.getObjectByName('terminal-door');
    for(const shot of [occupied,empty]) shot.sample(-.7);
    assert.ok(Math.abs(door.rotation.y)>1.4);
    for(const shot of [occupied,empty]) shot.sample(1.7);
    assert.equal(Math.abs(door.rotation.y),0);
    const start=bus(empty).position.x;
    const match=occupied.sample(3.19);
    assert.equal(service.mesh.visible,false);
    assert.equal(bus(occupied).position.x,service.x);
    assert.deepEqual(empty.sample(3.19),match);
    await Promise.resolve();
    occupied.sample(3.21);
    assert.equal(service.mesh.visible,true);
    assert.equal(occupied.root.getObjectByName('terminal-platform').visible,false);
    assert.ok(bus(empty).position.x<start-2);
    assert.equal(empty.root.getObjectByName('terminal-island').visible,false);
    assert.equal(empty.root.getObjectByName('terminal-platform').visible,true);
    empty.sample(8.55);
    assert.ok(bus(empty).position.x < 0);
    assert.equal(service.x,28.24);
  } finally {
    occupied.dispose();
    empty.dispose();
  }
});
