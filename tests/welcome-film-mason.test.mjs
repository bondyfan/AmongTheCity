import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { GRADE, inYard } from '../js/pernerka/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { buildPernerka } = await import('../js/pernerka/world.js');
const { createShot } = await import('../js/welcome/film/mason/index.js');
const vec = (x,y,z) => new T.Vector3(x,y,z);

function setup({mobile=false,reduced=false,extended=false,site=true}={}) {
  const root = new T.Group(), scene = new T.Scene();
  scene.add(root);
  root.visible=false;
  const camera = new T.PerspectiveCamera(51,16/9,.1,1400);
  camera.position.set(1,2,3);
  const yard=buildPernerka();
  scene.add(yard);
  const ctx = {camera,scene,world:site ? {pernerka:{root:yard}} : {}};
  const shot = createShot({ctx,root,mobile,reduced,extended,ground:()=>213.5});
  const get = name => root.getObjectByName('mason-'+name);
  function frame(t) {
    const view=shot.sample(t);
    scene.updateMatrixWorld(true);
    assert.ok([...view.eye,...view.target,view.fov].every(Number.isFinite));
    return view;
  }
  return {root,scene,camera,shot,get,frame};
}

test('mason: free cut starts and ends under load, with real-time rotation, dust and camera',()=>{
  const free=setup({extended:true}), original=setup();
  for (let i=0;i<=37;i++) {
    const t=i/20, view=free.frame(t), ref=original.frame(t+.79);
    for (const key of ['eye','target']) assert.ok(vec(...view[key]).distanceTo(vec(...ref[key]))<1e-8);
    assert.ok(Math.abs(view.fov-ref.fov)<1e-8);
    const bit=free.get('bit');
    assert.ok(bit.getWorldPosition(vec()).x>free.get('pernerka').position.x);
    assert.ok(Math.abs(bit.rotation.x-original.get('bit').rotation.x)<1e-8);
    assert.ok(free.get('hole').visible && free.get('chips').visible && free.get('dust').visible);
  }
  assert.deepEqual(free.frame(3.7),free.frame(1.85));
  assert.deepEqual(free.frame(-.1),free.frame(0));
  free.shot.dispose();
  original.shot.dispose();
});

test('mason: reduced motion retains the approach and withdrawal even with the opening flag',()=>{
  const {frame,get,shot}=setup({extended:true,reduced:true});
  const first=frame(0);
  assert.ok(!get('hole').visible);
  frame(2.64);
  assert.ok(get('chips').visible);
  assert.deepEqual(frame(3.7),first);
  assert.ok(get('hole').visible && !get('chips').visible && !get('dust').visible);
  shot.dispose();
});

test('mason: working deck, actual bit contact, recoil and withdrawal before inspection',()=>{
  const {root,get,frame,shot,camera,scene}=setup();
  const tip=get('bit'), hole=get('hole'), wall=scene.getObjectByName('Pernerka / box');
  const deck=get('pernerka').position;
  assert.ok(inYard(deck.x,deck.z) && Math.abs(deck.y-(GRADE-.22))<.00001);
  const point=()=>tip.getWorldPosition(vec());
  frame(.61);
  const mark=hole.getWorldPosition(vec());
  mark.x=deck.x;
  const ray = new T.Raycaster(mark.clone().add(vec(-.4,0,0)),vec(1,0,0));
  const hit=ray.intersectObject(wall)[0];
  assert.equal(hit.instanceId,get('pernerka').userData.column);
  assert.ok(hit.point.distanceTo(mark)<.0001);
  const feet=new T.Raycaster(deck.clone().add(vec(-.84,.5,0)),vec(0,-1,0));
  assert.equal(feet.intersectObject(wall)[0].instanceId,get('pernerka').userData.slab);
  assert.ok(point().x<mark.x && !hole.visible && !get('chips').visible);
  let min=1, max=-1, recoil=0;
  for(let i=0;i<=370;i++) {
    frame(i/100);
    const p=point().sub(mark);
    if (i>=62 && i<=285) {
      assert.ok(p.x>=-1e-6 && p.x<.071 && Math.hypot(p.y,p.z)<1e-6);
      min=Math.min(min,p.x);
      max=Math.max(max,p.x);
      recoil=Math.max(recoil,Math.abs(get('drill').rotation.z));
      assert.ok(get('dust').visible && get('chips').visible);
    }
    // Both live citizen wrist bones must meet the gloved grips.
    for(const [side,x,y,z] of [[1,-.545,-.116,.037],[-1,-.338,-.126,-.037]]) {
      const wrist=vec(x,y,z).applyMatrix4(get('drill').matrixWorld);
      const end=get('wrist-'+side).getWorldPosition(vec());
      assert.ok(end.distanceTo(wrist)<.0001,'wrist '+side+' at '+i);
    }
  }
  assert.ok(max-min>.05 && recoil>.004);
  frame(2.85);
  const angle=tip.rotation.x;
  frame(3.04);
  assert.ok(point().x<mark.x && point().y===mark.y && tip.rotation.x===angle);
  assert.ok(get('dust').visible);
  frame(3.7);
  assert.ok(point().y<mark.y-.03 && hole.visible);
  assert.ok(!get('dust').visible && !get('chips').visible);
  assert.ok(!root.visible && camera.position.equals(vec(1,2,3)) && camera.fov===51);
  shot.dispose();
});

