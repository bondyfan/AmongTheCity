import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import './car-canvas.mjs';
import { Armory } from '../js/armory.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { makeArms } = await import('../js/first-person/arms.js');
const { FirstPerson } = await import('../js/first-person/view.js');
const { readPistolHands } = await import('../js/first-person/pistol-hands.js');
const { driverHand } = await import('../js/webgpu/driver-hands.js');
const bytes = await readFile(new URL('../js/first-person/pistol-hands.bin',import.meta.url));
const palms = readPistolHands(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));

function fixture() {
  const view = new FirstPerson(), scene = new T.Scene(), camera = new T.PerspectiveCamera();
  const player = { speed: 0, walkT: 0, _cit: { look: {skin:0xc78766}, headTop:1.75 } };
  view.rig = makeArms(view.root,palms);
  const arms = new Armory();
  const step = () => {
    view.step(1/60,scene,camera,player,null,null,true,{visit:{},traceImpact:()=>null},
      { stance:false, _blocking:false },{arms});
    scene.updateMatrixWorld(true);
  };
  return { view, player, step, arms, rig:view.rig.arms };
}

test('the indexed Blender surfaces have closed seams, stable UVs and outward winding', () => {
  for (const {geometry,wrists} of palms) {
    const {index,attributes:a,morphAttributes:m} = geometry;
    assert(index.count/3 < 24000);
    assert.equal(a.uv.count,a.position.count);
    assert(a.uv.array.every(Number.isFinite));
    const edges = new Set(), n = a.position.count;
    for (let i=0;i<index.count;i+=3) {
      for (let j=0;j<3;j++) {
        const a=index.getX(i+j), b=index.getX(i+(j+1)%3);
        assert(a<n && b<n && a!==b);
        assert(!edges.has(a*n+b));
        edges.add(a*n+b);
      }
    }
    for (const key of edges) assert(edges.has((key%n)*n+Math.floor(key/n)));
    for (let i=0; i<wrists.length; i++) {
      const field = key => i ? m[key][i-1] : a[key];
      const p=field('position'), normal=field('normal'), color=field('color');
      for (const attr of [p,normal,color]) {
        assert.equal(attr.count,n);
        assert(attr.array.every(Number.isFinite));
      }
      const x=new T.Vector3(),y=new T.Vector3(),z=new T.Vector3();
      let volume=0;
      for(let j=0;j<index.count;j+=3) {
        x.fromBufferAttribute(p,index.getX(j));
        y.fromBufferAttribute(p,index.getX(j+1));
        z.fromBufferAttribute(p,index.getX(j+2));
        volume+=x.dot(y.cross(z))/6;
      }
      assert(volume>.0002 && volume<.0009, 'hand volume '+volume);
      for (let j=0;j<n;j++)
        assert(Math.abs(x.fromBufferAttribute(normal,j).length()-1)<.01, 'normal '+i+' '+j);
    }
  }
});

test('WebGPU uses the posed fingers and the independent left winding outside a car', () => {
  const {step,view,rig:[left,right]}=fixture();
  step();
  assert.equal(left.hand.geometry,right.hand.geometry);
  assert.equal(left.hand.geometry.userData.poseHand,true);
  const g=driverHand(left.hand);
  const base=left.hand.geometry;
  assert.equal(g.index.array[1],base.index.array[0]);
  assert.notDeepEqual(g.attributes.position.array,base.attributes.position.array);
  assert.equal(view.root.children.length,6);
});

test('the support hand and wrist follow the magazine, slide and reload clock without moving the P12', () => {
  const {step,arms,view,rig:[left,right]}=fixture();
  arms.equip(1);
  arms.step(1,{});
  step();
  const { root, moving, magazine } = view.indoor.model;
  const relative = obj => root.worldToLocal(obj.getWorldPosition(new T.Vector3()));
  const active = driverHand(left.hand);
  const initial = active.attributes.position.array.slice();
  assert.equal(active.attributes.uv,palms[0].geometry.attributes.uv);
  assert.equal(right.hand.geometry,palms[1].geometry);
  assert(!right.hand.geometry.userData.poseHand);
  const version=active.attributes.position.version;
  step();
  assert.equal(driverHand(left.hand).attributes.position.version,version);
  for (let i=0;i<=200;i++) {
    const k=i/200;
    arms.reload=arms.gun.reload*(1-k);
    const before=[arms.reload,arms.ammo.rounds];
    step();
    assert.deepEqual([arms.reload,arms.ammo.rounds],before);
    assert(relative(right.hand).length()<1e-6);
    assert.equal(driverHand(left.hand),active);
    const weights=left.hand.morphTargetInfluences;
    assert(weights.every(x=>x>=0 && x<=1));
    assert(weights.reduce((a,b)=>a+b,0)<=1.00001);
    for(const arm of [left,right]) {
      const target=arm.hand.localToWorld(arm.anchor.clone());
      assert(target.distanceTo(arm.fore.getWorldPosition(new T.Vector3()))<1e-6);
    }
    if(k>.20 && k<.59) {
      const heel=new T.Vector3(0,-.0695,.017).applyQuaternion(magazine.quaternion).add(magazine.position);
      assert(heel.distanceTo(relative(left.hand))<1e-6);
    }
    if(k>.78 && k<.88) {
      assert(Math.abs(relative(left.hand).z-moving.position.z-.022)<1e-6);
      assert(Math.abs(weights[2]-1)<1e-6);
    }
  }
  assert.deepEqual(active.attributes.position.array,initial);
  arms.reload=arms.gun.reload*.28;
  step();
  for (const slot of [0,2,1,0]) {
    arms.equip(slot);
    step();
    assert.equal(view.root.children.length,slot?7:6);
    assert.equal(!!left.grip,slot===1);
    if(slot!==1) {
      assert.equal(right.hand.geometry,left.hand.geometry);
      assert.equal(right.hand.morphTargetDictionary.wheel,4);
      assert.equal(left.hand.material.map,null);
    }
  }
});

test('a short sleeve leaves a tapered bare forearm and preserves the character colour', () => {
  const {step,player,arms,rig:[left]}=fixture();
  arms.equip(1);
  step();
  const cuff=left.fore.geometry;
  for (const mesh of [left.hand,left.fore]) assert(mesh.material.map.image.data instanceof Uint8Array);
  assert.notEqual(left.hand.material,left.fore.material);
  player._cit={look:{skin:0x704635},clothes:{tee:{color:0x883344}}};
  step();
  assert.equal(left.hand.material,left.fore.material);
  assert.notEqual(left.fore.geometry,cuff);
  assert(left.hand.material.color.r<.3);
});
