// Exercise the shipped WebGPU renderer against native Dawn, without a browser.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {writeFileSync} from 'node:fs';
import {createCanvas,ImageData} from '@napi-rs/canvas';
import {create,globals} from 'webgpu';

assert(process.argv[2]?.endsWith('.png'),'Supply the output PNG path');
assert(['win32','darwin'].includes(process.platform));
if (process.platform==='darwin' && !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
assert(!process.versions.chrome && !process.versions.electron);
register(new URL('./modules.mjs',import.meta.url));
Object.assign(globalThis,globals);
const backend=process.platform==='win32'?'d3d12':'metal';
const warp=process.argv.includes('--warp');
// The D3D12 backend enumerates WARP alongside physical adapters. Requesting
// forceFallbackAdapter would skip D3D12 enumeration entirely.
const flags=['backend='+backend,'verbose=1'];
const preferred=process.platform==='win32' && !warp;
let dawn=create(preferred?[...flags,'adapter=RTX']:flags);
async function requestAdapter(options){
  assert.equal(options.powerPreference,'high-performance');
  let adapter;
  try {
    adapter=await dawn.requestAdapter(options);
  } catch(error) {
    // Dawn rejects a named query if it enumerated adapters without finding the name.
    if(!preferred || !String(error).includes('Available adapters:')) throw error;
    dawn=create(flags);
    adapter=await dawn.requestAdapter(options);
  }
  assert(adapter,'No native WebGPU adapter on '+backend);
  const {vendor,architecture,device,description,isFallbackAdapter}=adapter.info;
  console.log({backend,description,vendor,device,architecture,isFallbackAdapter});
  // WARP can report isFallbackAdapter=false even though it runs on the CPU.
  const signature=[architecture,device,description].join(' ');
  const software=isFallbackAdapter || /basic[- ]render|warp|swiftshader/i.test(signature);
  assert(warp || !software,'Software adapter outside CI');
  if(warp)assert(software && vendor==='microsoft','Expected WARP');
  return adapter;
}
Object.defineProperty(navigator,'gpu',{configurable:true,value:{
  requestAdapter,getPreferredCanvasFormat:()=>dawn.getPreferredCanvasFormat(),
}});
import {installHost,photos,pixels as sourcePixels} from './host.mjs';
import {station} from './scene.mjs';
import {setTimeout as wait} from 'node:timers/promises';
const width=1280,height=720;
let texture,uploads=0;
const context={
  configure({device,format}){
    texture=device.createTexture({format,size:[width,height],usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    device.queue.copyExternalImageToTexture=({source},dst,[w,h])=>{
      const pixels=sourcePixels(source,w,h);
      device.queue.writeTexture(dst,pixels,{bytesPerRow:w*4},[w,h]);
      uploads++;
    };
  },
  getCurrentTexture:()=>texture,
  unconfigure:()=>texture.destroy(),
};

async function check(host){
  station();
  const {bindNativeDisplay}=await import('../../js/render-host.js');
  bindNativeDisplay(document.createElement('canvas'));
  const {getSettings,initSettings}=await import('../../js/settings.js');
  const {arrivalChoice}=await import('../../js/regionboot.js');
  const {loading}=await import('../../js/loading/screen.js');
  const {overrideTod}=await import('../../js/worldclock.js');
  const choice=arrivalChoice();
  assert(choice?.freeroam);
  loading.enter(choice);
  const {startGame}=await import('../../js/main.js');
  let graphics;
  await startGame(choice,()=>{},(apply,propose,api)=>{
    graphics=api;
    initSettings(apply,propose);
    api.onStatus=()=>{};
    api.onFailure=error=>{throw error;};
    return api.select(getSettings().graphicsApi);
  });
  const a=window.__atc;
  assert.equal(a.game.mode,'play');
  const gpu=graphics.backend;
  const settings=getSettings();
  assert.equal(settings.preset,'high');
  assert.equal(settings.graphicsApi,'webgpu');
  assert(gpu.device instanceof GPUDevice && texture instanceof GPUTexture);
  console.log('Native API verified:',gpu.constructor.name,gpu.label,texture.format);
  console.log('Game settings:',settings.preset,'shadow map',settings.shadowRes);
  overrideTod(.53);
  // The first presented frame dismisses the loading cover. The colour grade
  // is deliberately disabled under that cover in the shared post pass.
  host.frame();
  assert.equal(a.graphicsApi,'webgpu');
  await gpu.device.queue.onSubmittedWorkDone();
  const {peopleStats}=await import('../../js/characters/peopleload.js');
  const people=peopleStats();
  console.log('People',people);
  assert(people.state==='ready' && !people.failed.length);
  const grass=a.scene.userData.grass;
  for(let i=0;i<600;i++){
    a.stepGame(1/60,1/60);
    if(i%100===0)console.log('Warmup',i,grass.turf,grass.tuft,photos);
    if(i>60 && !document.getElementById('enter-overlay') && grass.ready && photos.loaded+photos.failed===photos.requested)break;
    await wait(1);
  }
  console.log('Ready',grass,photos,{camera:a.camera.position,chunks:a.world.built.size,traffic:a.traffic.cars.size});
  assert(grass.ready && grass.tuft>0 && grass.turf>0);
  assert(a.world.mats.ortho && a.world.built.size>100);
  assert(a.trees.canopyPatch()?.count>0);
  assert(a.traffic.cars.size>0);
  assert(!document.getElementById('enter-overlay'));
  for(let i=0;i<3;i++){
    await wait(17);
    host.frame();
    await gpu.device.queue.onSubmittedWorkDone();
    assert.equal(a.graphicsApi,'webgpu');
    assert.equal(graphics.backend,gpu);
  }
  console.log('Grade and scans',gpu.post.data[74],gpu.frame[371],gpu.frame[390],a.renderer.info.render.frame);
  assert(gpu.post.data[74]>0 && gpu.frame[371]>0 && gpu.frame[390]>0);
  assert.equal(gpu.canvas.width,width);
  assert.equal(gpu.canvas.height,height);
  const grassDraws=gpu.draws.opaque.filter(draw=>draw.material.userData.grassFade);
  console.log('Grass draws',grassDraws.map(draw=>draw.count));
  assert.deepEqual(grassDraws.map(d=>d.count).sort((a,b)=>a-b),
    [grass.turf,grass.tuft].sort((a,b)=>a-b),'Grass rings missing from the submitted frame');
  const trees=gpu.draws.opaque.filter(draw=>draw.kind===12 || draw.kind===13);
  assert(gpu.crowns.group && gpu.crowns.texture && gpu.draws.opaque.some(draw=>draw.crown),
    'Missing WebGPU far crowns');
  console.log('Tree atlas',gpu.crowns.texture.width,gpu.crowns.texture.height);
  const ground=gpu.draws.opaque.filter(draw=>draw.material.userData.photoAt);
  console.log('Near tree draws',trees.length,'ground photos in view',ground.length);
  assert(trees.length>0,'Missing near tree geometry');
  assert(ground.length>0,'Missing orthophotos in view');
  await gpu.device.queue.onSubmittedWorkDone();
  const bytesPerRow=width*4;
  const staging=gpu.device.createBuffer({size:bytesPerRow*height,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
  const encoder=gpu.device.createCommandEncoder();
  encoder.copyTextureToBuffer({texture},{buffer:staging,bytesPerRow},[width,height]);
  gpu.device.queue.submit([encoder.finish()]);
  await staging.mapAsync(GPUMapMode.READ);
  const pixels=new Uint8ClampedArray(staging.getMappedRange().slice(0));
  staging.unmap();staging.destroy();
  if(texture.format==='bgra8unorm')for(let i=0;i<pixels.length;i+=4){
    const a=pixels[i];pixels[i]=pixels[i+2];pixels[i+2]=a;
  }
  const sample=new Set();
  for(let i=0;i<pixels.length;i+=256)sample.add(pixels[i]*65536+pixels[i+1]*256+pixels[i+2]);
  assert(sample.size>500,'Output is missing scene detail');
  assert(gpu.draws.opaque.length>30 && gpu.draws.casters.length>5,'Missing world or shadow pass');
  assert.equal(graphics.backend,gpu);
  assert.deepEqual(host.errors,[]);
  assert(uploads>0,'Missing canvas texture uploads');
  const out=createCanvas(width,height);
  out.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  writeFileSync(process.argv[2],out.toBuffer('image/png'));
  console.log({opaque:gpu.draws.opaque.length,shadow:gpu.draws.casters.length,uploads});
  gpu.dispose();
}
const host=installHost(context,width,height);
try{
  await check(host);
  console.log('Passed');
}catch(error){
  console.error(error);
  process.exitCode=1;
}finally{
  host.close();
  delete navigator.gpu;
  process.exit(process.exitCode??0);
}
