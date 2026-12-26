import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { Coppice,coppiceModel,coppiceSites }=await import('../js/tree-coppice.js');
const { woodMask }=await import('../js/forest-sites.js');
const { BedSurvey }=await import('../js/forest-habitat.js');
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { collectTreePool }=await import('../js/webgpu/tree-views.js');
const { ultraModel }=await import('../js/tree-ultra.js');
const { nearModel }=await import('../js/treemodels.js');
const { SP }=await import('../js/treeshapes.js');

const box=(x,z,w,h)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
function woodland() {
  const land={
    green:[{t:'forest',o:box(-10,-10,270,140)}],
    roads:[{t:'track',w:4,p:[[69,0],[69,120]]}],
    water:[{o:box(12,9,29,100)}],
    buildings:[{o:box(81,50,27,42)}],
  };
  const city={chunkIndex:new Map([['0,0',land],['1,0',land]])};
  const world={terrain:{heightAt:(x,z)=>200+.18*x-.21*z},city};
  const cells=new Map([0,1].map(cx=>[cx+',0',{cx,cz:0,wood:woodMask(city,cx,0)}]));
  return {world,cells};
}

test('coppice has rooted, persistent winter branches and a bounded summer crown',()=>{
  const tips=[];
  for(let i=0;i<4;i++) {
    const a=coppiceModel(i),b=coppiceModel(i,true);
    const wood=g=>{
      const {uv,position:p}=g.attributes;
      const vertices=[];
      for(let j=0;j<p.count;j++)if(uv.getY(j)===0)vertices.push(p.getX(j),p.getY(j),p.getZ(j));
      return vertices;
    };
    assert.deepEqual(wood(a),Array.from(b.attributes.position.array));
    assert.ok(a.index.count/3<=310);
    assert.ok(a.boundingBox.min.y<-1.24 && a.boundingBox.max.y>.5);
    for(const attr of Object.values(a.attributes))assert.ok(attr.array.every(Number.isFinite));
    tips.push(a.boundingBox.max.y);
  }
  assert.equal(new Set(tips).size,4);
  const low=[];
  for(const v of [0,1]) {
    const {position:p,uv}=ultraModel(SP.PINE,v).attributes;
    let min=0,forks=0;
    for(let i=0;i<p.count;i++) {
      if(uv.getY(i))min=Math.min(min,p.getY(i));
      else if(p.getY(i)<-1.6 && Math.hypot(p.getX(i),p.getZ(i))>.21)forks++;
    }
    assert.ok(forks>0);
    low.push(min);
  }
  assert.ok(Math.abs(low[0]-low[1])>.16);
});

test('the upper spruce whorls spread without widening the base of the stand',()=>{
  for(const v of [0,1]) {
    const g=ultraModel(SP.SPRUCE,v),p=g.attributes.position;
    const original=nearModel(SP.SPRUCE,v).attributes.position;
    let shoulders=0;
    for(let i=0;i<g.userData.spruce.stem;i++) {
      const old=Math.hypot(original.getX(i),original.getZ(i));
      const width=Math.hypot(p.getX(i),p.getZ(i));
      if(p.getY(i)<0)assert.equal(width,old);
      if(p.getY(i)>.6 && old>.1) {
        assert.ok(width>old*1.4);
        shoulders++;
      }
    }
    assert.ok(shoulders>12);
  }
});

test('seeded stands keep paths, buildings and open water clear, including the chunk seam',()=>{
  const {world,cells}=woodland();
  const survey=new BedSurvey(world);
  const plants=[...cells.values()].flatMap(cell=>coppiceSites(survey,cells,cell));
  assert.ok(plants.some(p=>Math.abs(p.x-120)<1));
  assert.equal(new Set(plants.map(p=>p.x+','+p.z)).size,plants.length);
  assert.equal(new Set(plants.map(p=>p.model)).size,4);
  for(const {x,y,z,r} of plants) {
    assert.ok(Math.abs(x-69)>2+r);
    assert.ok(x<12 || x>41 || z<9 || z>109);
    assert.ok(x<81 || x>108 || z<50 || z>92);
    assert.ok(Math.abs(world.terrain.heightAt(x,z)+.05-y)<1e-6);
  }
  assert.deepEqual([...cells.values()].flatMap(c=>coppiceSites(survey,cells,c)),plants);
});

test('a late mask only admits the clumps on its boundary, without surveying the grove again',()=>{
  const {world,cells}=woodland();
  const survey=new BedSurvey(world),cache=new WeakMap();
  const owner=cells.get('0,0'),adjacent=cells.get('1,0');
  const all=coppiceSites(survey,cells,owner,cache);
  assert.ok(all.some(p=>p.x+p.check>=120));
  cells.delete('1,0');
  survey.surface=()=>assert.fail('static sites surveyed twice');
  const half=coppiceSites(survey,cells,owner,cache);
  assert.deepEqual(half,all.filter(p=>p.x+p.check<120));
  cells.set('1,0',adjacent);
  assert.deepEqual(coppiceSites(survey,cells,owner,cache),all);
});

