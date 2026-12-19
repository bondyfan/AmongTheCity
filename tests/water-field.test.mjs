import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { paintSurface } = await import('../js/water/field.js');
const { dryGroundRects } = await import('../js/water/banks.js');
const { GroundClass, decodeRLE } = await import('../js/groundclass.js');
const { makeWaterMaterial } = await import('../js/water/inland.js');
const { updateWater } = await import('../js/water/surface.js');
const { WaterHistory } = await import('../js/water/reflections.js');
const { waterwaysIn } = await import('../js/meshes.js');
const { pointInPolygon } = await import('../js/geo.js');
const { encode, decode } = await import('../js/geomcodec.js');

const read = f => readFileSync(new URL('../public/data/'+f,import.meta.url));
const tile = k => JSON.parse(read('tiles/'+k+'.json'));
const river = {o:[[-300,-20],[600,-20],[600,20],[-300,20]]};
const east = {p:[[-300,0],[600,0]],w:12};
const bridge = {br:1,p:[[58,-44],[58,44]],w:8};

function samples(f, ways, points, roads=[], stream=null, origin=points[0]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(([x,z])=>[x,0,z]),3));
  return paintSurface(geo,f,ways,roads,Math.floor(origin[0]/120)*120,Math.floor(origin[1]/120)*120,120,stream);
}
const flow = (g,i=0) => [2*g.attributes.color.getX(i)-1,2*g.attributes.color.getY(i)-1];

test('the current follows the directed channel, slows near land and curls behind bridge piers',()=>{
  const g = samples(river,[east],[[14,0],[14,19],[58,0],[66,0],[50,0]],[bridge]);
  assert.ok(flow(g)[0]>.99 && flow(g,1)[0]<.4);
  assert.ok(g.attributes.surf.getX(2)>200);
  assert.ok(g.attributes.uv1.getY(3)>.5 && g.attributes.uv1.getY(4)===0);
  assert.ok(flow(samples(river,[{...east,p:east.p.toReversed()}],[[14,0]]))[0]<-.99);
  const brook = samples(null,[],[[10,1]],[],{p:[[10,10],[10,-10]],w:3});
  assert.ok(flow(brook)[1]<-.6);
});

test('same shore distance across the chunk cut, real island holes make shallows',()=>{
  const f = {...river, i:[[[117,5],[124,5],[124,9],[117,9]]]};
  const a = samples(f,[east],[[120,2]],[],null,[112,2]);
  const b = samples(f,[east],[[120,2]]);
  assert.deepEqual(flow(a),flow(b));
  assert.deepEqual(a.attributes.uv1.array,b.attributes.uv1.array);
  assert.equal(32*a.attributes.uv1.getX(0),3);
  assert.ok(a.attributes.uv1.getY(0)>.5);
});

test('an axis across a chunk boundary reaches the worker, a neighbouring channel does not leak into a pond',()=>{
  const way={p:[[-300,-42],[450,-42]],w:12};
  const f={o:[[-300,-90],[450,-90],[450,50],[-300,50]]};
  const city={waterways:[way],chunkIndex:new Map([['0,0',{water:[f]}]])};
  const ways = structuredClone(waterwaysIn(city,'0,0'));
  assert.ok(flow(samples(f,ways,[[40,18]]))[0]>.99);
  const pond = {o:[[0,0],[95,0],[95,92],[0,92]]};
  const inlet={p:[[49,-15],[49,31],[49,100]],w:2.5};
  assert.deepEqual(flow(samples(pond,[...ways,inlet],[[40,18]])),[0,0]);
});

test('shipped Labe flows south-west here, the pond by Bohdaneč stays still',()=>{
  const f = tile('0_-2').water[0];
  const [dx,dz] = flow(samples(f,tile('0_-1').waterways,[[869,-1066]]));
  assert.ok(dx<-.4 && dz>.4);
  const rural = tile('-2_-2');
  const pond = rural.water[28];
  assert.ok(pointInPolygon(-5950,-7400,pond.o));
  assert.deepEqual(flow(samples(pond,rural.waterways,[[-5950,-7400]])),[0,0]);
});

test('low quality keeps inferred paving off the shipped Labe, also across the chunk boundary',()=>{
  const ground=new GroundClass();
  const buf=read('ground/0_-1.bin');
  ground.grids.set('0,-1',decodeRLE(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),1200*1200));
  const f=tile('0_-2').water[0];
  for (const [x,z] of [[818,-978],[846,-1019.5],[910,-1115]]) {
    assert.ok(pointInPolygon(x,z,f.o));
    assert.equal(ground.classAt(x,z),1);
    const rects=ground.rectsIn(120*Math.floor(x/120),120*Math.floor(z/120));
    const contains=r=>r.x0<=x && r.x1>x && r.z0<=z && r.z1>z;
    assert.ok(rects.some(contains));
    assert.ok(!dryGroundRects(rects,[f]).some(contains));
  }
});

test('only wet classifier cells are removed, including thin cuts but excluding islands',()=>{
  const rects=[{x0:-20,z0:0,x1:4,z1:8,c:2}];
  const body={o:[[-16,0],[0,0],[0,8],[-16,8]],i:[[[-12,0],[-8,0],[-8,8],[-12,8]]]};
  const brook={o:[[.1,-15],[.3,-15],[.3,25],[.1,25]]};
  assert.equal(dryGroundRects(rects,[]),rects);
  const dry=dryGroundRects(rects,[body,brook]);
  assert.ok(dry.every(r=>r.c===2));
  for(let z=2; z<8; z+=4) for(let x=-18; x<4; x+=4)
    assert.equal(dry.some(r=>r.x0<=x && x<r.x1 && r.z0<=z && z<r.z1), x===-18 || x===-10);
});