test('mason: live debris is finite and stays within the mobile particle budget',()=>{
  const counts=[];
  for (const [mobile,reduced] of [[false,false],[true,false],[true,true]]) {
    const {root,get,frame,shot}=setup({mobile,reduced});
    let peak=0;
    for (let i=0;i<=74;i++) {
      frame(i/20);
      peak=Math.max(peak,get('chips').count+get('dust').count);
      root.traverse(o=>{
        assert.ok(o.matrixWorld.elements.every(Number.isFinite));
        if (o.instanceMatrix) assert.ok(o.instanceMatrix.array.every(Number.isFinite));
      });
    }
    counts.push(peak);
    shot.dispose();
  }
  assert.ok(counts[0]>counts[1] && counts[1]<=40 && counts[1]>counts[2] && counts[2]>0);
});

test('mason: rewinding restores visible matrices and particle trajectories, reduced camera stays fixed',()=>{
  for (const reduced of [false,true]) {
    const {frame,get,root,shot}=setup({mobile:true,reduced,site:false});
    assert.ok(Math.abs(get('pernerka').position.y-(GRADE-.22))<.00001);
    function snapshot(t) {
      const view=frame(t), state=[view];
      root.traverse(o=>{
        state.push(o.matrixWorld.toArray(),o.visible);
        if (o.instanceMatrix) state.push(o.count,...o.instanceMatrix.array.slice(0,16*o.count));
      });
      return state;
    }
    const before=snapshot(1.47);
    const end=frame(3.7);
    if (reduced) assert.deepEqual(end,before[0]);
    else assert.notDeepEqual(end,before[0]);
    frame(.27);
    assert.deepEqual(snapshot(1.47),before);
    shot.dispose();
  }
});

test('mason: framing keeps the bore in and the citizen face out on desktop and phone',()=>{
  const {camera,get,frame,shot}=setup({mobile:true});
  const probe=new T.PerspectiveCamera();
  for (const aspect of [16/9,390/844,1,844/390]) {
    camera.aspect=aspect;
    for (let i=0;i<=37;i++) {
      const {eye,target,fov}=frame(i/10);
      probe.position.fromArray(eye);
      probe.lookAt(...target);
      probe.aspect=aspect;
      probe.fov=Math.min(92,fov*(1+Math.max(0,1-aspect/1.6)*.82));
      probe.updateProjectionMatrix();
      probe.updateMatrixWorld();
      for (const name of ['hole','bit']) {
        const p=get(name).getWorldPosition(vec()).project(probe);
        assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<1,
          [name,i,aspect,p.toArray()].join(' '));
      }
      const head=get('helmet').parent.getWorldPosition(vec()).project(probe);
      assert.ok(Math.abs(head.x)>1 || Math.abs(head.y)>1 || Math.abs(head.z)>1,'head in frame');
    }
  }
  shot.dispose();
});

test('mason: early and repeated disposal releases each owned resource only once',()=>{
  for (const t of [null,1.3]) {
    const {root,scene,shot,frame}=setup();
    if (t!==null) frame(t);
    const outside=new T.Mesh();
    root.add(outside);
    const released=new Map();
    root.traverse(o=>{
      if (!o.isMesh || o===outside) return;
      for (const res of [o.geometry,o.material,o.material.map,o.isInstancedMesh && o]) {
        if (!res || released.has(res)) continue;
        released.set(res,0);
        res.addEventListener('dispose',()=>released.set(res,released.get(res)+1));
      }
    });
    shot.dispose();
    shot.dispose();
    assert.ok(root.parent===scene && root.children.length===1 && outside.parent===root);
    assert.ok(released.size>20 && [...released.values()].every(n=>n===1));
    outside.material.dispose();
    outside.geometry.dispose();
  }
});
