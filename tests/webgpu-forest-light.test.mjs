import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { ForestLight, forestLight, forestPost } from '../js/webgpu/forest-light.js';
import { postShader } from '../js/webgpu/post-shader.js';
import { sampleClimate, climate } from '../js/climate.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { shader }=await import('../js/webgpu/shaders.js');
const { makeSky, updateSky }=await import('../js/sky.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { fillFrame,frameSize }=await import('../js/webgpu/lighting.js');
const { Post }=await import('../js/webgpu/post.js');

const summer={cloud:0,rain:0,snow:0,fog:0,flakes:0};
const noon={sunDir:{y:.86}};
const settings={preset:'ultra'};
const eye={x:2314,y:260,z:4139};
function sample(meter,t,density,options={}) {
  const {s=settings,sky=noon,weather=summer,trees=425,shadows=true,at=eye}=options;
  return meter.update(s,sky,weather,{count:trees},{shadows,woodland:{strength:density}},at,t);
}

test('only Ultra and its custom base in standing, leafed woodland admit forest light',()=>{
  for(const s of [settings,{preset:'custom',customBase:'ultra',rays:false,bloom:false}]) {
    assert.equal(sample(new ForestLight(),0,.55,{s}),1);
  }
  for(const stop of [
    {s:{preset:'high'}},{s:{preset:'custom',customBase:'high'}},{s:{...settings,trees:false}},
    {trees:0},{shadows:false},{weather:{...summer,fog:1}},{weather:{...summer,rain:1}},
    {weather:{...summer,bare:true}},{weather:{...summer,snow:1}},
    {sky:{sunDir:{y:.13}}},{sky:{sunDir:{y:-.24}}},
  ]) {
    const meter=new ForestLight();
    sample(meter,0,.7);
    assert.equal(sample(meter,.016,.7,stop),0);
    assert.equal(meter.stops,0);
  }
  assert.equal(sample(new ForestLight(),0,0),0);
});

test('the iris suppresses single-frame spikes, responds in stops, and converges after leaving the woods',()=>{
  const curves=[24,60,120].map(hz=>{
    const meter=new ForestLight(), values=[];
    for(let i=0;i<=hz*8;i++) {
      const prev=meter.stops;
      sample(meter,i/hz,i===1 || (i>hz && i<=hz*5) ? .65 : 0);
      if(i===1)assert.ok(meter.stops<.006);
      assert.ok(meter.stops>=0 && meter.stops<=.48);
      assert.ok(Math.abs(meter.stops-prev)<1/hz);
      if(i%hz===0)values.push(meter.stops);
    }
    assert.ok(values[5]>.47 && values[6]<.04);
    assert.equal(values[8],0);
    return values;
  });
  curves[0].forEach((value,i)=>assert.ok(Math.abs(value-curves[2][i])<.008));
  const cut=new ForestLight();
  sample(cut,1,.6);
  sample(cut,1.016,0,{at:{x:918,y:227,z:-1044}});
  assert.equal(cut.stops,0);
});

test('a woodland refresh does not switch shafts in a single frame, a true camera cut resets them',()=>{
  const meter=new ForestLight();
  sample(meter,0,.62);
  sample(meter,1/60,.31);
  assert.ok(meter.air>.59 && meter.air<.62);
  sample(meter,2/60,.22,{at:{x:2400,y:260,z:4139}});
  assert.equal(meter.air,.22);
  sample(meter,3/60,.71,{sky:{sunDir:{y:.09}}});
  assert.equal(meter.air,.71);
  assert.equal(meter.stops,0);
});

test('world and composite use the same local gate without mutating camera, base exposure or fog',t=>{
  const saved={...climate};
  t.after(()=>Object.assign(climate,saved));
  const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera();
  Object.assign(climate,sampleClimate(Date.UTC(2026,6,15),{czech:true,origin:{lat:50.03,lon:15.78}},
    {season:'summer',weather:'clear'}));
  const draws=new SceneDraws(),data=new Float32Array(frameSize);
  draws.shadows=true;
  draws.woodland.strength=.65;
  const renderer={toneMappingExposure:.87};
  const post={data:new Float32Array(72),scene:{width:1600,height:900},device:{queue:{writeBuffer(){}}},draw(){}};
  const params={scene,sky,camera,renderer,climate,settings,grade:{lift:new T.Color(),gain:new T.Color(),
    vignette:.1,sat:1,bloom:.38},blur:0,vertical:1,flare:1,canopy:{count:100,cx:0,cz:0,size:384,strength:.78}};
  const world={frame:data,draws};
  for(const hour of [12,20.45,0]) {
    updateSky(sky,hour/24,camera,scene);
    const fog=[scene.fog.near,scene.fog.far],matrix=camera.projectionMatrix.clone();
    fillFrame(data,draws,params,post.scene);
    Post.prototype.render.call(post,null,null,params,world);
    const amount=post.data[19];
    assert.equal(amount,data[39]);
    if(hour===12)assert.ok(amount>.8 && post.data[5]>.87 && post.data[5]<1.22);
    else assert.ok(!amount && post.data[5]===Math.fround(.87));
    assert.equal(renderer.toneMappingExposure,.87);
    assert.deepEqual([scene.fog.near,scene.fog.far],fog);
    assert.ok(camera.projectionMatrix.equals(matrix));
    if(hour===12) {
      const before=post.data[5];
      camera.lookAt(sky.sunDir);
      camera.updateMatrixWorld();
      Post.prototype.render.call(post,null,null,params,world);
      assert.equal(post.data[14],1);
      assert.equal(post.data[5],before);
      assert.ok(post.data[11]>.9);
      camera.rotateY(.99*camera.fov*Math.PI/360);
      camera.updateMatrixWorld();
      Post.prototype.render.call(post,null,null,params,world);
      assert.equal(post.data[14],1);
      assert.ok(post.data[11]<.1);
      assert.equal(post.data[5],before);
    }
  }
});

test('leaf gaps affect the depth pass, leave wood solid and do not depend on frame number',()=>{
  assert.ok(shader.includes(forestLight) && postShader.includes(forestPost));
  assert.match(shader,/select\(0\.,v\.uv\.y,item\.surface\.w==12\.\)/);
  assert.match(shader,/fn leafMask[^]*?if \(crownOpening\(v\.plane\)\) \{ discard; \}/);
  assert.doesNotMatch(forestLight,/frame\.ground\.z|v\.clip|textureSample/);
  assert.match(forestLight,/visibility\*\(1\.12-\.12\*visibility\)/);
  assert.match(shader,/forestBeam\(canopyLight,shadow,forest\)/);
  assert.match(shader,/forestBeam\(cover,shadow,k\)/);
  assert.match(postShader,/discVisibility\(inv\)/);
});
