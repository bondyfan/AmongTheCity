import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { GLTFLoader } = await import('../libs/GLTFLoader.js');
const { prepareAvatar } = await import('../js/characters/avatars.js');
const { makeHuman } = await import('../js/characters/human.js');
const { makeCitizen } = await import('../js/citizen.js');
const { SLOT } = await import('../js/characters/skeletonmap.js');
const { solesFor, readVertex } = await import('../js/characters/sole.js');
const { poseBike, standUp } = await import('../js/bikeroom.js');
const { MX } = await import('../js/motocross/spec.js');
const { MotoFleet } = await import('../js/motocross/model.js');

const bike = options => ({type:MX,x:0,y:0,z:0,pitch:0,heading:0,stand:0,crank:.18,v:15,
  roll:0,steer:0,spin:0,...options});

async function rider(id) {
  const file = await readFile(new URL('../public/assets/people/avatars/'+id+'.glb', import.meta.url));
  const {scene} = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
  const parts = [];
  scene.traverse(mesh => {
    if (mesh.isSkinnedMesh && !mesh.name.startsWith('far')) parts.push({name:mesh.name.split('_')[1],mesh});
  });
  const av = prepareAvatar({scene,id,parts,sex:id[0],material:new T.MeshStandardMaterial()});
  return makeHuman(av, {height:1.75}, {near:true,calm:true,sharp:false});
}

// The rig is drawn from detached skin matrices. Check the real hand and
// shoe rather than the invisible pose driver's approximate shoulder socket.
function skin(c, b) {
  c.pose();
  const r = c.avatar.rig, mesh = c.parts.cluster, k = mesh.scale.y * c.group.scale.y / b.scale;
  const matrix = i => new T.Matrix4().fromArray(mesh.skeleton.boneMatrices, 16*i);
  const point = i => new T.Vector3().fromArray(r.worldP, 3*i).applyMatrix4(matrix(i)).multiplyScalar(k);
  const slot = name => point(r.slotBone[SLOT[name]]);
  function palm(side, sign) {
    const knuckle = digit => point(r.names.indexOf('Bip01_'+side+'_Finger'+digit));
    const wrist = slot('hand'+side), index = knuckle(1), little = knuckle(4);
    const mid = index.clone().lerp(little,.5).lerp(wrist,.25);
    const n = new T.Vector3().crossVectors(mid.clone().sub(wrist),index.sub(little)).normalize();
    return mid.addScaledVector(n, -.035*sign);
  }
  function sole(side) {
    const foot = r.slotBone[SLOT['foot'+side]];
    const q = new T.Quaternion().setFromRotationMatrix(matrix(foot));
    return new T.Vector3(0,-r.dims.ankleY*k,-.087).applyQuaternion(q).add(point(foot));
  }
  function footHeight() {
    const vertex = new T.Vector3(), attr = c.avatar.geometry.attributes;
    let height = Infinity;
    for (const id of solesFor(c.avatar)[0]) {
      readVertex(attr,mesh.skeleton.boneMatrices,id,vertex);
      height = Math.min(height,k * (vertex.y*Math.cos(b.roll) - vertex.x*Math.sin(b.roll)));
    }
    return height;
  }
  return {slot,palm,sole,footHeight};
}

for (const id of ['m01','f01']) test(id+' grasps both turning sleeves and stands on the footrests', async t => {
  const c = await rider(id), fleet = new MotoFleet(new T.Scene());
  c.group.scale.setScalar(.9);
  t.after(() => c.dispose());
  for (const pose of [
    {v:0,stand:1,roll:-.08,crank:0}, {v:0,stand:1,roll:-.08,crank:0,steer:.665},
    {v:4,steer:.57,roll:.28,brake:1}, {v:4,steer:-.57,roll:-.28,brake:1},
    {throttle:1,weight:.05}, {roll:-.37,steer:-.09}, {roll:.37,steer:.09,throttle:1},
    {brake:1}, {crank:.78}, {air:true,crank:1}, {impact:6,spring:-.11,crank:.82},
  ]) {
    const b = bike(pose);
    poseBike(c,b,1/60);
    fleet.begin(); fleet.put(b);
    const fork = fleet.slots[0].fork;
    fork.updateMatrix();
    const sk = skin(c,b);
    for (const side of ['L','R']) {
      const sign = side === 'R' ? 1 : -1;
      const grip = new T.Vector3(sign*.352,1.1955,-.328).applyMatrix4(fork.matrix);
      const gap = sk.palm(side,sign).distanceTo(grip);
      assert.ok(gap < .012, side+' palm error '+gap+' '+JSON.stringify(pose));
      if (b.stand && sign < 0) {
        const height = sk.footHeight();
        assert.ok(Math.abs(height)<.016, 'left toe above ground '+height);
        continue;
      }
      const peg = new T.Vector3(sign*.228,.384,.004);
      assert.ok(sk.sole(side).distanceTo(peg)<.002, side+' sole '+JSON.stringify(pose));
      assert.ok(sign * sk.slot('lowerLeg'+side).x>.21, 'knee outside radiator');
    }
  }
});

