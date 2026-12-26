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

const { SceneDraws, STRIDE } = await import('../js/webgpu/scene.js');
const { GARMENT, HELD_WEAPON } = await import('../js/webgpu/garments.js');
const { ResourceCache } = await import('../js/webgpu/geometry.js');
const { poseBike, standUp } = await import('../js/bikeroom.js');
const { MX } = await import('../js/motocross/spec.js');
const { BIKES } = await import('../js/bikemodel.js');
const { Hands } = await import('../js/handguns.js');
const { ARMS } = await import('../js/armory.js');

// Exercise the actual WebGPU traversal. Calling cit.pose() or the material
// ourselves would miss the frozen private palette and detached accessories.
function gpuCast(t,body=custom,head=null,worn=0) {
  const old=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  const device={createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){}}};
  const draws=new SceneDraws(), cache=new ResourceCache();
  const f=setup(head,worn,body), c=f.local, mesh=c.parts.cluster, source=mesh.skeleton;
  const frame=Object.assign(f.ctx,{renderer:{info:{render:{frame:10}}},settings:{},sky:{},climate:{}});
  frame.now=performance.now()+10;
  t.mock.method(performance,'now',()=>frame.now);
  t.after(()=>{
    f.close();
    cache.dispose();
    if(old===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=old;
  });
  function render(distance=3) {
    frame.camera.position.set(0,1,distance);
    frame.now+=90;
    f.layer.update(frame);
    draws.prepare(frame,cache,device);
    const first=draws.opaque.find(d=>d.material===mesh.material)?.first;
    assert.ok(first!=null);
    if(mesh.material.userData.garment) assert.equal(draws.instances[STRIDE*first+27],GARMENT);
    const start=(draws.instances[STRIDE*first+33]-1)*16;
    const palette=draws.bones.slice(start,start+body.rig.n*16);
    assert.ok(palette.every(Number.isFinite));
    assert.deepEqual(palette,source.boneMatrices.slice(0,palette.length));
    return {boneMatrices:palette};
  }
  return {c,mesh,frame,source,render,draws,f};
}

function palmCentre(c,skin,side,scale) {
  const rig=c.avatar.rig;
  function finger(n) {
    const i=rig.names.indexOf('Bip01_'+side+'_Finger'+n);
    return new THREE.Vector3().fromArray(rig.worldP,i*3)
      .applyMatrix4(new THREE.Matrix4().fromArray(skin.boneMatrices,16*i));
  }
  const wrist=joint(c,'hand'+side,skin), index=finger(1), little=finger(4);
  const mid=index.clone().lerp(little,.5).lerp(wrist,.25);
  const normal=new THREE.Vector3().crossVectors(mid.clone().sub(wrist),index.sub(little)).normalize();
  return mid.multiplyScalar(scale).addScaledVector(normal,side==='R'?-.035:.035);
}