test('Meuse near Pont de Fragnée uses the Belgian map vectors',()=>{
  const dir='regions/be-liege/tiles/';
  const tiles = ['1_-32','-1_-30','0_-30'].map(k=>decodeMap(gunzipSync(read(dir+k+'.atc'))));
  const x=3142,z=-143433;
  const f=tiles.flatMap(t=>t.water).find(b=>pointInPolygon(x,z,b.o));
  assert.ok(f);
  const [,dz]=flow(samples(f,tiles.flatMap(t=>t.waterways),[[x,z]]));
  assert.ok(dz<-.5,'expected northbound current, got '+dz);
});

test('packed vertices keep their water data and the shader displaces in metres after decode',()=>{
  const g=samples(river,[east],[[0,0],[120,0],[58,12]],[bridge]);
  const mats={water:makeWaterMaterial()}, group=new THREE.Group();
  group.add(new THREE.Mesh(g,mats.water));
  const packed=decode(encode(group,mats),mats).children[0];
  assert.equal(packed.scale.x,60);
  assert.deepEqual([...packed.geometry.attributes.surf.array],[...g.attributes.surf.array]);
  for(let i=0;i<3;i++) {
    assert.ok(Math.abs(g.attributes.uv1.getX(i)-packed.geometry.attributes.uv1.getX(i))<.00002);
    assert.ok(Math.abs(flow(g,i)[0]-flow(packed.geometry,i)[0])<.004);
  }
  assert.match(mats.water.vertexShader,/vec4 p = baseWorld;[^]*p\.y \+=[^]*viewMatrix\s*\*\s*p;/);
});

test('history is shared by sea and river, expires offscreen and is bypassed at low quality',()=>{
  const water=makeWaterMaterial(), sea=makeWaterMaterial(), history=new WaterHistory();
  let passes=0;
  const post={rtScene:{width:1280,height:720},_pass:()=>passes++};
  const eye=new THREE.PerspectiveCamera();
  function frame(preset,weather) {
    for(const m of [water,sea]) updateWater(m,31,null,null,weather,preset);
  }
  const clear={cloud:0,rain:0,fog:0};
  frame('medium',clear);
  const wind=water.uniforms.uWind.value;
  water.onBeforeRender();sea.onBeforeRender();
  history.capture(post,eye,water,sea);
  assert.equal(passes,1);
  assert.equal(water.uniforms.uHistory.value,sea.uniforms.uHistory.value);
  frame('medium',{...clear,cloud:.9,rain:1});
  assert.equal(water.uniforms.uTrace.value,1);
  assert.ok(water.uniforms.uWind.value>wind && water.uniforms.uRain.value===1);
  frame('medium',clear);
  assert.equal(water.uniforms.uTrace.value,0);
  frame('low',clear);
  water.onBeforeRender();
  history.capture(post,eye,water,sea);
  assert.equal(passes,1);
  history.dispose();
});

test('Mahé keeps sea level and an aligned moving grid, even when changing quality',async()=>{
  const { Sea } = await import('../js/mahe/sea.js');
  const scene=new THREE.Scene();
  const sea=new (class extends Sea { _load() {} })(scene);
  const previous=globalThis.fetch;
  try {
    globalThis.fetch=async url=>{
      const bytes=read('regions/mahe/'+url.split('/').pop());
      return new Response(bytes);
    };
    await Sea.prototype._load.call(sea);
    assert.equal(sea.uniforms.uHas.value,1);
    const texture=sea.uniforms.uMap.value;
    assert.equal(texture.image.data.length,texture.image.width*texture.image.height*2);
    const sky={nightK:1,sunDir:new THREE.Vector3(0,-1,0)};
    const rain={rain:1,cloud:.88,fog:0};
    const eye=new THREE.Vector3(7696,2,-86758);
    sea.update(62,eye,sky,null,rain,'medium');
    assert.equal(sea.mesh.position.y,0);
    const x=sea.mesh.position.x;
    const pos=sea.mesh.geometry.attributes.position;
    assert.ok(pos.count>1000);
    for(let i=0;i<pos.count;i++) {
      assert.equal(Math.abs(pos.getX(i)%4),0);
      assert.ok(Math.abs(pos.getY(i))<.00001);
    }
    eye.x+=4;
    sea.update(63,eye,sky,null,rain,'high');
    assert.equal(sea.mesh.position.x-x,4);
    assert.equal(sea.uniforms.uNight.value,1);
    assert.equal(sea.uniforms.uRain.value,1);
    sea.update(64,eye,sky,null,rain,'low');
    assert.equal(sea.mesh.geometry.attributes.position.count,4);
    assert.equal(sea.uniforms.uTrace.value,0);
    assert.match(sea.mesh.material.fragmentShader,/glint \* above/);
  } finally {
    globalThis.fetch=previous;
    sea.dispose();
  }
  assert.equal(scene.children.length,0);
});

test('both water materials share the live sky without toggling its shader defines every frame', async()=>{
  const { SkyEnv }=await import('../js/envmap.js');
  const env=Object.create(SkyEnv.prototype);
  env._rt={texture:new THREE.Texture()};
  env._waterBound=new WeakSet();
  const a=makeWaterMaterial(), b=makeWaterMaterial();
  b.defines.ATC_NO_EDGE='';
  env.bindWater(a); env.bindWater(b);
  const before=[a.version,b.version];
  env.bindWater(a); env.bindWater(b);
  assert.deepEqual([a.version,b.version],before);
  assert.equal(a.uniforms.envMap.value,env.texture);
  assert.equal(b.uniforms.envMap.value,env.texture);
  assert.equal(b.defines.ATC_NO_EDGE,'');
});
