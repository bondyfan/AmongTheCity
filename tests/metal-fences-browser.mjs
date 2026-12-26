// One isolated local game, actual streamed terrain, vehicle solver and WebGPU.
// Launch via atc-heavy. Pass a capture directory outside the shared checkout.
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
const dir=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Use atc-heavy and supply an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
let browser,page,server;
const report={shots:[],errors:[]};
const log=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(report,null,2));
async function capture(name) {
  const view=await page.evaluate(async()=>{
    checkGPU();
    const p=window.trial;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const {world,graphicsApi}=__atc, {fences}=world.gardens;
    const flap=[...fences.metal.moving.values()];
    return {api:graphicsApi,frames:p.frames,vehicle:[p.car.x,p.car.y,p.car.z],speed:p.car.speed,
      offset:p.offset(),damage:p.car.damage??0,normal:p.impacts,events:p.events,
      solid:p.solid(),moving:flap.map(f=>({broken:f.broken,angle:f.angle,visible:
        p.backend.draws.opaque.some(d=>d.buffers?.attributes?.[0]===f.mesh.geometry.attributes.position)}))};
  });
  report.shots.push({name,...view});
  console.log(name,JSON.stringify(view));
  log();
  assert.ok(view.api==='webgpu' && view.frames);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,timeout:30000});
  return view;
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:5496,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{console.error(e.message);report.errors.push(e.message);});
  page.on('console',m=>{ if (/^WebGPU:|GPUValidation|Invalid ShaderModule/.test(m.text())) report.errors.push(m.text().slice(0,200)); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,mouseLook:false,
      season:'summer',weather:'clear',graphicsApi:'webgpu',volume:.3,chatter:false,chatVoice:false,v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.checkGPU=()=>{
      const canvas=document.querySelector('#atc-webgpu');
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
        !canvas.getContext('webgpu')?.getConfiguration()?.device) throw Error('No active WebGPU device');
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  const button=name=>page.getByRole('button',{name,exact:true});
  await button('Město a pravidla').click();
  await page.locator('.atc-cities input').check();
  await button('Pardubice').click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('.welcome-film'),null,{timeout:210000});
  await page.evaluate(()=>checkGPU());
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') && __atc.career.welcomeReady() && __atc.game.mode==='play');
  console.log('WebGPU active');
  await page.evaluate(async()=>{
    checkGPU();
    const {player,world}=__atc;
    const time=await import('/js/worldclock.js');
    time.overrideTod(.57);time.overrideSky(.57);
    const x=2453,z=293;
    await world.city.ensureTiles(x,z);
    world.terrain.ensure?.(x,z);
    Object.assign(player.pos,{x,z});
    player.y=world.walkY(x,z);
    player.heading=1.7;
  });
  await page.waitForFunction(()=>{
    checkGPU();
    const {world}=__atc;
    return world._detail.get('20,2')==='full' && world._detail.get('20,1')==='full' &&
      world.gardens.contacts.collide({x:2448.5,z:300},.36) && world.terrain.ready(2448.5,300);
  },null,{timeout:130000});
  await page.evaluate(()=>new Promise(resolve=>{let i=0;function next(){if (++i>50) resolve();else requestAnimationFrame(next);}next();}));
  report.site=await page.evaluate(async z0=>{
    checkGPU();
    const {world,player,camera,vehicles,graphicsApi}=__atc, {fences,contacts}=world.gardens;
    const {Clock}=await import('/libs/three.module.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {driveStep}=await import('/js/vehicles.js');
    const {audioGraph}=await import('/js/audio.js');
    const p=window.trial={frames:0,impacts:[],events:[],audio:[]};
    function through(x,z,u,v) {
      const car=vehicles.add('fabia',x,z,Math.atan2(x-u,z-v),0xc43e22,0);
      car.speed=4;
      let peak=0;
      try {
        for (let i=0;i<500 && Math.hypot(car.x-u,car.z-v)>.5;i++) {
          driveStep(car,{gas:Math.max(0,(4-car.speed)*.5),steer:0,brake:false},1/60,world,null);
          peak=Math.max(peak,car.impactV);
          if (peak>.01) break;
        }
        return {from:[x,z],to:[u,v],end:[car.x,car.z],peak,arrived:Math.hypot(car.x-u,car.z-v)<=.5};
      } finally { vehicles.remove(car); }
    }
    const lanes=[through(2429.9,235.2,2414.7,238),through(2415,255.65,2436,252.14)];
    const panels=[...fences.active].filter(([id])=>id<0).flatMap(([,lot])=>lot.parts);
    const across=panels.filter(q=>q.a.x>2440 && q.a.x<2460 && Math.abs(q.a.z-z0)<15 && q.kind==='iron');
    across.sort((a,b)=>Math.abs(a.a.z-z0)-Math.abs(b.a.z-z0));
    const {a,b}=across[0], dx=b.x-a.x,dz=b.z-a.z, len=Math.hypot(dx,dz), nx=-dz/len,nz=dx/len;
    const {x,z}=a, y=world.walkY(x,z);
    if (nx<.8) throw Error('Unexpected fence direction');
    p.offset=()=>(p.car.x-x)*nx+(p.car.z-z)*nz;
    p.solid=()=>contacts.collide({x,z},.38,{y});
    p.spawn=(dist,speed)=>{
      if (p.car) vehicles.remove(p.car);
      p.car=vehicles.add('fabia',x+nx*dist,z+nz*dist,Math.atan2(nx,nz),0xc43e22,0);
      p.car.speed=speed;
      p.impacts=[];
    };
    p.run=n=>{
      for (let i=0;i<n;i++) {
        const c=p.car;
        driveStep(c,{gas:0,brake:false,steer:0},1/60,world,null);
        fences.step(1/60,player.pos);
        if (c.impactV) p.impacts.push([c.impactWith,c.impactV,c.speed]);
        c.mesh.position.set(c.x,c.y,c.z);
        c.mesh.rotation.y=c.heading;
      }
    };
    const source=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      if (p.sounding) p.audio.push({rate:this.buffer.sampleRate,samples:Array.from(this.buffer.getChannelData(0))});
      return source.apply(this,args);
    };
    const sound=fences.metal.sound;
    fences.metal.sound=(...args)=>{
      p.events.push(args);
      p.sounding=true;
      try { return sound(...args); } finally { p.sounding=false; }
    };
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      camera.position.set(x+6.6,y+3.1,z+6.3);
      camera.lookAt(x+.55,y+.76,z);
      camera.fov=38;
      camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      p.backend=this;
      const result=render.call(this,frame);
      p.frames++;
      return result;
    };
    Clock.prototype.getDelta=()=>0;
    p.spawn(4.5,0);
    const gates=[[2424.3,236.2],[2430.7,253.1],[2460.8,367],[2366.75,290.7],[2365.85,286]];
    return {api:graphicsApi,panels:panels.length,source:[x,y,z],normal:[nx,nz],lanes,
      audio:audioGraph()?.ctx.state,gateTests:gates.map(([x,z])=>({x,z,blocked:contacts.collide({x,z},1.35)}))};
  },Number(process.env.ATC_FENCE_Z??300));
  console.log('Kyjevska',report.site);
  log();
  assert.ok(report.site.gateTests.every(g=>!g.blocked));
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  await page.waitForFunction(()=>trial.frames>5);
  assert.ok((await capture('01-plot')).solid);
  await page.evaluate(()=>{checkGPU();trial.spawn(2.85,2.4);trial.run(18);});
  const slow=await capture('02-naraz');
  assert.ok(slow.solid && slow.offset>1.8 && Math.abs(slow.speed)<1 && slow.events.length===1 && !slow.events[0][5]);
  await page.evaluate(()=>{checkGPU();trial.run(45);trial.spawn(4.5,18);trial.run(11);});
  const hard=await capture('03-pad');
  assert.ok(!hard.solid && hard.moving.some(f=>f.broken && f.visible) && hard.events.length===2 && hard.events[1][5]);
  assert.ok(hard.damage>slow.damage && slow.damage<.01);
  await page.evaluate(()=>{checkGPU();trial.run(17);});
  const end=await capture('04-prujezd');
  assert.ok(end.offset< -2 && end.speed>0 && end.speed<18 && !end.solid && end.events.length===2);
  const clips=await page.evaluate(()=>trial.audio);
  report.clips=clips.map(c=>({rate:c.rate,length:c.samples.length}));
  assert.equal(clips.length,2);
  for (const [j,{rate,samples}] of clips.entries()) {
    const n=samples.length, wav=Buffer.alloc(44+2*n);
    wav.write('RIFF');wav.writeUInt32LE(36+2*n,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
    wav.write('data',36);wav.writeUInt32LE(2*n,40);
    samples.forEach((v,i)=>wav.writeInt16LE(Math.round(v*32767),44+2*i));
    writeFileSync(join(dir,j?'pruraz.wav':'dotyk.wav'),wav);
  }
  assert.deepEqual(report.errors,[]);
  assert.ok(report.site.lanes.every(l=>l.arrived && !l.peak));
  report.passed=true;
} finally {
  log();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
