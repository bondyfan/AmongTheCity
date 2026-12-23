import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import './car-canvas.mjs';
import {DOOR,planFor,stage} from '../js/clubs/duplex/plan.js';
import {BAR,DUPLEX,layout} from '../js/clubs/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {lightFloor}=await import('../js/clubs/duplex/light.js');
const {entry}=await import('../js/clubs/duplex/architecture.js');
const {room,palettes}=await import('../js/clubs/duplex/rooms.js');
const {castShadows}=await import('../js/clubs/hall.js');
const {studio}=await import('../js/clubs/materials.js');

function floor(i) {
  const root=new T.Group(),clock={value:new T.Vector2()},plan=planFor(i);
  const p={...DUPLEX,palette:palettes[i]};
  const run=i?room(root,p,plan,clock):entry(root,p,clock,plan,.15);
  const mat=root.children.find(m=>m.geometry?.attributes.surface).material;
  return {root,plan,p,run,mat};
}

function values(material) {
  const shader={uniforms:{},vertexShader:'',fragmentShader:''};
  material.onBeforeCompile(shader);
  return shader.uniforms;
}

test('the air, walls and guests share six moving sources and impacts on both dance floors',()=>{
  for(const i of [2,3]){
    const f=floor(i),[u,v]=stage[i];
    const rig=f.root.children.find(m=>m.position.x===u&&m.position.z===v&&m.isGroup);
    const beams=rig.children.find(m=>m.geometry?.type==='CylinderGeometry');
    assert.equal(beams.count,6);
    const source=new T.MeshStandardMaterial(),mat=source.clone();
    const guest={c:{group:new T.Group()},mat,source,u,v};
    f.crowd={people:[guest]};
    const uniforms=values(f.mat);
    let last;
    for(const t of [0,.5,2.1,14.2]) {
      f.run(t,.74);
      lightFloor(f,t,.74,{u,v});
      assert.equal(values(mat).dxSource,uniforms.dxSource);
      assert.equal(values(mat).dxHit,uniforms.dxHit);
      rig.updateMatrix();
      for(let j=0;j<6;j++){
        const m=new T.Matrix4();
        beams.getMatrixAt(j,m);
        const point=y=>new T.Vector3(0,y,0).applyMatrix4(m).applyMatrix4(rig.matrix);
        const hit=uniforms.dxHit.value[j],start=uniforms.dxSource.value[j];
        assert.ok(point(0).distanceTo(start)<1e-5);
        assert.ok(point(-1).distanceTo(hit)<1e-5);
        assert.ok(hit.y===0&&hit.w>0&&start.w>0);
        assert.ok((v-hit.z)*(i===2?1:-1)>2);
      }
      const hit=uniforms.dxHit.value[0];
      if(last)assert.ok(last.distanceTo(new T.Vector3().copy(hit))>.01);
      last=new T.Vector3().copy(hit);
    }
  }
});

test('street heads start at their lenses, glass leaves contact shadows alone, and no crowd is required',()=>{
  const f=floor(0),shadow=castShadows(f.root,1),batch=f.root.children.at(-1);
  const original=batch.material.onBeforeCompile;
  lightFloor(f,2,.3,{u:DOOR,v:-3});
  const cones=f.root.children.find(m=>m.geometry?.type==='CylinderGeometry');
  assert.equal(cones.count,5);
  for(let i=0;i<5;i++){
    const m=new T.Matrix4();
    cones.getMatrixAt(i,m);
    const start=new T.Vector3().setFromMatrixPosition(m);
    assert.ok(Math.abs(start.y-3.38)<1e-5);
    assert.ok(Math.abs(start.x-DOOR)<2.3);
    assert.ok(new T.Vector3(0,-1,0).applyMatrix4(m).y>4);
  }
  assert.ok(f.root.children.some(m=>m.material?.customProgramCacheKey().includes('dx-glass')));
  assert.equal(batch.material.onBeforeCompile,original);
  shadow.dispose();
});

test('guest materials are private, moving silhouettes clear on exit and local textures dispose',()=>{
  const f=floor(2);
  const source=new T.MeshStandardMaterial(),mat=source.clone();
  const first=source.onBeforeCompile;
  const a={source,mat,u:4,v:19,c:{group:new T.Group()}};
  f.crowd={people:[a]};
  lightFloor(f,2,.3);
  assert.equal(source.onBeforeCompile,first);
  assert.notEqual(mat.onBeforeCompile,first);
  const hook=mat.onBeforeCompile;
  const {dxPeople,dxStone,indoorAtlas}=values(f.mat);
  const mask=dxPeople.value.image.data,initial=mask.slice();
  assert.ok(initial.some(Boolean));
  a.u+=1;
  lightFloor(f,3,.6);
  assert.equal(mat.onBeforeCompile,hook);
  assert.notDeepEqual(initial,mask);
  f.crowd=null;
  lightFloor(f,4,.2);
  assert.ok(!mask.some(Boolean));
  let disposed=0;
  for(const u of [dxPeople,dxStone,indoorAtlas])u.value.addEventListener('dispose',()=>disposed++);
  f.mat.dispose();
  assert.equal(disposed,3);
});

test('other clubs keep the shared material, even with a matching floor index',()=>{
  const root=new T.Group(),plan={...layout(BAR),i:2};
  const kit=studio(root,BAR,{value:new T.Vector2()},plan);
  kit.box(0,0,0,1,1,1,0xffffff);
  kit.finish();
  assert.equal(root.children.length,1);
  assert.ok(values(root.children[0].material).clubPlan);
});
