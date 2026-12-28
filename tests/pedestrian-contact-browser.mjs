// One local guest, real game loop and street walkers on a short test route.
// Run via atc-heavy. CAPTURE_DIR optionally receives two stills.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
let server, browser, page;
const errors=[];
try {
  server=await createServer({server:{host:'127.0.0.1',port:54965,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.setDefaultTimeout(75000);
  page.on('pageerror',err=>{errors.push(err.message); console.error(err.message.slice(0,200));});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule|^WebGPU:/.test(m.text())) errors.push(m.text().slice(0,200));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',resScale:1,
      season:'summer',weather:'clear',volume:.3,chatter:true,chatVoice:true,chatBubbles:true,mouseLook:false,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      pos:{x:25,z:-122,h:-Math.PI/2},look:'1-m06-m06',welcome:{v:1,phase:'explore',elapsed:130}}));
    window.checkGPU=()=>{
      const el=document.querySelector('#atc-webgpu');
      const device=el?.getContext('webgpu')?.getConfiguration()?.device;
      if(window.__atc?.graphicsApi!=='webgpu' || !el?.clientWidth || !el.height || !(device instanceof GPUDevice))
        throw Error('Inactive WebGPU device');
      return device;
    };
    // Trace an actual decoded bump file through to Web Audio playback.
    const bytes=new WeakMap(), clips=new WeakMap();
    const read=Response.prototype.arrayBuffer, decode=BaseAudioContext.prototype.decodeAudioData;
    const start=AudioBufferSourceNode.prototype.start;
    window.played=[];
    Response.prototype.arrayBuffer=async function(...args) {
      const data=await read.apply(this,args);
      if (this.url.includes('/voices/bump_')) bytes.set(data,this.url.split('/').pop());
      return data;
    };
    BaseAudioContext.prototype.decodeAudioData=function(data,...args) {
      const clip=bytes.get(data), result=decode.call(this,data,...args);
      if (clip) result.then(b=>clips.set(b,clip),()=>{});
      return result;
    };
    AudioBufferSourceNode.prototype.start=function(...args) {
      const clip=clips.get(this.buffer);
      const result=start.apply(this,args);
      if (clip && this.context.state==='running') played.push(clip);
      return result;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60); clock.overrideSky(.60);
  });
  await page.getByRole('button',{name:'Hrát zdarma',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('.fp-stage canvas[data-api=webgpu]')
    ?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice);
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice,
    null,{timeout:180000});
  console.log('Active WebGPU',await page.evaluate(()=>[checkGPU().constructor.name,checkGPU().adapterInfo?.vendor]));
  await page.waitForFunction(()=>!!checkGPU() && __atc.game.mode==='play' && __atc.career.welcomeReady() && __atc.player.grounded);
  await page.evaluate(async capture=>{
    checkGPU();
    const a=__atc, {player,peds,chatter,input,camera}=a;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render, update=chatter.update;
    // Keep casual conversation and unrelated traffic out of the voice sample.
    chatter._ambCd=chatter._pairT=120;
    chatter._driverAt=Infinity;
    const origin={...player.pos};
    let b, walker;
    window.runPass=(name,seed,speed,offset,run)=>{
      checkGPU();
      if(walker) peds._drop(peds.peds.indexOf(walker));
      Object.assign(player.pos,origin);
      player.speed=0;
      const yaw=a.cam().camYaw, ux=-Math.sin(yaw), uz=-Math.cos(yaw);
      const point=d=>[origin.x+ux*d-uz*offset,origin.z+uz*d+ux*offset,-ux,-uz,1];
      const r={p:[point(14),point(-16)],_pedCum:[0,30]};
      const now=peds.now(), phase=14-(run?4:2.6)-now*speed;
      const flow={span:30,steps:[{r}],speed,phase,pass:.1,offset:-.1};
      walker=peds._attach({flow,span:30,steps:flow.steps,speed,seed,cross:[],lat:0},now);
      b=window.pass={name,ux,uz,t:0,min:Infinity,advance:0,turn:0,walkerTurn:0,events:[],lines:[],done:false};
      input.keys.add('KeyW');
      if (run) input.keys.add('ShiftLeft');
    };
    chatter.update=function(dt,ctx) {
      update.call(this,dt,ctx);
      if(!b || b.done) return;
      const p=walker;
      b.t+=dt;
      b.min=Math.min(b.min,Math.hypot(player.pos.x-p.x,player.pos.z-p.z));
      b.advance=(player.pos.x-origin.x)*b.ux+(player.pos.z-origin.z)*b.uz;
      for (const hit of ctx.bumps ?? []) if (hit.ped===p) {
        b.events.push(hit.force);
        b.hit=b.t;
      }
      if (b.hit) {
        b.turn=Math.max(b.turn,Math.abs(player._cit.parts.chest.rotation.y));
        b.walkerTurn=Math.max(b.walkerTurn,Math.abs(p.cit.parts.chest.rotation.y));
        for(const u of this._live) if(u.ped===p && !b.lines.includes(u.id)) b.lines.push(u.id);
      }
      if (b.advance>4.8 || b.t>3.6) {
        b.done=true; b.hp=p.hp;
        input.keys.delete('KeyW'); input.keys.delete('ShiftLeft');
      }
    };
    WorldRenderer.prototype.render=function(frame) {
      if (this.device!==checkGPU()) throw Error('WebGPU renderer changed');
      const shot=capture && b?.hit && !b.shot && b.t-b.hit>.155;
      if(shot) {
        const x=(player.pos.x+walker.x)*.5,z=(player.pos.z+walker.z)*.5;
        const side=b.name==='run' ? -.86 : 2;
        camera.position.set(x-side*b.uz+3.35*b.ux,player.y+1.48,z+side*b.ux+3.35*b.uz);
        camera.lookAt(x,player.y+1.05,z);
        camera.updateMatrixWorld(true);
      }
      const result=render.call(this,frame);
      if(shot) b.shot=this.canvas.toDataURL('image/jpeg',.92);
      return result;
    };
  },!!dir);
  for(const spec of [['walk',11654723,0,0,false],['pass',821356021,0,.92,false],['run',-2004359653,1.26,0,true]]) {
    await page.waitForFunction(()=>!!checkGPU() && __atc.chatter._bumpCd<=0 && __atc.player.speed<.01);
    await page.evaluate(spec=>runPass(...spec),spec);
    await page.waitForFunction(()=>!!checkGPU() && window.pass.done,null,{timeout:25000});
    const {shot,...row}=await page.evaluate(()=>pass);
    console.log(JSON.stringify(row));
    if (shot) {
      await mkdir(dir,{recursive:true});
      await writeFile(join(dir,row.name+'.jpg'),Buffer.from(shot.split(',')[1],'base64'));
    }
    assert.ok(row.advance>4.8 && row.min>=.569 && row.hp===100);
    if (row.name==='pass') {
      assert.equal(row.events.length,0);
      continue;
    }
    assert.equal(row.events.length,1);
    assert.equal(row.events[0]>=.62,row.name==='run');
    assert.ok(row.turn>.23 && row.walkerTurn>.23);
    assert.equal(row.lines.length,1);
    await page.waitForFunction(id=>played.some(file=>file.startsWith(id+'__')),row.lines[0],{timeout:5000});
  }
  console.log('Web Audio',await page.evaluate(()=>played));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