for(const av of [custom,woman]) test(av.id+' WebGPU Ultra keeps palms on the steering fork across a camera cut',t=>{
  const {c,mesh,frame,render,source}=gpuCast(t,av);
  let worst=0;
  for(const [type,model] of BIKES.entries()) {
    const b=frame.player.bike={x:0,y:0,z:0,pitch:0,heading:0,stand:0,roll:0,crank:0,type,steer:0};
    const axis=new THREE.Vector3(0,model.top[1]-model.pivot[1],model.pivot[0]-model.top[0]).normalize();
    const pivot=new THREE.Vector3(0,model.pivot[1],-model.pivot[0]);
    const {gripX,gripY,gripF}=model.fit;
    let low=Infinity, high=-Infinity;
    for(const angle of [0,.38,-.38,0]) {
      b.steer=angle; b.crank+=Math.PI/2;
      if(angle<0) c.walk(0,0);
      poseBike(c,b,1/60);
      if (angle===0 && low===Infinity) render(); // 160 ms mount blend
      const skin=render();
      assert.equal(c.clipKey,'proc');
      assert.notEqual(mesh.skeleton,source);
      const scale=mesh.scale.y*c.group.scale.y/b.scale;
      for(const side of ['L','R']) {
        const grip=new THREE.Vector3(side==='R'?gripX:-gripX,gripY,-gripF).sub(pivot).applyAxisAngle(axis,-angle).add(pivot);
        const error=palmCentre(c,skin,side,scale).distanceTo(grip);
        worst=Math.max(worst,error);
        assert.ok(error<.019,model.key+' '+side+' error '+error);
      }
      const y=joint(c,'lowerLegR',skin).y;
      low=Math.min(y,low); high=Math.max(y,high);
      const back=joint(c,'head',skin).sub(joint(c,'hips',skin));
      const lean=Math.atan2(-back.z,back.y)*180/Math.PI;
      assert.ok(lean>(type===2 ? 26 : 9),model.key+' lean '+lean);
    }
    assert.ok(high-low>.12);
    render(31);
    assert.equal(mesh.skeleton,source);
    render();
  }
  t.diagnostic('Largest palm offset '+(100*worst).toFixed(2)+' cm');
  standUp(c,0);
  assert.ok(c.parts.elbowL.children[0].quaternion.angleTo(new THREE.Quaternion())<1e-6);
});

test('WebGPU shows compression, rebound, moving elbows, helmet and purchased winter clothing together',t=>{
  const {c,mesh,frame,render,source}=gpuCast(t,custom,null,256|8);
  const b=frame.player.bike={type:MX,x:0,y:0,z:0,pitch:0,heading:0,stand:0,roll:0,crank:1,v:16,steer:0,air:true};
  poseBike(c,b,1/60);
  render();
  const up=render();
  const helmet=mesh.getObjectByName('MX helmet');
  assert.equal(helmet.skeleton,mesh.skeleton);
  assert.deepEqual(mesh.material.userData.garment.slice(4,7),[0,8,256]);
  assert.equal(mesh.material.userData.garment.length,48);
  Object.assign(b,{air:false,impact:6,spring:-.08,steer:.12});
  poseBike(c,b,1/30);
  const down=render();
  for(const slot of ['hips','head','lowerLegL','lowerArmL']) {
    assert.ok(joint(c,slot,up).distanceTo(joint(c,slot,down))>.01,slot);
  }
  assert.ok(joint(c,'hips',down).y<joint(c,'hips',up).y);
  render(31);
  assert.equal(helmet.skeleton,source);
});

test('WebGPU salon follows the mixed head during a cut and across Ultra exit and re-entry',t=>{
  const {c,frame,render,f}=gpuCast(t,man,custom);
  const face=c.group.children.find(m=>m.isSkinnedMesh && m!==c.parts.cluster);
  c.sitPose(1,.17,true);
  render();
  const locks=face.getObjectByName('Prameny vlasů');
  assert.ok(locks.visible);
  const skull=custom.rig.slotBone[SLOT.head];
  const crown=new THREE.Matrix4().fromArray(face.skeleton.boneMatrices,skull*16);
  assert.ok(locks.matrix.equals(crown));
  c.haircut('crest',true);
  c.parts.head.rotation.x=-.19;
  const cut=c.group.children.find(m=>m.userData.base);
  const map=new THREE.Texture();
  const old=man.material.map;
  t.after(()=>{man.material.map=old;map.dispose();});
  man.material.map=map;
  for(const distance of [2,35,3]) {
    render(distance);
    assert.equal(c.parts.cluster.material.map,map);
    assert.equal(face.skeleton,cut.skeleton);
    assert.ok(!face.getObjectByName('Prameny vlasů')?.visible);
    assert.ok(!new THREE.Matrix4().fromArray(face.skeleton.boneMatrices,skull*16).equals(crown));
    const factor=face.geometry===cut.userData.base ? 1 : 4;
    assert.deepEqual(face.geometry.drawRange,{start:factor*custom.ranges.head[0],count:factor*custom.ranges.head[1]});
    assert.equal(c.state.frame,frame.renderer.info.render.frame);
  }
  const sitter=f.peds[0].cit;
  assert.ok(sitter.parts.cluster.skeleton.boneMatrices.some(v=>Math.abs(v)>.001));
});

