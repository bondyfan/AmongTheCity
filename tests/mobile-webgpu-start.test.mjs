import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs',import.meta.url));
Object.defineProperty(globalThis,'navigator',{value:{maxTouchPoints:5,userAgent:'iPhone'},configurable:true});
const { WorldRenderer } = await import('../js/webgpu/renderer.js');
const { MobileSurfaces } = await import('../js/webgpu/mobile-surfaces.js');
const { GraphicsApi } = await import('../js/graphics-api.js');
const { shader } = await import('../js/webgpu/shaders.js');
const { direct } = await import('../js/welcome/film/director.js');
const { PerspectiveCamera, Scene } = await import('three');

test('mobile preloads the first drive and preserves cutouts and tree masks without starting jobs on handoff', async t => {
  const starts = [];
  const synchronous = [];
  globalThis.GPUBufferUsage = {UNIFORM:64};
  globalThis.GPUShaderStage = {FRAGMENT:2};
  t.after(() => {
    delete globalThis.GPUBufferUsage;
    delete globalThis.GPUShaderStage;
  });
  const device = {
    createBindGroupLayout:o=>o, createPipelineLayout:o=>o,
    createBindGroup:o=>Array.from(new Uint32Array(o.entries[0].resource.buffer.data),Boolean),
    createBuffer({size}) {
      return {data:new ArrayBuffer(size),getMappedRange(){return this.data;},unmap(){}};
    },
    createRenderPipeline(d) { synchronous.push(d); return d; },
    async createRenderPipelineAsync(desc) {
      starts.push(desc);
      return desc;
    },
  };
  const mobile = new MobileSurfaces(device,[{}, {}, {}]);
  const renderer = Object.assign(Object.create(WorldRenderer.prototype),{mobile,device,pipelines:new Map()});
  const jobs = [];
  mobile.prepare(renderer,jobs,27,70);
  assert.equal(starts.length,0);
  for (const run of jobs) await run();
  const count = starts.length;
  assert.equal(count,11);
  assert.equal(renderer.pipeline('back',true,true,0,false,false,70).fragment.entryPoint,'venueFragment');
  const glass=renderer.pipeline('back',true,true,1);
  assert.equal(glass.depthStencil.depthWriteEnabled,true);
  assert.equal(glass.fragment.targets[0].blend.color.dstFactor,'one-minus-src-alpha');
  assert.equal(renderer.pipeline('none',true,true,0,false,false,70).fragment.entryPoint,'venueFragment');
  assert.equal(renderer.pipeline('none',false,true,1,false,false,70).fragment.entryPoint,'venueFragment');
  assert.equal(renderer.pipeline('front',false,true,1).primitive.cullMode,'front');
  const pine = () => renderer.pipeline('back',true,true,0,true,true,12,true);
  const tree = pine();
  const coat = renderer.pipeline('none',true,true,0,true,false,27);
  const glow = renderer.pipeline('back',false,true,2);
  assert.equal(renderer.pipeline('back',true,true,0,true,false,10,true),tree);
  assert.equal(synchronous.length,0);
  const sign = renderer.pipeline('back',true,true,0,false,true);
  assert.match(shader,/const worldSamples = 1u/);
  assert.match(shader,/surfaceFlags.w==0u/);
  for (const p of [tree,coat,sign,glow]) {
    assert.equal(p.fragment.entryPoint,tree.fragment.entryPoint);
    assert.deepEqual(p.fragment.constants,{surfaceKind:p===coat?27:-1});
  }
  assert.deepEqual(mobile.modes.get(tree),[true,false,false,true]);
  assert.deepEqual(mobile.modes.get(coat),[true,false,false,false]);
  assert.deepEqual(mobile.modes.get(sign),[false,false,true,false]);
  assert.deepEqual(mobile.modes.get(glow),[false,true,false,false]);
  assert.equal(glow.fragment.targets[0].blend.color.dstFactor,'one');
  assert.equal(glow.depthStencil.depthWriteEnabled,false);
  assert.equal(coat.primitive.cullMode,'none');
  assert.equal(coat.vertex.entryPoint,'garmentVertex');
  const base=renderer.pipeline('back',true,true,0);
  for (const kind of [0,1,2,3,14,15])
    assert.equal(renderer.pipeline('back',true,true,0,false,false,kind),base);
  assert.equal(synchronous.length,2);
  assert.equal(pine(),tree);
  assert.equal(starts.length,count);
});

test('a mobile device interruption clears the active API and reports the failure once', async t => {
  t.mock.method(console,'warn',()=>{});
  let lose, failures=0, released=0;
  const api = new GraphicsApi({setApi(){}},assert.fail,async fail => {
    lose = fail;
    return {canvas:{isConnected:true},render(){},dispose(){released++;}};
  },true);
  api.onStatus = () => {};
  api.onFailure = () => { failures++; return true; };
  await api.select();
  api.world(true);
  assert.ok(api.render({}));
  assert.equal(api.active,'webgpu');
  lose(Error('stopped'));
  lose(Error('late'));
  assert.equal(api.active,null);
  assert.equal(api.backend,null);
  assert.equal(failures,1);
  assert.equal(released,1);
});

test('the mobile opening rehearses only after the video picture has become visible', () => {
  let visible=false, show;
  const calls=[];
  const ctx = {camera:new PerspectiveCamera(),scene:new Scene(),player:{},
    openingPicture:video=>calls.push(video?'video':'live')};
  const montage = {play(chapter,onPicture) { show=onPicture; return true; },prepare(){},update:()=>true};
  const film = direct(ctx,{
    kitchen:()=>{ calls.push('kitchen'); return {sample(){}}; },
    arrival:()=>{ calls.push('arrival'); return {sample:()=>({eye:[1,1,1],target:[0,0,0],fov:50})}; },
  },{
    mobile:true,reduced:false,opening:{montage,dispose(){}},now:()=>1,
    sound:{pause(){},dispose(){},startScore(){calls.push('score');}},
    overlay:{insert(){},dispose(){},videoVisible:()=>visible},
  });
  function draw() { film.update(.03); film.afterCamera(); film.presented(); }
  draw();
  show();
  draw();
  assert.deepEqual(calls,[]);
  visible=true;
  show();
  assert.deepEqual(calls,['video','score']);
  for(let i=0;i<80;i++) draw();
  assert.deepEqual(calls,['video','score','arrival']);
  film.dispose();
});
