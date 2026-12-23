import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE = await import('three');
const { GLTFLoader } = await import('../libs/GLTFLoader.js');
const { createLayer } = await import('../js/miru-ultra/people.js');
const { SLOT } = await import('../js/characters/skeletonmap.js');
const { makeHuman } = await import('../js/characters/human.js');
const { prepareAvatar, addClipSource, setRoles } = await import('../js/characters/avatars.js');
const { readClipFile } = await import('../js/characters/rawclips.js');
const { PLAYER_SCALE } = await import('../js/config.js');
const { SEAT_H } = await import('../js/furniture.js');

const asset = path => readFileSync(new URL('../public/assets/people/'+path,import.meta.url));
const manifest = JSON.parse(asset('manifest.json'));
const bytes = path => new Uint8Array(asset(path)).buffer;
const bank = readClipFile(bytes(manifest.clipFile));
addClipSource(bank);
setRoles(manifest.roles,manifest.clips);
async function avatar(id) {
  const meta = manifest.avatars.find(a=>a.id===id);
  const { scene } = await new GLTFLoader().parseAsync(bytes(meta.file),'');
  const parts=[];
  scene.traverse(mesh=>{
    if (!mesh.isSkinnedMesh || mesh.name.startsWith('far')) return;
    const name=mesh.name.startsWith('near_hair') ? 'hair' : mesh.name.startsWith('near_head') ? 'head' : 'body';
    parts.push({ name, mesh });
  });
  return prepareAvatar({ scene, parts, id, meta, sex:meta.sex, faces:manifest.faces, family:manifest.family,
    material:new THREE.MeshStandardMaterial() });
}
const man = await avatar('m08'), woman = await avatar('f02'), custom = await avatar('m01');

function joint(c,slot,skin=c.parts.cluster.skeleton) {
  const r = c.avatar.rig, index = r.slotBone[SLOT[slot]];
  return new THREE.Vector3().fromArray(r.worldP,index*3)
    .applyMatrix4(new THREE.Matrix4().fromArray(skin.boneMatrices,index*16));
}

function setup(head, worn, body=man) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const local = makeHuman(body,{uid:'local',worn},{near:true,calm:true,head});
  const peds = [-1670569263,1970320319].map((pid,i)=>{
    const cit=makeHuman(woman,{prop:i ? null : 'phone'},{near:true,calm:true,seed:.3+i*.2});
    cit.group.position.x=i*2;
    cit.sitPose(1,0);
    const sitDrop = woman.rig.dims.hipY*PLAYER_SCALE-SEAT_H-.1;
    return {pid, cit, pose:2, sitDrop, state:'walk'};
  });
  const cast=[local,...peds.map(p=>p.cit)];
  for (const c of cast) {
    c.group.scale.setScalar(PLAYER_SCALE);
    scene.add(c.group);
    c.pose();
  }
  const ctx = { scene, camera, player:{mesh:local.group,_cit:local,grounded:true},
    peds:{peds,now:()=>30635748}, dt:.05, now:1000, weight:1 };
  const layer=createLayer(ctx);
  function draw(n=1) {
    for(let i=0;i<n;i++) {
      ctx.now+=50;
      layer.update(ctx);
    }
    scene.updateMatrixWorld(true);
    for(const c of cast) for(const m of c.group.children) {
      if (m.isSkinnedMesh && m.geometry.attributes.feature) {
        m.material.onBeforeRender(null,scene,camera,m.geometry,m);
      }
    }
  }
  return { local, peds, cast, ctx, layer, draw, close() { layer.dispose(); for(const c of cast) c.dispose(); } };
}

test('m01 keeps a single layer of detail close to the hairline during a run',t=>{
  const f=setup(null,0,custom);
  t.after(()=>f.close());
  const c=f.local, mesh=c.parts.cluster;
  c.walk(1,1,0,1.4);
  c.pose();
  f.draw();
  const locks=mesh.getObjectByName('Prameny vlasů');
  const shader={vertexShader:THREE.ShaderChunk.meshphysical_vert,fragmentShader:THREE.ShaderChunk.meshphysical_frag,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/if \(seamCut\.z .*vSeamBind\.w .*\) discard/);
  // The head includes the solid haircut, without the separate flyaway cards.
  const {index,attributes}=custom.geometry, [first,count]=custom.ranges.head;
  const bounds=new THREE.Box3(), point=new THREE.Vector3();
  for (let i=first;i<first+count;i++) {
    bounds.expandByPoint(point.fromBufferAttribute(attributes.position,index.getX(i)));
  }
  locks.geometry.computeBoundingBox();
  assert.ok(bounds.expandByScalar(.009).containsBox(locks.geometry.boundingBox));
  for (const [distance,visible] of [[2,true],[22,false],[2,true]]) {
    f.ctx.camera.position.x=distance;
    f.draw();
    assert.equal(locks.visible,visible);
    assert.equal(shader.uniforms.seamCut.value.z,Number(visible));
  }
  f.layer.dispose();
  assert.equal(locks.parent,null);
  assert.equal(mesh.geometry,custom.geometry);
});

