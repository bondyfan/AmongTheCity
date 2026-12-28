import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as T from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const {Trees,treeQuality}=await import('../js/trees.js');
const {TREE_U}=await import('../js/treeshader.js');
const {SP,crownColor,farTemplate}=await import('../js/treeshapes.js');
const {crownScale,TreeView,candidateRange}=await import('../js/tree-lod.js');
const {scans,renderDetail}=await import('../js/miru-material.js');
const {treeInstance,groveValid,packGrove}=await import('../js/webgpu/trees.js');
const {SceneDraws,STRIDE}=await import('../js/webgpu/scene.js');
const {collectTreePool}=await import('../js/webgpu/tree-views.js');

const near=TREE_U.uTreeNear.value, spray=TREE_U.uTreeSpray.value;
const eye=new T.Vector3(-98580,235,126278);
const color=sp=>crownColor({sp,light:0,variant:1},new T.Color());
function setup(t) {
  const pos=near.clone(), band=spray.clone();
  const maps=[scans.alpha,scans.leaves,renderDetail], saved=maps.map(m=>m.value);
  t.after(()=>{
    near.copy(pos);spray.copy(band);
    maps.forEach((m,i)=>m.value=saved[i]);
  });
  near.set(eye.x,eye.z,40,58);
  spray.set(23,39);
}
function instance(sp=SP.OAK,r=4,y=r) {
  const out=new Float32Array(STRIDE);
  new T.Matrix4().makeScale(r,y,r).toArray(out);
  color(sp).toArray(out,16);
  return out;
}
function weights(out,d,bare=false) {
  out[12]=d;
  return [10,12,13].map(kind=>{
    if(!treeInstance(out,0,eye,kind,bare)) return 0;
    return kind===12 ? -out[23] : 1+out[23];
  });
}

test('reciprocal MSAA ownership across both transitions in either direction and season',t=>{
  setup(t);
  for (const bare of [false,true]) for(const sp of Object.values(SP)) {
    const out=instance(sp);
    let prev=weights(out,0,bare);
    for(let i=0;i<=200;i++) {
      const row=weights(out,i*.5,bare);
      assert.equal(row[0]+row[1],1);
      if (row[2]) assert.equal(row[1],1);
      assert.ok(row.filter(Boolean).length<=2);
      assert.ok(row[0]>=prev[0] && row[2]<=prev[2]);
      if (bare || [SP.SPRUCE,SP.PALM,SP.PINE,SP.POPLAR,SP.SHRUB].includes(sp)) assert.equal(row[2],0);
      if (sp===SP.SHRUB) assert.equal(row[0],1);
      for (let j=0;j<3;j++) assert.ok(Math.abs(row[j]-prev[j])<.055);
      if (i<=24) assert.deepEqual(row,weights(out,0,bare));
      prev=row;
    }
    const back=Array.from({length:101},(_,i)=>weights(out,100-i,bare));
    for(let i=0;i<=100;i++) assert.deepEqual(weights(out,i,bare),back[100-i]);
  }
});

test('projected size, zoom, speed, a teleport and compacted grove origins',t=>{
  setup(t);
  const small=instance(SP.MAPLE,1),big=instance(SP.MAPLE,7),tall=instance(SP.SPRUCE,2,11);
  assert.ok(crownScale(tall,0)>crownScale(small,0));
  assert.equal(weights(small,58)[0],1);
  assert.ok(weights(big,58)[0]<.05);
  const view=new TreeView(),camera=new T.PerspectiveCamera(58,16/9,.1,1200);
  view.update(camera,.05,54,true);
  const rest=view.target;
  for(let i=0;i<32;i++) {camera.position.z-=1.8;view.update(camera,.05,54,false);}
  assert.ok(view.target>rest+10 && view.target<=candidateRange(54));
  camera.position.x=900;
  view.update(camera,.05,54,false);
  assert.equal(view.speed,0);
  assert.equal(view.target,rest);
  camera.zoom=2;
  camera.updateProjectionMatrix();
  view.update(camera,.05,54,false);
  assert.ok(view.target>rest && view.target<=rest+1.201);
  const origin=eye.clone().add(new T.Vector3(530,0,-260));
  const rec={};
  big[12]=67-530;big[14]=260;
  assert.equal(packGrove(big,STRIDE,1,origin,rec),1);
  const threshold=big[23];
  assert.ok(groveValid(rec));
  near.z+=.1;near.w-=.1;
  assert.ok(!groveValid(rec),'unchanged midpoint must not hide a changed width');
  near.z-=.1;near.w+=.1;
  near.x+=.7;
  assert.ok(!groveValid(rec));
  assert.equal(packGrove(big,STRIDE,1,origin,rec),1);
  assert.ok(big[23]<threshold);
  assert.equal(big[23],-weights(instance(SP.MAPLE,7),67)[1]);
});

