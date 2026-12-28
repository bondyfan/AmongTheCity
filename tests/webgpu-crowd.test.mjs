import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { register } from 'node:module';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { crowdKey, distantBatch, readCrowd, walkerLod } from '../js/webgpu/walker-lod.js';
import { geometryBuffers, ResourceCache } from '../js/webgpu/geometry.js';
import { GARMENT } from '../js/webgpu/garments.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T = await import('three');
const { WorldRenderer } = await import('../js/webgpu/renderer.js');
const { loadHG } = await import('../js/characters/hg.js');
const { clearPeople } = await import('../js/characters/avatars.js');
const root = new URL('../public/assets/people/', import.meta.url);
const read = file => readFile(new URL(file,root));

test('zoom, approach and the closest copy keep detail across the LOD boundary',()=>{
  const rows = new Float32Array(40*3);
  rows[52] = 28;
  rows[94] = 21;
  assert.ok(distantBatch(rows,40,1,2,2,false));
  assert.ok(!distantBatch(rows,40,1,2,4,true));
  rows[94] = 19;
  assert.ok(distantBatch(rows,40,1,2,2,true));
  assert.ok(!distantBatch(rows,40,1,2,2,false));
  rows[94] = 9;
  assert.ok(!distantBatch(rows,40,1,2,2,true));
});

test('every HG crowd mesh reuses valid original vertices and the same garment layout',async t=>{
  t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  t.after(clearPeople);
  const { avatars } = JSON.parse(await read('hg/manifest.json'));
  const bytes = gunzipSync(await read('hg/crowd-v1.bin'));
  const data = bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  assert.throws(()=>readCrowd(data.slice(0,-1)));
  assert.throws(()=>readCrowd(new ArrayBuffer(16)));
  const lists = readCrowd(data);
  assert.equal(lists.size,avatars.length);
  for (const e of avatars) {
    const av = await loadHG('',e,new T.Texture(),false);
    const g = av.farGeometry, n = g.attributes.position.count;
    assert.equal(av.crowdUrl,'hg/crowd-v1.bin');
    assert.deepEqual(av.farMaterial.userData.garment,av.material.userData.garment);
    assert.equal(av.farMaterial.userData.garment.length,32);
    const list = lists.get(crowdKey(g.index.array,n));
    assert.ok(list && list.length < g.index.count*.45,e.id);
    assert.ok(list.every(i=>i<n),e.id);
    for (let i=0; i<list.length; i+=3) {
      const a=list[i], b=list[i+1], c=list[i+2];
      assert.ok(a!==b && b!==c && c!==a,e.id);
    }
  }
});

test('one optional download, aligned upload, independent draws and cache cleanup', async t=>{
  const saved=globalThis.GPUBufferUsage;
  globalThis.GPUBufferUsage={COPY_DST:2,INDEX:8,VERTEX:4,STORAGE:16};
  const cache = new ResourceCache();
  t.after(()=>{
    cache.dispose();
    if (saved===undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage=saved;
  });
  t.after(clearPeople);
  const fetcher=t.mock.method(globalThis,'fetch',async file=>new Response(await read(file)));
  const { avatars }=JSON.parse(await read('hg/manifest.json'));
  const av=await loadHG('',avatars[0],new T.Texture(),false);
  fetcher.mock.resetCalls();
  const geometry=av.farGeometry, entry=cache.get(geometry), size=geometry.index.count;
  let releases=0, uploads=0;
  const device={createBuffer:({size})=>({size,destroy(){releases++;}}),
    queue:{writeBuffer(buffer,offset,data){assert.equal(data.byteLength%4,0);uploads++;}}};
  geometryBuffers(device,entry,geometry);
  assert.equal(uploads,2);
  const mesh={geometry,hgWalkers:av.crowdUrl}, camera=new T.PerspectiveCamera(54);
  const instances=new Float32Array(40);
  const select=x=>{
    const draw={first:0,count:1,buffers:entry,size};
    instances[12]=x;
    walkerLod(device,draw,mesh,camera,instances,40);
    return draw;
  };
  assert.equal(select(3).buffers,entry);
  assert.equal(fetcher.mock.callCount(),0);
  assert.equal(select(41).buffers,entry);
  await t.waitFor(()=>assert.ok(select(41).size<size));
  assert.equal(fetcher.mock.callCount(),1);
  const far=select(41);
  assert.equal(far.buffers.vertices,entry.vertices);
  assert.equal(far.size,far.buffers.index.length);
  assert.equal(select(4).size,size);
  assert.equal(select(41).buffers,far.buffers);
  assert.equal(uploads,3);
  const src=geometry.index.array;
  const first=src[0];
  src[0]=(first+1)%geometry.attributes.position.count;
  geometry.index.needsUpdate=true;
  geometryBuffers(device,entry,geometry);
  assert.equal(releases,1);
  assert.equal(select(41).size,size);
  src[0]=first;
  geometry.index.needsUpdate=true;
  geometryBuffers(device,entry,geometry);
  assert.equal(select(41).size,far.size);
  assert.equal(fetcher.mock.callCount(),1);
  geometry.dispose();
  assert.equal(releases,4);
});

test('the alpha-tested garment pipeline can warm up behind the generic pipeline',async()=>{
  const renderer=Object.create(WorldRenderer.prototype);
  renderer.pipelines=new Map();
  renderer.device={createRenderPipeline:desc=>desc,createRenderPipelineAsync:async desc=>desc};
  const get=kind=>renderer.pipeline('none',true,true,0,true,false,kind);
  const standard=get(-1);
  assert.equal(get(GARMENT),standard);
  await Promise.resolve();
  const clothing=get(GARMENT);
  assert.equal(clothing.vertex.entryPoint,'garmentVertex');
  assert.equal(clothing.fragment.constants.surfaceKind,GARMENT);
  assert.equal(clothing.fragment.constants.alphaTest,1);
  assert.equal(standard.vertex.entryPoint,'vertex');
  assert.equal(get(-1),standard);
});
