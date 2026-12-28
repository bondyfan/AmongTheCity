// Exercise the shipped WebGPU renderer against native Dawn, without a browser.
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync, writeFileSync} from 'node:fs';
import {createCanvas,ImageData,Image,Path2D} from '@napi-rs/canvas';
import {create,globals} from 'webgpu';

assert(process.argv[2]?.endsWith('.png'),'Supply the output PNG path');
assert(['win32','darwin'].includes(process.platform));
if (process.platform==='darwin' && !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
assert(!process.versions.chrome && !process.versions.electron);
register(new URL('../three-alias.mjs',import.meta.url));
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
const THREE=await import('three');
const {openRenderer}=await import('../../js/webgpu/renderer.js');
const {makeSky,updateSky}=await import('../../js/sky.js');
const {gradeFor}=await import('../../js/postfx.js');
const {climate}=await import('../../js/climate.js');
const {getSettings,quality}=await import('../../js/settings.js');
const {makeMaterials,buildChunkMeshes}=await import('../../js/meshes.js');
const {loadCity}=await import('../../js/geo.js');
const {Terrain}=await import('../../js/terrain.js');
const {fetchGrid}=await import('../../js/mapgrid.js');
const {makeCarMesh}=await import('../../js/vehicles.js');
const base='data/regions/cz/';
globalThis.fetch=async path=>{
  if(!path.startsWith(base)||path.includes('..'))throw Error(path);
  return new Response(readFileSync(new URL('../../public/'+path,import.meta.url)));
};
const city=await loadCity(base+'manifest.json');
await city.ensureTiles(0,-200);
const terrain=new Terrain();
for(const x of [-1,0])for(const z of [-1,0]){
  terrain.grids.set(x+','+z,new Int16Array(await fetchGrid(base,'terrain',x,z,terrain.n)));
}
Object.assign(globalThis,{ImageData,Image,Path2D,document:{
  createElement(type){
    assert.equal(type,'canvas');
    // Skia exposes data() but the game's texture uploader expects .data only on raw pixel arrays.
    return Object.defineProperty(createCanvas(1,1),'data',{value:undefined});
  },
  body:{classList:{contains:()=>false}},getElementById:()=>null,
}});
const width=1280,height=720;
let texture,uploads=0;
const context={
  configure({device,format}){
    texture=device.createTexture({format,size:[width,height],usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    device.queue.copyExternalImageToTexture=({source},dst,[w,h])=>{
      const pixels=source.getContext('2d').getImageData(0,0,w,h).data;
      device.queue.writeTexture(dst,pixels,{bytesPerRow:w*4},[w,h]);
      uploads++;
    };
  },
  getCurrentTexture:()=>texture,
  unconfigure:()=>texture.destroy(),
};
const surface={width,height,getContext(type){assert.equal(type,'webgpu');return context;}, remove(){}};
const errors=[];
const gpu=await openRenderer(error=>{console.error(error.message);errors.push(error);},surface);
try {
  assert(gpu.device instanceof GPUDevice && texture instanceof GPUTexture);
  console.log('Native API verified:',gpu.constructor.name,gpu.label,texture.format);
  const scene=new THREE.Scene(),sky=makeSky(scene);
  const camera=new THREE.PerspectiveCamera(54,width/height,.06,1100);
  const renderer={domElement:surface,info:{render:{frame:0}},shadowMap:{needsUpdate:true}};
  const mats=makeMaterials();
  Object.assign(mats,{facades:true,terrain,hidden:new Set()});
  for(let cx=-1;cx<3;cx++)for(let cz=-3;cz<0;cz++){
    const chunk=buildChunkMeshes(city,cx,cz,mats);
    assert(chunk);
    scene.add(chunk);
  }
  const car=makeCarMesh(0xe82a17,'octavia').group;
  const ground=terrain.heightAt(-40,-173.6);
  car.position.set(-40,ground+.12,-173.6);
  car.rotation.y=-Math.PI/2-.022;
  scene.add(car);
  camera.position.set(-47.5,ground+3.1,-178);
  camera.lookAt(-38,ground+1,-173);
  updateSky(sky,.53,camera,scene,ground);
  renderer.toneMappingExposure=sky.exposure;
  const settings={...getSettings(),...quality.presets.high,preset:'high'};
  assert.equal(settings.graphicsApi,'webgpu');
  console.log('Game settings:',settings.preset,'shadow map',settings.shadowRes);
  const frame={renderer,scene,sky,camera,climate,grade:gradeFor(sky.warm,sky.nightK),
      settings,blur:0,vertical:0,flare:0};
  gpu.render(frame);
  await gpu.device.queue.onSubmittedWorkDone();
  if(errors.length)throw errors[0];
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
  assert.equal(errors.length,0);
  assert(uploads>0,'Missing canvas texture uploads');
  const out=createCanvas(width,height);
  out.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  writeFileSync(process.argv[2],out.toBuffer('image/png'));
  console.log({opaque:gpu.draws.opaque.length,shadow:gpu.draws.casters.length,uploads,errors:errors.length});
}finally{gpu.dispose();delete navigator.gpu;}