function stand(count) {
  const group=new T.Group();
  const world={built:new Map([[0,group]]),mats:{crown:new T.MeshLambertMaterial()},terrain:{heightAt:()=>0}};
  const trees=new Trees(new T.Scene(),world,null);
  trees.landscape=null;
  trees._impPx=256;
  Object.assign(trees,treeQuality({treeDetailR:54}));
  const crown=new T.InstancedMesh(farTemplate(),world.mats.crown,count);
  group.add(crown);
  return {trees,world,crown,camera:new T.PerspectiveCamera(58,16/9,.05,1000)};
}

test('at speed, after cuts and on F8, every requested representation has a pool entry under budget',t=>{
  setup(t);
  const {trees,world,crown,camera}=stand(27*27);
  const m=new T.Matrix4();
  for(let i=0;i<crown.count;i++) {
    const r=1+(i%7);
    crown.setMatrixAt(i,m.makeScale(r,r,r).setPosition((i%27-13)*4,5,(Math.floor(i/27)-13)*4));
    crown.setColorAt(i,color(SP.OAK));
  }
  renderDetail.value=1;
  scans.alpha.value=scans.leaves.value=null;
  const local=new T.Vector3();
  for(let i=0;i<90;i++) {
    if (i===6) scans.alpha.value=scans.leaves.value={};
    if (i===32) {world.treeCuts=1;crown.count-=24;crown.instanceMatrix.needsUpdate=true;}
    camera.position.set((i<45?i:90-i)*1.8-40,1.7,-2);
    trees.update(camera,.05,0,null,true);
    assert.ok(trees.count<=trees.cap);
    assert.ok(spray.y<=near.z);
    const available=new Set();
    let scansCount=0;
    for(const [key,p] of trees.pools) if (p?.visible) {
      if(key>=64) scansCount+=p.count;
      for(let j=0;j<p.count;j++) {
        p.getMatrixAt(j,m); local.setFromMatrixPosition(m).add(trees.root.position);
        available.add([local.x,local.z,key>=64?13:12].join('/'));
      }
    }
    assert.ok(scansCount<=32);
    if (i<6) assert.equal(scansCount,0);
    if (i>12) assert.ok(scansCount>0);
    for(let j=0;j<crown.count;j++) {
      crown.getMatrixAt(j,m);
      local.setFromMatrixPosition(m);
      const packed=instance(SP.OAK);
      m.toArray(packed);
      packed[12]-=near.x;packed[14]-=near.y;
      for (const kind of [12,13]) if (treeInstance(packed,0,camera.position,kind))
        assert.ok(available.has([local.x,local.z,kind].join('/')),'missing tree '+j+' kind '+kind+' tick '+i);
    }
  }
  trees.update(camera,.05);
  assert.ok(!trees.gpu && trees.rNow<=trees.radius);
  trees.update(camera,.05,0,null,true);
  assert.ok(trees.gpu && trees.count<=trees.cap);
});

test('a late scan or a squeezed budget cannot replace a nearby crown in one tick',t=>{
  setup(t);
  const out=instance();
  let prev=0;
  for(let i=0;i<=35;i++){
    spray.set(i*.62,i);
    const [far,model,leaf]=weights(out,6);
    assert.equal(far,0);
    assert.ok(leaf>=prev && leaf-prev<.17);
    assert.equal(model,1);
    if(i<=12) assert.equal(leaf,0);
    prev=leaf;
  }
  assert.equal(prev,1);
});

test('a trailing camera finishes birch shoots before the car comes within ten metres',t=>{
  setup(t);
  const {trees,crown,camera}=stand(33);
  renderDetail.value=1;
  scans.alpha.value=scans.leaves.value={};
  // Mikulovice: the last eligible small crown competes with the 33rd
  // candidate about 26 units away, with the eye 6.6 m behind the car.
  const m=new T.Matrix4(), out=instance(SP.BIRCH,1,1.95);
  for(let i=0;i<33;i++) {
    const theta=i*Math.PI/16, r=i===32 ? 24.5 : 17;
    crown.setMatrixAt(i,m.makeScale(1,1.95,1).setPosition(r*Math.sin(theta),3,r*Math.cos(theta)));
    crown.setColorAt(i,color(SP.BIRCH));
  }
  trees.update(camera,.05,0,null,true);
  assert.equal(trees.pools.get(128+SP.BIRCH*2+1).count,32);
  assert.ok(spray.y-spray.x>=6);
  near.x=eye.x;
  near.y=eye.z;
  for(let i=0;i<=10;i++) assert.deepEqual(weights(out,6.6+i),[0,1,1]);
  const middle=weights(out,20);
  assert.ok(middle[2]>0 && middle[2]<1 && middle[1]===1);
  assert.deepEqual(weights(out,24.5),[0,1,0]);
});

