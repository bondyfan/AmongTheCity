import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as T from '../libs/three.module.js';
import { ResourceCache, packVertices } from '../js/webgpu/geometry.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { SceneDraws, STRIDE }=await import('../js/webgpu/scene.js');
const { CrownAtlas }=await import('../js/webgpu/crowns.js');
const { packGrove, groveValid }=await import('../js/webgpu/trees.js');
const { TREE_U, IMP_COLS, IMP_ROWS }=await import('../js/treeshader.js');

test('landmark surfaces keep ceramic tags, pane divisions and the night mask independent',async()=>{
  const { Kit, K, LandmarkSink }=await import('../js/landmarkskit.js');
  const { landmarkMaterial }=await import('../js/landmarksmat.js');
  const sink=new LandmarkSink(), kit=new Kit(sink,222);
  kit.set(0x8f4b36,K.clad).wall([0,0],[4,0],0,1,0,1);
  kit.set(0x45586a,K.glassDark);
  kit.gl=.75;
  kit.pane([0,1,0],[4,1,0],[4,6,0],[0,6,0],0,1,3,4);
  const g=sink.geo(), m=landmarkMaterial(), d=new SceneDraws();
  d.count=0;
  d.instance(new T.Mesh(g,m),g,m,0,new T.Vector3());
  assert.equal(d.instances[27],14);
  const a=packVertices(g.attributes);
  assert.equal(a[6]*16,K.clad);
  assert.equal(a[7],0);
  assert.deepEqual([...a.slice(8*12+6,8*12+10)],[K.glassDark/16,.75,3/8,4/8]);
});

test('crown lobe normals use the joint bytes only on unskinned geometry',()=>{
  const position=new T.Float32BufferAttribute([1,1,1],3);
  const aGeoN=new T.Float32BufferAttribute([-1,0,1],3);
  const pack=a=>[...new Uint8Array(packVertices(a).buffer,40,4)];
  assert.deepEqual(pack({position,aGeoN}),[0,128,255,1]);
  assert.deepEqual(pack({position}),[0,0,0,0]);
  const skinIndex=new T.Uint8BufferAttribute([2,4,6,0],4);
  const skinWeight=new T.Float32BufferAttribute([.5,.4,.1,0],4);
  assert.deepEqual(pack({position,aGeoN,skinIndex,skinWeight}),[2,4,6,0]);
});

test('the brightest spray vertices retain the full daylight range above one',()=>{
  const position=new T.Float32BufferAttribute([1,1,1],3);
  const aGeoN=new T.Float32BufferAttribute([-1,0,1],3);
  const color=new T.Float32BufferAttribute([1.32,1.32,1.32],3);
  const sprayUV=new T.Float32BufferAttribute([.67,.88],2);
  const data=new Uint8Array(packVertices({position,aGeoN,color,sprayUV}).buffer);
  assert.ok(Math.abs((data[20]+.5*data[44])/255-1.32)<.002);
});

test('retained crowns use species, variant and cell dimensions from the current bake',t=>{
  const {uTreeImp:atlas,uTreeImpCell:cells,uTreeNear:near}=TREE_U;
  const old=atlas.value,saved=near.value.clone(),cell=cells.value[13],original=cell.clone();
  t.after(()=>{near.value.copy(saved);cell.copy(original);atlas.value=old;});
  cell.set(1.25,-.125,0,0);
  near.value.set(0,0,20,40);
  atlas.value={};
  const out=new Float32Array(2*STRIDE), record={};
  out[STRIDE+12]=80;
  out.set([1/255,1/255,2/255],STRIDE+16);
  assert.equal(packGrove(out,STRIDE,2,new T.Vector3(),record),1);
  assert.deepEqual([...out.slice(29,32)],[0,13,1.25]);
  assert.equal(out[36],-.125);
  assert.ok(groveValid(record));
  atlas.value={};
  assert.ok(!groveValid(record));
});

test('a replaced tree bake cannot publish stale pixels or keep a pending fence',t=>{
  const old=globalThis.GPUBufferUsage;
  t.after(()=>{if(old===undefined)delete globalThis.GPUBufferUsage;else globalThis.GPUBufferUsage=old;});
  globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,STORAGE:4,INDEX:8};
  let ready=false, reads=0, releases=0, uploads=0, destroyed=0, mips=0;
  const gl={TIMEOUT_EXPIRED:1,WAIT_FAILED:2,isContextLost:()=>false,createBuffer:()=>({}),
    bindBuffer(){},bufferData(){},readPixels(){reads++},fenceSync:()=>({}),flush(){},
    clientWaitSync(f,flags,timeout){assert.equal(timeout,0);return ready?0:1;},
    deleteSync(){releases++},deleteBuffer(){},getBufferSubData(p,o,bytes){bytes.fill(13)}};
  let current='previous';
  const renderer={getContext:()=>gl,getRenderTarget:()=>current,setRenderTarget:t=>current=t};
  const textures={create:()=>({destroy(){destroyed++}}),group:()=>({}),mips:{generate(){mips++}},
    device:{createBuffer:({size})=>({size,destroy(){}}),queue:{writeBuffer(){},
      writeTexture({texture},bytes,{bytesPerRow},[w,h]){
        assert.ok(texture);
        assert.equal(bytesPerRow,w*4);
        assert.equal(bytes.length,w*h*4);
        assert.equal(bytes[0],13);
        uploads++;
      }}}};
  const atlas=new CrownAtlas(), cache=new ResourceCache();
  const update=target=>atlas.update(renderer,target,textures,cache);
  const first={width:IMP_COLS*128,height:IMP_ROWS*128}, second={...first};
  update(first);update(first);
  assert.equal(current,'previous');
  assert.equal(reads,1);
  assert.equal(uploads,0);
  update(second);
  assert.equal(releases,1);
  ready=true;
  update(second);update(second);
  assert.ok(atlas.group && atlas.buffers.index);
  assert.deepEqual([reads,releases,uploads,mips],[2,2,1,1]);
  const published=atlas.group, larger={width:IMP_COLS*256,height:IMP_ROWS*256};
  ready=false;
  update(larger);
  assert.equal(atlas.group,published);
  assert.equal(destroyed,0);
  ready=true;
  update(larger);
  assert.notEqual(atlas.group,published);
  assert.equal(destroyed,1);
  ready=false;
  update(first);
  update(null);
  assert.ok(!atlas.group);
  assert.deepEqual([reads,releases,uploads,mips],[4,4,2,2]);
  atlas.dispose();
  assert.equal(destroyed,2);
  cache.dispose();
});