test('WebGPU raised rifle follows the rendered wrist and actual aim even on consecutive capture frames',t=>{
  const {c,frame,render,f,draws}=gpuCast(t);
  frame.player.aimLock=true;
  const hands=new Hands();
  const other=f.peds[1].cit, peer=new Hands();
  other.group.position.x=.6;
  t.after(()=>{hands.dispose();peer.dispose();});
  let previous;
  for(const pitch of [-.31,.04,.27]) {
    const weapon={gun:ARMS[3],slot:3,reloadPhase:0,kick:0,draw:0,zoom:1,cooldown:0};
    for (const [actor,rig] of [[c,hands],[other,peer]]) {
      rig.restore();
      actor.walk(0,0);
      rig.pose({_cit:actor},weapon,pitch);
    }
    if(!previous) render();
    const skin=render();
    const weapons=draws.opaque.filter(d=>d.material.userData.heldWeapon);
    assert.ok(weapons.length>=2);
    for (const d of weapons) assert.equal(draws.instances[STRIDE*d.first+27],HELD_WEAPON);
    for(const rig of [hands,peer]){
      // Read the prepared matrix directly. getWorldDirection would update
      // stale transforms itself, hiding a one-frame lag in the gun.
      const axis=new THREE.Vector3(0,0,-1).transformDirection(rig.current.root.matrixWorld);
      assert.ok(Math.abs(Math.asin(axis.y)-pitch)<.08,Math.asin(axis.y)+' vs '+pitch);
    }
    const {root}=hands.current;
    const wrist=joint(c,'handR',skin).applyMatrix4(c.parts.cluster.matrixWorld);
    assert.ok(root.getWorldPosition(new THREE.Vector3()).distanceTo(wrist)<.1);
    if(previous) assert.ok(wrist.distanceTo(previous)>.025);
    previous=wrist;
  }
});

test('WebGPU leaves the driver pose behind after an Octavia door exit and animates running again',async t=>{
  const {Player}=await import('../js/player.js');
  const {c,frame,render}=gpuCast(t,man);
  const driver=frame.player=Object.assign(Object.create(Player.prototype),frame.player,{
    pos:{x:0,z:0},_scene:frame.scene,_stand:c.standPose,_sit:c.sitPose,_animate:c.walk
  });
  const car={kind:'octavia',x:0,z:0,heading:0,mesh:new THREE.Group()};
  frame.scene.add(car.mesh);
  const thigh=skin=>joint(c,'hips',skin).y-joint(c,'lowerLegR',skin).y;
  const initial=thigh(render());
  driver.setInCar(car);
  render(); render();
  const seated=thigh(render());
  assert.ok(initial-seated>.19,[initial,seated]);
  assert.ok(driver.beginExit());
  assert.ok(driver.exiting.door);
  for(let i=0;i<30 && driver.exiting;i++){
    driver._exitStep(.05);
    render();
  }
  assert.equal(driver.exiting,null);
  assert.equal(driver.inCar,null);
  assert.equal(driver.mesh.parent,frame.scene);
  c.walk(0,0);
  render(); render();
  const standing=thigh(render());
  assert.ok(standing-seated>.19,[standing,seated]);
  const swing=[];
  for(let i=0;i<18;i++){
    c.walk(i*.54,1,1,4.5);
    const skin=render();
    swing.push(joint(c,'lowerLegR',skin).z-joint(c,'lowerLegL',skin).z);
  }
  assert.ok(Math.max(...swing)-Math.min(...swing)>.24,swing.join(', '));
});
