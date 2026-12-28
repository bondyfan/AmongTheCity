// One offline guest. Run through atc-heavy with node --max-old-space-size=3072.
// PLAYWRIGHT_MODULE can point to an existing playwright-core/index.mjs.
import { createServer } from 'vite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

if(!process.env.ATC_HEAVY_SLOT)throw Error('Run with atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
const wait=(fn,arg,timeout=60000)=>page.waitForFunction(fn,arg,{timeout});
try {
  server=await createServer({server:{host:'127.0.0.1',port:54974,strictPort:true,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648},deviceScaleFactor:1});
  page.setDefaultTimeout(95000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{
    if(/WebGPU:|GPUValidation|Invalid ShaderModule/i.test(m.text())){
      errors.push(m.text().slice(0,800));
      console.error(errors.at(-1));
      page.close().catch(()=>{});
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  const manifest=JSON.parse(readFileSync('public/assets/people/manifest.json'));
  manifest.avatars=manifest.avatars.filter(a=>['m01','m07','m11','m06','f01','f03','f05','pm03'].includes(a.id));
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.endsWith('/assets/people/manifest.json'))return r.fulfill({json:manifest});
    if (u.startsWith(url+'account/') || u.startsWith(url+'api/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-look-free','1-m06-m06');
    // Start near the fields south of Pardubice, with an isolated local save.
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:2380,z:5370,h:0}}));
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:.78,mouseLook:false,chatter:false,chatVoice:false}));
    const original=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      original.call(this,opts);
      if (this.canvas.id==='atc-webgpu') window.activeDevice=opts.device;
    };
  });
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);
    clock.overrideSky(.60);
  });

  const free=page.locator('.atc-mode.free:enabled');
  if (await free.count()) {
    const picker=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (picker) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:120000});
  }
  console.log('starting');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && window.activeDevice instanceof GPUDevice &&
    (__atc.game.mode==='play' || document.querySelector('.welcome-film')) &&
    !document.getElementById('enter-overlay'),null,330000);
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film') && __atc.footCombat);

  console.log('WebGPU canvas ready',await page.evaluate(()=>[__atc.graphicsApi,__atc.player.pos,document.querySelector('#atc-webgpu')?.isConnected]));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {audioGraph,cachedSound}=await import('/js/audio.js');
    const {cropRustle}=await import('/js/crop-audio.js');
    const p=window.probe={frame:0,trace:[]};
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame){
      p.backend=this;p.frame++;
      return render.call(this,frame);
    };
    p.active=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===activeDevice && !__atc.net &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected && __atc.game.mode==='play';
    p.ready=()=>['crop-stems','crop-leaves'].every(k=>!!cachedSound(k));
    // Tap only the two crop layers without touching the listener or the volume control.
    const graph=audioGraph(), meter=graph.ctx.createAnalyser();
    const raw=new Float32Array(meter.fftSize);
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(node,...args){
      if(p.busy && node===graph.dry && this instanceof StereoPannerNode)connect.call(this,meter);
      return connect.call(this,node,...args);
    };
    const update=cropRustle.update;
    cropRustle.update=function(...args){
      p.busy=true;
      try{update.apply(this,args);}finally{p.busy=false;}
      if(!p.active() || !__atc.game.car)return;
      const car=__atc.game.car,c=p.backend.crops,id=c.read(car.x,car.z)&255;
      meter.getFloatTimeDomainData(raw);
      p.trace.push({kind:id>>3,v:car.vGround,cabin:__atc.cam().cabin,
        live:!!this.layers,rms:Math.sqrt(raw.reduce((s,t)=>s+t*t,0)/raw.length)});
    };
  });
  const check=async name=>{
    const audit=await page.evaluate(()=>probe.audit());
    console.log(name,audit);
    assert(audit.before>0 && audit.bent>0);
    assert.equal(audit.after,0);
  };
  await wait(()=>probe.active()&&probe.backend.crops.read(2380,5370)&&__atc.world.terrain.ready(2380,5370)&&probe.frame>25,null,60000);
  console.log(await page.evaluate(()=>[probe.backend.label,probe.backend.crops.day]));
  const car=await page.evaluate(()=>{
    let a=__atc,c=a.parked.find(c=>c.kind==='octavia'&&c.color===0x2061aa)||a.parked.find(c=>c.kind==='octavia');
    if(!c)return false;
    c.x=2380;c.z=5370;c.heading=0;c.y=a.world.walkY(c.x,c.z);
    Object.assign(a.player.pos,{x:c.x-1.6,z:c.z});a.player.y=c.y;
    return [c.kind,c.x,c.z];
  });
  console.log('car',car);assert.ok(car);
  await page.waitForTimeout(600);await page.keyboard.press('e');
  await wait(()=>!!__atc.game.car&&!__atc.player.boarding&&!__atc.player.doorAnim&&probe.ready(),null,14000);
  await page.keyboard.press('f');await wait(()=>__atc.game.car?.ignition==='running',null,10000);
  await page.evaluate(makeProbe);
  await check('parked');
  await page.keyboard.press('c');await wait(()=>__atc.cam().cabin&&__atc.cam().fpView&&probe.trace.at(-1).cabin,null,7800);
  await page.waitForTimeout(500);await check('cockpit');
  await page.keyboard.down('w');
  for(const z of [5342,5268]){
    await wait(goal=>probe.active()&&__atc.game.car?.z<goal,z,25000);
    await check('drive '+z);
  }
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  await wait(()=>probe.active()&&__atc.game.car.vGround<.18,null,14000);
  await page.keyboard.up('Space');
  await wait(()=>!probe.trace.at(-1).live && probe.trace.at(-1).rms===0,null,4000);
  await page.keyboard.press('c');
  await wait(()=>!__atc.cam().cabin);
  await page.keyboard.down('s');
  await wait(()=>probe.active()&&__atc.game.car.speed< -2&&probe.trace.at(-1).rms>.0001,null,13000);
  await check('reverse');
  await page.keyboard.up('s');
  const trace=await page.evaluate(()=>probe.trace);
  for(const k of [6,1])assert(trace.some(r=>r.cabin&&r.v>2&&r.kind===k&&r.rms>.0001));
  assert(trace.some(r=>!r.cabin&&r.live&&r.rms>.0001));

  // A second start, east across the road into pulses. Keep the throttle
  // down so the gap cannot be explained by slowing to a stop.
  await page.evaluate(async()=>{
    const {game,player,world}=__atc,x=2774,z=5150;
    await world.city.ensureTiles(x,z);
    Object.assign(game.car,{x,z,heading:-Math.PI/2,y:world.walkY(x,z),speed:0,steer:0,
      yaw:0,vGround:0,_lat:0,_vy:0,air:0,_grounded:false});
    Object.assign(player.pos,{x,z});
    probe.trace=[];
  });
  await page.keyboard.press('c');
  await wait(()=>probe.active()&&__atc.cam().cabin&&__atc.world.terrain.ready(2774,5150)&&
    (probe.backend.crops.read(2774,5150)&255)>>3===1);
  await page.keyboard.down('w');
  await wait(()=>probe.active()&&__atc.game.car.x>2860,null,25000);
  await page.keyboard.up('w');
  const crossing=await page.evaluate(()=>probe.trace.filter(r=>r.cabin&&r.v>2));
  const exit=crossing.findIndex(r=>r.kind===0 && r.rms<.0001);
  assert(exit>0 && crossing.slice(0,exit).some(r=>r.kind===1 && r.rms>.001));
  assert(crossing.slice(exit).some(r=>r.kind===13 && r.rms>.001));
  console.log('wheat, road, pulses',crossing.length,'moving frames');
  assert.deepEqual(errors,[]);
}finally{
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}

