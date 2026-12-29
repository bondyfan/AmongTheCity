import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws,STRIDE }=await import('../js/webgpu/scene.js');
const { ResourceCache,geometryBuffers }=await import('../js/webgpu/geometry.js');
const { sceneBuffers }=await import('../js/webgpu/scene-buffers.js');

function fixture(t) {
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={STORAGE:1,VERTEX:2,INDEX:4,COPY_DST:8};
  const cache=new ResourceCache(), writes=[];
  t.after(()=>{
    cache.dispose();
    if(saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  const device={
    limits:{maxBufferSize:1<<24,maxStorageBufferBindingSize:1<<24},
    createBuffer:({size,usage})=>({size,usage,destroy(){}}),
    queue:{writeBuffer(buffer,offset,data){writes.push(buffer);buffer.data=data.slice();}},
  };
  return {cache,device,writes};
}

test('scene cache checks the complete uploader field list for additions, changes and removals',t=>{
  const {cache,device,writes}=fixture(t), g=new T.BoxGeometry(), entry=cache.get(g);
  for(const name of ['sigOn','sigGlow']) g.setAttribute(name,new T.Float32BufferAttribute(new Float32Array(72),3));
  sceneBuffers(device,entry,g);
  // Observe the actual fields the generic uploader checks on a cache hit.
  const keys=[];
  geometryBuffers(device,entry,{index:g.index,attributes:new Proxy(g.attributes,{
    get(a,key){keys.push(key);return a[key];},
  })});
  assert.ok(keys.length>=27);
  const update=()=>sceneBuffers(device,entry,g);
  for(const name of keys) {
    const saved=g.attributes[name];
    const fresh=new T.Float32BufferAttribute(new Float32Array(24*4),4);
    g.setAttribute(name,fresh);
    const start=writes.length;
    update();
    assert.equal(writes.length,start+1,name+' replaced');
    fresh.needsUpdate=true;
    update();
    assert.equal(writes.length,start+2,name+' edited');
    if(saved) g.setAttribute(name,saved);
    else g.deleteAttribute(name);
    update();
    assert.equal(writes.length,start+3,name+' restored');
    update();
    assert.equal(writes.length,start+3,name+' unchanged');
  }
});

test('shared geometry honours interleaved writes, index replacement and disposal inside one frame',t=>{
  const {cache,device,writes}=fixture(t), g=new T.BoxGeometry();
  const a=new T.InterleavedBuffer(new Float32Array(24*5),5);
  g.setAttribute('position',new T.InterleavedBufferAttribute(a,3,1));
  const update=()=>sceneBuffers(device,cache.get(g),g);
  const old=update();
  update();
  assert.equal(writes.length,2);
  a.array[1]=27;
  a.needsUpdate=true;
  assert.equal(update().vertices.data[0],27);
  assert.equal(writes.length,3);
  g.index.array[0]=14;
  g.index.needsUpdate=true;
  assert.equal(update().indices.data[0],14);
  g.setIndex(new T.Uint32BufferAttribute([1,2,3],1));
  assert.equal(update().format,'uint32');
  g.setIndex(null);
  assert.equal(update().index,null);
  assert.equal(writes.length,5);
  g.dispose();
  assert.notEqual(update(),old);
  assert.equal(writes.length,6);
});

test('a later visibility hook can change shared geometry, colour and map inside prepare',t=>{
  const {cache,device,writes}=fixture(t), scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const d=new SceneDraws(), g=new T.BoxGeometry(), m=new T.MeshStandardMaterial({map:new T.Texture()});
  const renderer={info:{render:{frame:0}}};
  for(let i=0;i<2;i++) {
    const mesh=new T.Mesh(g,m);
    mesh.position.set(i,0,-12);
    mesh.onBeforeRender=()=>{
      m.color.r=.25+i*.5;
      m.map.offset.x=i*.125;
      g.attributes.position.setX(0,i*.625);
      g.attributes.position.needsUpdate=true;
    };
    scene.add(mesh);
  }
  d.prepare({scene,renderer,camera,settings:{preset:'ultra'},sky:{nightK:0}},cache,device);
  assert.equal(d.opaque.length,2);
  assert.equal(writes.filter(b=>b.usage&GPUBufferUsage.VERTEX).length,2);
  assert.equal(cache.get(g).vertices.data[0],.625);
  assert.deepEqual(d.opaque.map(r=>d.instances[r.first*STRIDE+16]),[.25,.75]);
  assert.deepEqual(d.opaque.map(r=>d.instances[r.first*STRIDE+30]),[0,.125]);
});

test('crowds write nearby opaque guests first and keep blended draws back to front',t=>{
  const {cache,device}=fixture(t), scene=new T.Scene(), camera=new T.PerspectiveCamera();
  const draws=new SceneDraws(), g=new T.BoxGeometry();
  const renderer={info:{render:{frame:0}}};
  const prepare=()=>draws.prepare({scene,renderer,camera,settings:{preset:'medium'},sky:{nightK:0}},cache,device);
  function add(z,transparent=false) {
    const o=new T.Mesh(g,new T.MeshStandardMaterial({transparent}));
    o.position.z=-z;
    scene.add(o);
    return o;
  }
  const wall=add(18), far=add(8), near=add(2);
  far.hgAudience=near.hgAudience=0;
  const frontGlass=add(1,true), backGlass=add(5,true);
  const people=Array.from({length:26},()=>add(10));
  for(const person of people)person.hgAudience=0;
  people[0].position.z=4;
  prepare();
  assert.equal(draws.crowdDensity,0);
  assert.equal(draws.opaque[0].material,wall.material);
  people[0].position.z=-10;
  prepare();
  assert.equal(draws.crowdDensity,40);
  assert.equal(far.hgDensity,0);
  prepare();
  assert.ok(people.every(person=>person.hgDensity===40));
  assert.equal(near.hgDensity,40);
  assert.equal(wall.hgDensity,undefined);
  assert.equal(draws.opaque[0].material,near.material);
  assert.equal(draws.opaque[1].material,far.material);
  assert.equal(draws.blended[0].material,backGlass.material);
  assert.equal(draws.blended[1].material,frontGlass.material);
  for(const person of people)person.visible=false;
  prepare();
  assert.equal(draws.crowdDensity,0);
  assert.equal(draws.opaque[0].material,wall.material);
  near.hgAudience=100;
  prepare();
  assert.equal(near.hgDensity,100);
  assert.equal(far.hgDensity,0);
  assert.equal(draws.opaque[0].material,near.material);
});

function building(mode,count) {
  const g=new T.BoxGeometry(), m=new T.MeshStandardMaterial({color:0x709080,emissive:0x856249});
  const mesh=new T.InstancedMesh(g,m,count);
  const slots=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  if(mode==='glass') {
    g.setAttribute('aLit',slots);
    g.setAttribute('aHome',new T.InterleavedBufferAttribute(new T.InterleavedBuffer(new Float32Array(count*2),2),1,1));
    m.userData.streetGlass=true;
  } else g.setAttribute('aUvRect',slots);
  mesh.position.set(123456.12341,245.5,-213457.745);
  mesh.rotation.set(.7,.19,-.45);
  mesh.scale.set(-.5,1.35,2);
  mesh.updateMatrixWorld();
  for(let i=0;i<count;i++) {
    const mat=new T.Matrix4().makeRotationY(.2*i).setPosition(.0002*i,i,-i);
    mat.elements[3]=i*.000001;
    mesh.setMatrixAt(i,mat);
    mesh.setColorAt(i,new T.Color(i/count,i/count,i/count));
    slots.setXYZW(i,i%3 ? .13 : -.03,i*.001,.9,i*.004);
    g.attributes.aHome?.setX(i,100+i);
  }
  return mesh;
}

function separate(mesh,eye,retained=false) {
  const d=new SceneDraws();
  d.count=0;
  for(let i=0;i<mesh.count;i++) {
    d.instance(mesh,mesh.geometry,mesh.material,i,eye);
    if(retained) d.instances[i*STRIDE+33]=-1;
  }
  return d.instances.slice(0,mesh.count*STRIDE);
}

for(const mode of ['glass','wall']) {
  test('batched '+mode+' matches every individual instance with a moving camera and custom transforms',()=>{
    const mesh=building(mode,19), d=new SceneDraws(), eye=mesh.position.clone();
    const run=()=>{
      d.count=2;
      d.batchInstances(mesh,mesh.geometry,mesh.material,mesh.count,eye);
      assert.equal(d.count,mesh.count+2);
      assert.deepEqual(d.instances.slice(2*STRIDE,d.count*STRIDE),separate(mesh,eye));
    };
    run();
    eye.x+=.001;
    mesh.material.emissiveIntensity=.08;
    mesh.rotation.y=-.7;
    mesh.updateMatrixWorld();
    run();
    const read=mesh.getMatrixAt;
    mesh.getMatrixAt=function(i,a){read.call(this,i,a);a.elements[13]-=i*.27;};
    run();
  });

  test('retained '+mode+' invalidates masked material changes, per-slot attributes and parent transform',t=>{
    const {cache,device,writes}=fixture(t);
    const mesh=building(mode,36), d=new SceneDraws(), g=mesh.geometry, m=mesh.material;
    const camera=new T.PerspectiveCamera();
    camera.position.copy(mesh.position);
    d.origin.copy(mesh.position).round();
    function run(changed=true) {
      cache.advance();
      d.count=d.opaque.length=0;
      const before=writes.length;
      d.collect(device,cache,mesh,g,m,null,camera,true,false);
      const draw=d.opaque[0];
      assert.equal(draw.count,mesh.count);
      assert.equal(writes.length>before,changed);
      assert.deepEqual(draw.retained.vertices.data,separate(mesh,d.origin,true));
    }
    run();
    run(false);
    m.color.r=.99;
    run();
    if(mode==='glass') {
      g.attributes.aHome.setX(7,33);
      g.attributes.aHome.data.needsUpdate=true;
    } else m.emissiveIntensity=.08;
    run();
    mesh.setColorAt(14,new T.Color(.26,.65,.3));
    mesh.instanceColor.needsUpdate=true;
    run();
    mesh.rotation.z+=.04;
    mesh.updateMatrixWorld();
    run();
    run(false);
    mesh.setMatrixAt(9,new T.Matrix4().makeTranslation(55,0,9));
    mesh.instanceMatrix.needsUpdate=true;
    run();
    // Consecutive matrix edits switch to the dynamic frame table.
    cache.advance();
    d.count=d.opaque.length=0;
    mesh.setMatrixAt(19,new T.Matrix4().makeTranslation(10,4,0));
    mesh.instanceMatrix.needsUpdate=true;
    d.collect(device,cache,mesh,g,m,null,camera,true,false);
    assert.equal(d.opaque[0].retained,undefined);
    assert.deepEqual(d.instances.slice(0,d.count*STRIDE),separate(mesh,camera.position));
    run();
    d.epoch++;
    d.origin.x+=1050;
    run();
  });
}