test('custom 28 m range cannot replace the birch at the nose of a moving car',t=>{
  setup(t);
  const {trees,crown,camera}=stand(1);
  Object.assign(trees,treeQuality({treeDetailR:28}));
  renderDetail.value=1;
  scans.alpha.value=scans.leaves.value={};
  const out=instance(SP.BIRCH,.98,1.95);
  crown.setMatrixAt(0,new T.Matrix4().fromArray(out).setPosition(0,4,-35));
  crown.setColorAt(0,color(SP.BIRCH));
  const visible=[];
  for(let i=0;i<70;i++) {
    camera.position.z=-i*.5;
    trees.update(camera,.04,0,null,true);
    out[14]=-35-camera.position.z;
    assert.ok(!treeInstance(out,0,camera.position,13));
    const solid=treeInstance(out,0,camera.position,12)?-out[23]:0;
    if (Math.abs(out[14])<=18) assert.equal(solid,1);
    visible.push(solid);
  }
  assert.ok(visible.filter(w=>w>0 && w<1).length>=15);
  assert.ok(visible.slice(1).every((w,i)=>w>=visible[i] && w-visible[i]<.12));
  trees.update(camera,.04);
  assert.ok(trees.sprayReach>0,'WebGL keeps the original quality path');
});

test('culling a pool in front keeps a tree behind the driver in the mirror and shadow',t=>{
  setup(t);
  near.set(0,0,40,60);spray.set(0,0);
  const scene=new SceneDraws(),cam=new T.PerspectiveCamera(60,1,.1,200);
  scene.cameraView.setFromProjectionMatrix(cam.projectionMatrix);
  scene.shadowView.copy(scene.cameraView);
  const flip=new T.Frustum().setFromProjectionMatrix(cam.projectionMatrix.clone().multiply(new T.Matrix4().makeRotationY(Math.PI)));
  scene.windows.active.push({normal:new T.Vector3(0,0,1),offset:1,frustum:flip,draws:[]});
  scene.shadowView.copy(flip);
  scene.count=0; scene.staging=new Float32Array(3*STRIDE);
  const g=new T.BoxGeometry(2,2,2),material=new T.MeshLambertMaterial();
  const mesh=new T.InstancedMesh(g,material,3);
  [ [0,0,-17],[0,0,18],[32,0,-4] ].forEach((p,i)=>{
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(...p));
    mesh.setColorAt(i,color(SP.OAK));
  });
  collectTreePool(scene,{material,first:0,count:3},mesh,g,cam.position,STRIDE,true,false,1);
  const locations=list=>list.map(d=>[d.count,scene.instances[d.first*STRIDE+14]]);
  assert.deepEqual(locations(scene.opaque),[[1,-17]]);
  assert.deepEqual(locations(scene.casters),[[1,18]]);
  assert.deepEqual(locations(scene.windows.active[0].draws),[[1,18]]);
});

test('a sun volume enclosing the camera trees shares their upload without losing hidden casters or GI',t=>{
  setup(t);
  near.set(0,0,40,60);
  const scene=new SceneDraws(), cam=new T.PerspectiveCamera(60,1,.1,200);
  scene.cameraView.setFromProjectionMatrix(cam.projectionMatrix);
  scene.shadowView.intersectsBox=box=>box.min.x<25;
  scene.grid.bounds.set(new T.Vector3(-40,-5,-25),new T.Vector3(40,5,0));
  const g=new T.BoxGeometry(),material=new T.MeshLambertMaterial();
  const mesh=new T.InstancedMesh(g,material,5);
  const points=[[2,18],[3,-17],[4,-23],[32,-4],[0,-72]];
  points.forEach(([x,z],i)=>{
    mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,z));
    mesh.setColorAt(i,color(SP.OAK));
  });
  scene.staging=new Float32Array(mesh.count*STRIDE);
  scene.count=2;
  scene.instances.fill(7,0,2*STRIDE);
  const collect=()=>collectTreePool(scene,{material,first:scene.count,count:mesh.count},mesh,g,
    cam.position,STRIDE,true,true,0);
  const xs=({first,count})=>Array.from({length:count},(_,i)=>scene.instances[(first+i)*STRIDE+12]);
  collect();
  assert.equal(scene.opaque[0].kind,12);
  assert.equal(scene.opaque[0].first,2);
  assert.equal(scene.casters[0].first,2);
  assert.deepEqual(xs(scene.opaque[0]),[3,4]);
  assert.deepEqual(xs(scene.casters[0]),[3,4,2]);
  assert.deepEqual(xs(scene.reflectors[0]),[3,4,32]);
  assert.equal(scene.count,8);
  assert.ok(scene.instances.slice(0,2*STRIDE).every(v=>v===7));
  // The next view excludes a visible tree. Its model must stay in the
  // camera and GI lists without leaking into the depth-only draw.
  scene.shadowView.intersectsBox=box=>box.min.x<3;
  collect();
  assert.deepEqual(xs(scene.opaque[1]),[3,4]);
  assert.deepEqual(xs(scene.casters[1]),[2,3]);
  assert.deepEqual(xs(scene.reflectors[1]),[3,4,32]);
});

