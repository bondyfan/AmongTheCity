import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { climate, sampleClimate } from '../js/climate.js';
import { clearDaylight } from '../js/webgpu/atmosphere.js';
import { postShader } from '../js/webgpu/post-shader.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { makeSky,updateSky }=await import('../js/sky.js');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { fillFrame,frameSize,roofOffset }=await import('../js/webgpu/lighting.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { cityFields }=await import('../js/webgpu/city-light.js');
const { personFields }=await import('../js/webgpu/person-shadow.js');
const city={czech:true,origin:{lat:50.03,lon:15.78}};

function frame({season='summer',weather='clear',hour=12,open=0,radius=600}={}) {
  const scene=new T.Scene(),sky=makeSky(scene),camera=new T.PerspectiveCamera();
  sky.fogOpen=open;
  sky.fogScale=radius*.88/900;
  const saved={...climate};
  try {
    Object.assign(climate,sampleClimate(Date.UTC(2026,6,15),city,{season,weather}));
    updateSky(sky,hour/24,camera,scene);
    const data=new Float32Array(frameSize);
    data.fill(-1,roofOffset);
    fillFrame(data,new SceneDraws(),{scene,camera,sky,renderer:{toneMappingExposure:sky.exposure},climate},
      {width:1600,height:900});
    assert.ok(data.subarray(roofOffset).every(v=>v===-1));
    const air=data.slice(roofOffset-4,roofOffset);
    return {sky,air,horizon:data.slice(48,51),near:data[51],far:data[55],clear:clearDaylight(sky,climate)};
  } finally { Object.assign(climate,saved); }
}

test('clear midday separates nearby trees and still reaches the original horizon colour at the ring',()=>{
  for (const season of ['summer','winter']) {
    const {air,horizon,near,far,clear}=frame({season});
    assert.ok(clear>.8);
    assert.ok(air[0]<air[1] && air[1]<air[2]);
    assert.ok(air[2]-air[0] < .6*(horizon[2]-horizon[0]));
    assert.ok(air[3]>near && air[3]<=far);
    const haze=d=>.16*T.MathUtils.smoothstep(d,23,air[3]);
    assert.equal(haze(20),0);
    assert.ok(haze(100)>0 && haze(100)<.02);
    assert.ok(haze(200)>haze(100) && haze(200)<.08);
    assert.equal(haze(far),.16);
  }
});

test('a view over open terrain retains the same near ring and the full streaming wall',()=>{
  for (const radius of [240,480,720,1200]) {
    const street=frame({radius}),land=frame({radius,open:1});
    assert.ok(land.far>street.far && land.sky.fogVis>=land.far);
    assert.equal(land.air[3],street.air[3]);
    assert.equal(street.far,Math.fround(radius*.88));
    assert.equal(land.near,Math.fround(land.far*.66));
    assert.ok(land.air[3]>=236 && land.air[3]<=Math.max(236,street.far));
  }
  assert.match(shader,/max\(mist\+air,smoothstep\(frame\.haze\.w,frame\.zenith\.w,distance\)\)/);
});

test('sunset, night, fog and precipitation keep their original tint and density',()=>{
  for (const setup of [{hour:20.45},{hour:0},{weather:'fog'},{weather:'rain'},{weather:'snow'}]) {
    const {clear,air,horizon}=frame(setup);
    assert.equal(clear,0);
    assert.deepEqual(air.slice(0,3),horizon);
    assert.equal(air[3],236);
  }
  assert.ok(frame({weather:'fog',open:1}).far<.25*frame().far);
});

test('solar elevation and arriving weather ease the correction in and out continuously',()=>{
  const sky={sunDir:{y:0}},weather={fog:0,rain:0,flakes:0,cloud:0};
  let value=0;
  for (let i=0;i<=500;i++) {
    sky.sunDir.y=i/1000;
    const next=clearDaylight(sky,weather);
    assert.ok(next>=value && next-value<.006);
    value=next;
  }
  assert.equal(value,1);
  for (let i=0;i<=1000;i++) {
    weather.fog=i/1000;
    const next=clearDaylight(sky,weather);
    assert.ok(next<=value && value-next<.003);
    value=next;
  }
  assert.equal(value,0);
});

test('grass and geometry share the same air, woodland shafts stay independent of the diffuse tint',()=>{
  assert.ok(shader.includes(cityFields));
  assert.ok(shader.includes(personFields));
  assert.match(shader.replace(cityFields,'').replace(personFields,''),
    /scroll: vec4f,\s+surfaceLights: vec4f,\s+cropCar: vec4f,\s+cropRight: vec4f,\s+cropBack: vec4f,\s+air: vec4f,\s+roofMetres:/);
  assert.match(shader,/smoothstep\(23\.,frame\.air\.w,distance\)/);
  assert.match(shader,/throughAir\(rgb,length\(v\.position\),item\.flags\.w\)/);
  assert.match(shader,/throughAir\(rgb,distance,item\.flags\.w\)/);
  assert.match(postShader,/let diffuse=mix\([^\n]+u\.toSun\.w\)/);
  assert.match(postShader,/let shafts=lit\*stride[^\n]+u\.light\.rgb;\s+return u\.up\.w\*\(air\+shafts\);/);
});