test('a replaced ground mesh does not remove a stand while its mask is queued',()=>{
  const {world,cells}=woodland(), layer=new Coppice(new T.Scene(),world,false);
  const eye=new T.Vector3(60,200,60),key='0,0';
  world.built=new Map([[key,new T.Group()]]);
  const cell=cells.get(key);
  cell.loaded=world.city.chunkIndex.get(key);
  layer.update(cells,eye,96);
  const count=layer.count;
  cells.delete(key);
  layer.update(cells,eye,96);
  assert.equal(layer.count,count);
  cells.set(key,{...cell,wood:cell.wood.slice()});
  layer.update(cells,eye,96);
  assert.equal(layer.count,count);
  world.city.chunkIndex.delete(key);
  cells.delete(key);
  layer.update(cells,eye,96);
  assert.ok(layer.count<count);
  layer.dispose();
});

test('the projected bounds match all eight corners for bent, rotated trees in every view',()=>{
  const m=new T.InstancedMesh(coppiceModel(2),new T.MeshLambertMaterial(),32);
  const eye=new T.Vector3(-6192,224,-7230);
  m.material.userData.coppice=new T.Vector4(eye.x,eye.z,70,100);
  const views=new SceneDraws();
  views.staging=new Float32Array(m.count*STRIDE);
  views.windows.active.push({draws:[]});
  const reference=[];
  for(let i=0;i<m.count;i++) {
    const mat=new T.Matrix4().makeRotationFromEuler(new T.Euler(i*.007,2.4*i,-.023*i));
    mat.scale(new T.Vector3(i%2?-1.27:.54,2.1+i*.1,1.52));
    mat.setPosition(eye.x+i,eye.y-.5*i,eye.z-2*i);
    m.setMatrixAt(i,mat);
    m.getMatrixAt(i,mat);
    reference.push(m.geometry.boundingBox.clone().applyMatrix4(mat));
  }
  let seen=0;
  views.cameraView.intersectsBox=box=>{
    const expected=reference[seen++];
    assert.ok(box.min.distanceTo(expected.min)<1e-8 && box.max.distanceTo(expected.max)<1e-8);
    return true;
  };
  views.shadowView.intersectsBox=box=>box.min.distanceTo(reference[seen-1].min)<1e-8;
  views.windows.sphereMask=s=>Number(s.center.distanceTo(reference[seen-1].getCenter(new T.Vector3()))<1e-8);
  collectTreePool(views,{material:m.material,first:0,count:m.count},m,m.geometry,eye,STRIDE,true,false,1);
  assert.equal(seen,m.count);
  for(const list of [views.opaque,views.casters,views.windows.active[0].draws])assert.equal(list[0].count,m.count);
  m.geometry.dispose();
  m.material.dispose();
  m.dispose();
});

test('the colour and shadow passes share a continuous fade without a second tree budget',()=>{
  const {world,cells}=woodland(), scene=new T.Scene(),eye=new T.Vector3(60,200,60);
  const layer=new Coppice(scene,world,false);
  layer.update(cells,eye,96);
  assert.ok(layer.count>80);
  const m=layer.meshes[0],material=m.material;
  assert.equal(m.frustumCulled,false);
  const version=m.instanceMatrix.version;
  layer.update(cells,eye.clone().addScalar(.5),96);
  assert.equal(version,m.instanceMatrix.version);
  for(const [mat,lib] of [[material,T.ShaderLib.lambert],[m.customDepthMaterial,T.ShaderLib.depth]]) {
    const shader={...lib,uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uTreeNear.value,layer.bands[0]);
    assert.equal(shader.uniforms.uTreeSpray.value.y,0);
  }
  const view=new SceneDraws(),cam=new T.PerspectiveCamera(72,1,.1,200);
  view.staging=new Float32Array(4*STRIDE);
  view.cameraView.setFromProjectionMatrix(cam.projectionMatrix);
  view.shadowView.copy(view.cameraView);
  const band=layer.bands[0];
  const distances=[band.z-1,(band.z+band.w)/2,band.w-1,band.w+1];
  distances.forEach((d,i)=>m.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,-d)));
  collectTreePool(view,{material,first:0,count:4},m,m.geometry,cam.position,STRIDE,true,false,0);
  for(const queue of [view.opaque,view.casters]) {
    const [{first,count}]=queue;
    assert.equal(count,3);
    const [a,b,c]=[0,1,2].map(i=>-view.instances[(first+i)*STRIDE+23]);
    assert.equal(a,1);
    assert.ok(Math.abs(b-.5)<.00001);
    assert.ok(c>0 && c<.01);
  }
  layer.update(cells,eye,96,false);
  assert.equal(layer.count,0);
  assert.ok(layer.meshes.every(m=>!m.visible));
  layer.dispose();
  assert.equal(scene.children.length,0);
});