test('standing pose keeps the original clip, sockets and planted feet and bends both elbows',t=>{
  const f=setup();
  t.after(()=>f.close());
  const c=f.local, mesh=c.parts.cluster, source=mesh.skeleton;
  const before=source.boneMatrices.slice(), socket=c.parts.handR.matrix.clone();
  f.draw(40);
  assert.equal(c.clipKey,'idle');
  assert.ok(joint(c,'hips').x-joint(c,'hips',source).x>.046);
  for (const s of ['L','R']) {
    assert.ok(joint(c,'foot'+s).distanceTo(joint(c,'foot'+s,source))<.0005);
    assert.ok(joint(c,'hand'+s).y>joint(c,'hips').y+.10);
    assert.ok(Math.abs(joint(c,'lowerArm'+s).x-joint(c,'hips').x)>.30);
    assert.ok(Math.abs(joint(c,'upperArm'+s).distanceTo(joint(c,'lowerArm'+s))-c.avatar.rig.dims.upper)<.002);
  }
  assert.ok(mesh.skeleton!==source);
  assert.deepEqual(source.boneMatrices,before);
  assert.ok(socket.equals(c.parts.handR.matrix));
  assert.ok(mesh.castShadow && mesh.receiveShadow);
  assert.ok(mesh.geometry.index.count>c.avatar.geometry.index.count);
  const weights=mesh.geometry.attributes.skinWeight.array;
  for(let i=0;i<weights.length;i+=4) assert.ok(Math.abs(weights[i]+weights[i+1]+weights[i+2]+weights[i+3]-1)<.0001);
  c.walk(1,1,0,1.4);
  c.pose();
  f.draw(20);
  assert.equal(c.clipKey,'move');
  assert.deepEqual(mesh.skeleton.boneMatrices,source.boneMatrices);
  assert.equal(mesh.children.filter(o=>o.name==='Prameny vlasů').length,1);
});

test('both sitting clips have sole contact and free hands above the skirt, with the original phone at the ear',t=>{
  const f=setup();
  t.after(()=>f.close());
  f.ctx.scene.updateMatrixWorld(true);
  const [a,b]=f.peds, phone=a.cit.parts.handR.children[0], matrix=phone.matrix.clone();
  f.draw(30);
  for(const p of f.peds) {
    const c=p.cit, floor=p.sitDrop/PLAYER_SCALE, seat=floor+SEAT_H/PLAYER_SCALE;
    assert.equal(c.clipKey,'sit');
    assert.ok(joint(c,'hips').y>seat+.14);
    for(const s of ['L','R']) {
      const foot=joint(c,'foot'+s);
      assert.ok(Math.abs(foot.y-c.avatar.rig.dims.ankleY-floor-.03)<.003);
      assert.ok(foot.z<-.22);
      if (s==='R' && c.prop) continue;
      const wrist=joint(c,'hand'+s);
      assert.ok(wrist.y>seat+.16 && wrist.y<seat+.26);
      assert.ok(wrist.z<-.13);
    }
  }
  assert.ok(joint(a.cit,'footL').distanceTo(joint(b.cit,'footL'))>.10);
  const center=new THREE.Vector3(0,-.085,-.004).applyMatrix4(phone.matrixWorld);
  const ear=new THREE.Vector3(.08,1.604,.041).applyMatrix4(new THREE.Matrix4()
    .fromArray(a.cit.parts.cluster.skeleton.boneMatrices,woman.rig.slotBone[SLOT.head]*16))
    .applyMatrix4(a.cit.parts.cluster.matrixWorld);
  assert.ok(center.distanceTo(ear)<.043);
  assert.ok(matrix.equals(phone.matrix));
  assert.ok(joint(a.cit,'handR').y>joint(a.cit,'neck').y-.05);
  a.state='held';
  f.draw();
  assert.ok(a.cit.parts.cluster.geometry===woman.geometry);
});

test('High, re-entry and leaving the street release the private skin, styles, hair and phone override',t=>{
  const f=setup();
  t.after(()=>f.close());
  const original=f.cast.map(c=>{
    const { geometry, skeleton, material, receiveShadow, onBeforeRender }=c.parts.cluster;
    return {geometry,skeleton,material,receiveShadow,onBeforeRender};
  });
  const phone=f.peds[0].cit.parts.handR.children[0], order=phone.renderOrder;
  function verify() {
    for(let i=0;i<f.cast.length;i++) {
      const mesh=f.cast[i].parts.cluster;
      for(const [key,value] of Object.entries(original[i])) assert.ok(mesh[key]===value,key);
      assert.equal(mesh.children.length,0);
    }
    assert.equal(phone.renderOrder,order);
  }
  f.draw(24);
  let released=0;
  f.local.parts.cluster.geometry.addEventListener('dispose',()=>released++);
  f.ctx.camera.position.x=80;
  f.draw();
  verify();
  assert.equal(released,1);
  f.ctx.camera.position.x=0;
  f.draw(20);
  assert.ok(f.local.parts.cluster.geometry!==man.geometry);
  f.layer.dispose();
  f.layer.dispose();
  verify();
});

test('a different head and a selected outfit survive the visit, actions yield to the game',t=>{
  const f=setup(custom,9);
  t.after(()=>f.close());
  const c=f.local, mesh=c.parts.cluster, original=mesh.material, source=mesh.skeleton;
  const head=c.group.children.find(o=>o.isSkinnedMesh && o!==mesh);
  const originalHead=head.skeleton;
  f.draw(30);
  assert.ok(head.skeleton.boneMatrices.every(Number.isFinite));
  assert.equal(c.headAvatar.id,'m01');
  assert.equal(c.worn,9);
  const shader={vertexShader:THREE.ShaderChunk.meshphysical_vert,fragmentShader:THREE.ShaderChunk.meshphysical_frag,uniforms:{}};
  mesh.material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.seamDye.value.x,0);
  assert.equal(shader.uniforms.seamFace.value.w,0);
  assert.deepEqual(shader.uniforms.style.value.toArray(),[1,8,0]);
  assert.equal((shader.vertexShader.match(/attribute float feature;/g)??[]).length,1);
  f.ctx.player.aimLock=true;
  f.draw();
  assert.deepEqual(mesh.skeleton.boneMatrices,source.boneMatrices);
  f.layer.dispose();
  assert.ok(originalHead===head.skeleton && mesh.material===original);
});