// Replay the live vertex function on the same WebGPU device, with the
// presented frame, track map and near instances. Count vertices in the
// Octavia's box before and after bending, ignoring hidden flower parts.
async function makeProbe(){
  const {shader}=await import('/js/webgpu/shaders.js');
  const {model,tuft}=await import('/js/webgpu/crops/plants.js');
  const p=window.probe;
  if(!p.active())throw Error('WebGPU required');
  const gpu=p.backend,device=gpu.device;
  const code=shader.replace('@vertex fn cropVertex','var<private> rawPlant:vec3f; fn cropVertex')
    .replace('out.p=brushCar','rawPlant=root+vec3f(pos.x,height,pos.y);out.p=brushCar')+`
  @group(0) @binding(5) var<storage, read> cases:array<vec4f>;
  @group(0) @binding(6) var<storage, read_write> tallies:array<atomic<u32>,4>;
  fn intrusion(v:vec3f)->bool {
    let a=frame.cropRight; let b=frame.cropBack;
    let q=v-frame.cropCar.xyz;
    let y=dot(q,cross(b.xyz,a.xyz));
    return y>.11 && y<1.6 && abs(dot(q,a.xyz))<a.w-.045 && abs(dot(q,b.xyz))<b.w-.055;
  }
  @compute @workgroup_size(64)
  fn verify(@builtin(global_invocation_id) index:vec3u){
    let i=index.x*5u;
    if(i>=arrayLength(&cases)){return;}
    let v=CropIn(cases[i],cases[i+1u],cases[i+2u].xy,cases[i+3u],cases[i+4u]);
    let result=cropVertex(v);
    if(result.clip.z== -1. && result.clip.w==1.){return;}
    atomicAdd(&tallies[0],1u);
    if(intrusion(rawPlant)){atomicAdd(&tallies[1],1u);}
    if(intrusion(result.p)){atomicAdd(&tallies[2],1u);}
    if(length(rawPlant-result.p)>.001){atomicAdd(&tallies[3],1u);}
  }
  `;
  const module=device.createShaderModule({code});
  const pipe=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'verify'}});
  const models=new Map();
  p.audit=async()=>{
    if(!p.active()||!__atc.game.car)throw Error('Missing WebGPU ride');
    const s=gpu.stands,car=__atc.game.car;
    const records=[];
    for(const [name,b] of s.batches){
      if(!b.count)continue;
      if(!models.has(name))models.set(name,(b.tier===2?tuft(b.shape):model(b.shape,!b.tier)).vertices);
      const vertices=models.get(name);
      for(let k=b.first*8;k<(b.first+b.count)*8;k+=8){
        if((s.buffer[k]-car.x)**2+(s.buffer[k+2]-car.z)**2>21)continue;
        const instance=s.buffer.subarray(k,k+8);
        for(let i=0;i<vertices.length;i+=10)records.push(...vertices.slice(i,i+10),0,0,...instance);
      }
    }
    const input=new Float32Array(records);
    const cases=device.createBuffer({size:input.byteLength,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.STORAGE});
    const tally=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_SRC|GPUBufferUsage.STORAGE});
    const output=device.createBuffer({size:16,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    try{
      device.queue.writeBuffer(cases,0,input);
      const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:
        [[0,gpu.uniforms],[4,gpu.crops.buffer],[5,cases],[6,tally]].map(([binding,buffer])=>({binding,resource:{buffer}}))});
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginComputePass();
      pass.setPipeline(pipe);pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(records.length/20/64));pass.end();
      encoder.copyBufferToBuffer(tally,0,output,0,16);
      device.queue.submit([encoder.finish()]);
      await output.mapAsync(GPUMapMode.READ);
      const [active,before,after,bent]=new Uint32Array(output.getMappedRange());
      output.unmap();
      return {active,before,after,bent};
    }finally{output.destroy();tally.destroy();cases.destroy();}
  };
}