test('flat snow keeps the rider seated with bent knees even under power', async t => {
  const c = await rider('m06');
  t.after(() => c.dispose());
  for (const throttle of [0,1]) {
    const b = bike({v:9,crank:1.04,snow:.97,throttle,weight:.054*throttle});
    poseBike(c,b,1/60);
    const sk = skin(c,b);
    const hip = sk.slot('upperLegL');
    assert.ok(hip.z > .13 && hip.z < .25, 'hip over the saddle '+hip.z);
    assert.ok(c.parts.kneeL.rotation.x < -1.2, 'left knee flexes over the peg');
    // Sample the actual skin against the centre strip of the saddle in model.js.
    const mesh = c.parts.cluster, k = mesh.scale.y * c.group.scale.y / b.scale;
    const attr = c.avatar.geometry.attributes, p = new T.Vector3();
    let gap = Infinity;
    for (let i=0;i<attr.position.count;i++) {
      readVertex(attr,mesh.skeleton.boneMatrices,i,p).multiplyScalar(k);
      if (Math.abs(p.x)>.075 || p.z<0 || p.z>.34 || p.y<.85) continue;
      const top = .969 + Math.max((p.z-.095)*.107,(.095-p.z)*.072);
      gap = Math.min(gap,p.y-top);
    }
    assert.ok(gap > -.04 && gap < .015, 'seat clearance '+gap);
  }
});

test('throttle, braking and turn response use elapsed time, not the number of frames', () => {
  function trace(fps) {
    const c = makeCitizen({archetype:'f30'}), j = c.parts;
    const b = bike({});
    poseBike(c,b);
    const points = [];
    for (const state of [{throttle:1}, {roll:-.32,steer:-.18}, {throttle:0,brake:1,roll:0,steer:0}]) {
      Object.assign(b,state);
      for (let i=0;i<fps/5;i++) poseBike(c,b,1/fps);
      const shoulder = j.armL.getWorldPosition(new T.Vector3());
      const before = j.armL.quaternion.clone();
      poseBike(c,b,0);
      assert.ok(j.armL.quaternion.angleTo(before)<1e-6);
      points.push(shoulder);
    }
    c.dispose();
    return points;
  }
  const slow = trace(20), fast = trace(120);
  for (let i=0;i<slow.length;i++) assert.ok(slow[i].distanceTo(fast[i])<.001);
});

test('load, terrain and steering change the pose, the steady bike stays still', () => {
  const c = makeCitizen({archetype:'m30'}), j = c.parts;
  const b = bike({});
  function settle(change, n=100) {
    Object.assign(b,change);
    for(let i=0;i<n;i++) poseBike(c,b,1/60);
    const head = j.head.getWorldPosition(new T.Vector3());
    const helmet = j.head.getWorldQuaternion(new T.Quaternion());
    return {head,helmet,hip:j.body.position.clone(),bend:j.elbowR.rotation.x};
  }
  const base = settle({});
  const same = settle({});
  assert.ok(base.head.distanceTo(same.head)<1e-8);
  const gas = settle({throttle:1,weight:.054});
  const braking = settle({throttle:0,weight:-.09,brake:1});
  assert.ok(gas.head.z < base.head.z-.06 && braking.head.z > base.head.z+.06);
  assert.ok(gas.hip.z < base.hip.z && braking.hip.z > base.hip.z);
  assert.ok(Math.abs(gas.bend-braking.bend)>.1);
  const left = settle({weight:0,brake:0,roll:-.37,steer:-.1});
  const first = settle({roll:.37,steer:.1},1);
  const right = settle({});
  assert.ok(left.hip.x<-.03 && first.hip.x<0 && right.hip.x>.03);
  assert.ok(Math.abs(left.head.x+right.head.x)<.001);
  assert.ok(Math.abs(new T.Euler().setFromQuaternion(right.helmet,'YXZ').z)<.17);
  for (const pitch of [-.35,.35]) {
    const hill = settle({roll:0,steer:0,pitch});
    assert.ok(hill.helmet.angleTo(base.helmet)<.15);
  }
  const rough = settle({pitch:0,crank:.8});
  const bump = settle({spring:.04},1);
  assert.ok(bump.hip.y < rough.hip.y - .008);
  const airborne = settle({air:true,crank:1,spring:0});
  const contact = settle({air:false,impact:5,spring:-.08},1);
  const recovery = settle({impact:0,spring:0,crank:.18});
  assert.ok(rough.hip.y>base.hip.y && rough.hip.y<base.hip.y+.02);
  assert.ok(airborne.hip.y>rough.hip.y+.08);
  assert.ok(contact.hip.y<airborne.hip.y-.012 && contact.head.y<airborne.head.y);
  assert.ok(recovery.head.distanceTo(base.head)<1e-5);
  standUp(c,0);
  assert.ok(!c.group.getObjectByName('MX helmet'));
  for(const node of [j.footL,j.footR,j.handL,j.handR])
    assert.ok(node.quaternion.angleTo(new T.Quaternion())<1e-7);
  assert.equal(j.body.position.length(),0);
  c.dispose();
});