test('tree pipeline warm-up keeps the alpha mask and separates atlas, models and sprays',async()=>{
  const {WorldRenderer}=await import('../js/webgpu/renderer.js');
  const renderer=Object.assign(Object.create(WorldRenderer.prototype),{
    pipelines:new Map(),device:{
      createRenderPipeline:desc=>desc,
      createRenderPipelineAsync:async desc=>desc,
    },
  });
  const pipeline=kind=>renderer.pipeline('back',true,true,0,true,false,kind,true);
  const warm=pipeline(10);
  assert.equal(warm.fragment.entryPoint,'treeFragment');
  assert.equal(warm.fragment.constants.alphaTest,1);
  assert.equal(warm.fragment.constants.blended,0);
  assert.equal(warm.fragment.constants.surfaceKind,-1);
  // Native Dawn expects numeric pipeline constants even for boolean WGSL overrides.
  const blended=renderer.pipeline('back',false,true,1,false).fragment.constants;
  assert.equal(blended.alphaTest,0);
  assert.equal(blended.blended,1);
  assert.equal(pipeline(12),warm);
  assert.equal(pipeline(13),warm);
  await Promise.resolve();
  for(const kind of [10,12,13]) {
    const {fragment}=pipeline(kind);
    assert.equal(fragment.entryPoint,'treeFragment');
    assert.equal(fragment.constants.surfaceKind,kind);
    assert.equal(fragment.constants.alphaTest,1);
  }
  assert.equal(pipeline(-1),warm);
  assert.equal(renderer.pipeline('back',true,true,0,true).fragment.entryPoint,'fragment');
});

test('WebGPU shoots attach to the same lobes and leave the WebGL mesh untouched',async()=>{
  const {nearModel}=await import('../js/treemodels.js');
  const {crownSprays}=await import('../js/webgpu/tree-sprays.js');
  for(const species of [SP.OAK,SP.BIRCH,SP.ROBINIA,SP.WILLOW]) {
    const base=nearModel(species,1);
    const points=base.attributes.position;
    const saved=points.array.slice();
    const model=crownSprays(base,128+species*2+1);
    const {position,uv,sprayUV}=model.attributes;
    assert.ok(!base.attributes.sprayUV);
    assert.deepEqual(points.array,saved);
    assert.ok(position.array.every(Number.isFinite));
    assert.deepEqual(position.array,crownSprays(base,128+species*2+1).attributes.position.array);
    let wood=0;
    while(wood<position.count && uv.getY(wood)===0) wood++;
    assert.ok(wood>0 && wood<=3*116 && wood%3===0);
    for(let i=2;i<wood;i+=3) {
      const tip=new T.Vector3().fromBufferAttribute(position,i);
      const anchor=new T.Vector3();
      let d=Infinity;
      for(let j=0;j<points.count;j++) if(base.attributes.uv.getY(j)>0)
        d=Math.min(d,tip.distanceTo(anchor.fromBufferAttribute(points,j)));
      assert.ok(d<.05);
    }
    for(let i=wood;i<position.count;i++) assert.ok(sprayUV.getX(i)>.51);
    assert.ok(model.index.array.every(i=>i<position.count));
  }
});

test('same-frame arrivals and a fresh colour tag replace the right species at rest',t=>{
  setup(t);
  const {trees,world,crown,camera}=stand(1);
  const group=crown.parent;
  world.built.clear();
  const m=new T.Matrix4().makeScale(5,5,5).setPosition(0,6,-65);
  crown.setMatrixAt(0,m);
  crown.setColorAt(0,color(SP.OAK));
  const tick=()=>trees.update(camera,.025,0,null,true);
  tick();
  assert.equal(trees.count,0);
  world.built.set('1',group);
  tick();
  assert.equal(trees.count,1);
  assert.equal(trees.pools.get(SP.OAK*2+1).count,1);
  crown.setColorAt(0,color(SP.SPRUCE));
  crown.instanceColor.needsUpdate=true;
  for(let i=0;i<16;i++) tick();
  assert.equal(trees.pools.get(SP.OAK*2+1).count,0);
  assert.equal(trees.pools.get(SP.SPRUCE*2+1).count,1);
  camera.position.y=100;
  tick();
  assert.equal(trees.count,0);
  assert.equal(near.w,0);
  camera.position.y=1.5;
  tick();
  assert.equal(trees.count,1);
});
