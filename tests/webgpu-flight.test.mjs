import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { packDepth, cameraDepth } from '../js/webgpu/view-depth.js';
import { packVertices, ResourceCache } from '../js/webgpu/geometry.js';
import { packOcean } from '../js/webgpu/ocean.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { Textures }=await import('../js/webgpu/textures.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { postShader }=await import('../js/webgpu/post-shader.js');
const { Sea }=await import('../js/mahe/sea.js');
const { makeAirliner }=await import('../js/airliner.js');
const { makeFighterMesh }=await import('../js/aircraft.js');

test('cockpit depth separates a stripe from the road and the lagoon from its bed through a flyby',()=>{
  const w=Math.fround;
  const data=new Float32Array(2);
  assert.equal(cameraDepth,'depth32float');
  assert.match(shader,/frame\.aerial\.x-pos\.w\*frame\.aerial\.y/);
  assert.match(shader,/sunProject\(frame\.shadow/);
  assert.match(postShader,/u\.size\.z\/\(u\.size\.w\+z\)/);
  assert.doesNotMatch(postShader,/step\(\.99998,raw/);
  for(const near of [.04,.14,.25,.5]) {
    const far=9950.561797752809;
    packDepth(data,0,{near,far});
    const depth=d=>w(w(data[0]-w(w(d)*data[1]))/w(d));
    const metres=z=>w(data[0]/w(z+data[1]));
    assert.ok(Math.abs(depth(near)-1)<2e-7);
    assert.ok(Math.abs(depth(far))<1e-10);
    for(const [distance,gap] of [[12,.001],[80,.004],[540,.012],[2650,.015],[5400,.3],[8600,.3]]) {
      for(let i=0;i<120;i++) {
        const d=distance+i/60;
        assert.ok(depth(d)>depth(d+gap));
        assert.ok(Math.abs(metres(depth(d))-d)<gap*.1);
      }
    }
  }
});

test('single-sample banks keep valid attenuation when the pixel centre misses the triangle',()=>{
  assert.match(shader,/@interpolate\(perspective,centroid\) params:/);
  assert.match(shader,/@interpolate\(perspective,centroid\) tint:/);
  // A 12 cm to 40 cm deep strip covers the first 4x MSAA sample at
  // y=.125. At y=.5 a centre interpolant turns absorption into gain.
  const attenuation=(y,pan)=>{
    const depth=.12+(.15+pan-y)*(.4-.12)/.02;
    return 2**(-3.1*depth);
  };
  for(let i=0;i<60;i++) {
    const pan=-.009-.01*i/60;
    assert.ok(attenuation(.5,pan)>10000);
    assert.ok(attenuation(.125,pan)>0 && attenuation(.125,pan)<1);
  }
});

test('the live ocean reuses its survey box, decimetres and reef bytes with no camera-dependent shift',()=>{
  // Skip network IO without changing Sea.prototype or global fetch.
  class LocalSea extends Sea { _load(){} }
  const sea=new LocalSea(new T.Scene());
  const m=sea.mesh.material,u=m.uniforms;
  assert.equal(m.userData.flightSurface,'ocean');
  const eye=new T.Vector3(4210.375,545,-97938.625);
  const out=new Float32Array(40);
  packOcean(out,0,m,eye);
  assert.equal(out[18],0);
  assert.match(shader,/box.z<=0\./);
  u.uMap.value=new T.DataTexture(new Uint8Array([0,0,3,7,105,234,255,0]),2,2,T.RGFormat);
  u.uBox.value.set(4190,-97950,40,40);
  u.uContact.value.set(4205,-97938,.65,1);
  u.uHas.value=1;
  for(let i=0;i<128;i++) {
    eye.z+=.125;
    assert.equal(packOcean(out,0,m,eye),1);
    const st=[(4200-eye.x-out[16])*out[18],(-97920-eye.z-out[17])*out[19]];
    assert.ok(Math.abs(st[0]-.25)<1e-7 && Math.abs(st[1]-.75)<1e-7);
    assert.equal(out[21]+eye.z,-97938);
  }
  assert.match(shader,/vec2f\(25\.5,1\.\)/);
  assert.match(shader,/if \(water<=\.001 .*discard/);
  m.defines.ATLANTIC=1;
  assert.equal(packOcean(out,0,m,eye),2);
  sea.dispose();
});

test('GPU upload retains two linear channels and a one-channel canopy with the correct row pitch',()=>{
  const seen=[],writes=[],cache=new ResourceCache();
  const tm=Object.create(Textures.prototype);
  const previous=globalThis.GPUTextureUsage;
  globalThis.GPUTextureUsage={COPY_DST:1,TEXTURE_BINDING:2,RENDER_ATTACHMENT:4};
  try {
    tm.device={limits:{maxTextureDimension2D:8192},createTexture(info){
      seen.push(info.format);
      return {width:info.size[0],height:info.size[1],destroy(){}};
    },queue:{writeTexture(_,data,layout){writes.push([data,layout.bytesPerRow]);}}};
    tm.group=tex=>tex;
    tm.mips={generate(){}};
    for(const [format,n] of [[T.RGFormat,2],[T.RedFormat,1]]) {
      const data=new Uint8Array(15*n);
      data[1]=219;
      const map=new T.DataTexture(data,5,3,format);
      const first=tm.map(cache,map);
      assert.ok(first);
      assert.equal(first,tm.map(cache,map));
      assert.deepEqual(writes.at(-1),[data,5*n]);
      map.dispose();
    }
    assert.deepEqual(seen,['rg8unorm','r8unorm']);
    assert.equal(writes.length,2);
  } finally {
    if (previous===undefined) delete globalThis.GPUTextureUsage;
    else globalThis.GPUTextureUsage=previous;
    cache.dispose();
  }
});

test('survey vertices, airliner skin, landing gear, fighter and glass have distinct paths',()=>{
  const s=new SceneDraws(),eye=new T.Vector3();
  const kind=o=>{
    s.count=0;s.instance(o,o.geometry,o.material,0,eye);
    return s.instances[27];
  };
  const g=new T.PlaneGeometry(10,10);
  g.setAttribute('aSurvey',new T.Float32BufferAttribute([11,19,21,2],1));
  assert.equal(packVertices(g.attributes)[3],11);
  assert.equal(kind(new T.Mesh(g,new T.MeshLambertMaterial())),82);
  const liner=makeAirliner(),coats=new Set();
  liner.group.traverse(o=>{
    if(!o.geometry?.attributes.finish)return;
    assert.equal(kind(o),83);
    const packed=packVertices(o.geometry.attributes);
    for(let i=3;i<packed.length;i+=12)coats.add(packed[i]);
  });
  assert.deepEqual([...coats].sort(),[0,1,2,3,4,5,6]);
  const jet=makeFighterMesh().group;
  assert.equal(kind(jet.getObjectByName('JAS 39C airframe')),84);
  assert.equal(kind(jet.getObjectByName('Canopy and HUD')),84);
  assert.equal(kind(new T.Mesh(g.clone().deleteAttribute('aSurvey'),new T.MeshStandardMaterial())),0);
  liner.dispose();
});

test('custom Ultra keeps both window planes across a moving camera and drops them on Low',async()=>{
  const { WindowViews }=await import('../js/webgpu/window-views.js');
  const w=new WindowViews(),scene=new T.Scene();
  const camera=new T.PerspectiveCamera(54,16/9,.14,9950);
  camera.position.set(105000,224,-65700);
  for(const z of [-4,-4.28]) {
    const pane=new T.Mesh(new T.PlaneGeometry(3,3),new T.MeshStandardMaterial());
    pane.position.copy(camera.position);
    pane.position.z+=z;
    const g=pane.geometry;
    g.setAttribute('aLit',new T.Float32BufferAttribute([1,1,1,1],1));
    g.setAttribute('aHome',new T.Float32BufferAttribute([0,0,0,0],1));
    scene.add(pane);
  }
  scene.updateMatrixWorld();
  const frame=customBase=>{
    camera.updateMatrixWorld();
    scene.children.forEach(o=>w.track(o));
    const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    w.prepare(camera,vp,{preset:'custom',customBase});
  };
  for(let i=0;i<60;i++) {
    camera.position.x+=.025;
    frame('ultra');
    assert.equal(w.active.length,2);
    assert.ok(Math.abs(w.params[3]-4)<1e-4);
    assert.ok(Math.abs(w.params[11]-4.28)<1e-4);
  }
  frame('low');
  assert.equal(w.active.length,0);
  assert.match(shader,/abs\(dot\(other,vec4f\(p,1\.\)\)\)<distance/);
});

test('the solar disc reprojects to its own lens flare across aspect ratios, roll and elevation',()=>{
  assert.match(shader,/ndc\.y\*aspectInv\*aspectInv\/frame\.eye\.w/);
  for (const aspect of [9/16,1,16/9,2.4]) {
    const camera=new T.PerspectiveCamera(49,aspect,.04,9950);
    camera.rotation.set(-.133,1.31,-.23,'YXZ');
    camera.updateMatrixWorld();
    const m=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements;
    const fx2=camera.projectionMatrix.elements[0]**2;
    for(const [x,y] of [[0,0],[.6,.38],[-.65,-.31]]) {
      const row=[0,4,8].map(i=>m[i+3]+(x*m[i]+y*m[i+1]/(aspect*aspect))/fx2);
      const sun=new T.Vector3(...row).normalize().multiplyScalar(100).project(camera);
      assert.ok(Math.abs(sun.x-x)<1e-10 && Math.abs(sun.y-y)<1e-10);
    }
  }
});

test('arrival over a field keeps the streamed map instead of the legacy Pardubice file',async()=>{
  const { needsLegacyAt }=await import('../js/regionboot.js');
  const field={roads:[]};
  const arrival={x:1776,z:-3579,saved:false,arrived:true};
  assert.equal(needsLegacyAt(arrival,field),false);
  assert.equal(needsLegacyAt({saved:true},field),false);
  assert.equal(needsLegacyAt({saved:false},field),true);
  assert.equal(needsLegacyAt({saved:false},{roads:[{}]}),false);
  assert.equal(needsLegacyAt(arrival,undefined),true);
});
