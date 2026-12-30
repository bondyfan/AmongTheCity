// One local game page, actual city colliders, a scheduled witness, and a
// controlled passing car injected into the crowd's normal collision list.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
let server, browser, page;
const errors=[];
try {
  server=await createServer({server:{host:'127.0.0.1',port:54987,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:960,height:540}});
  page.setDefaultTimeout(85000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message.slice(0,200));});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule|^WebGPU:/.test(m.text())) errors.push(m.text().slice(0,200));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(r.request().method()) ||
        /\/(local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',resScale:1,
      season:'summer',weather:'clear',volume:0,chatter:true,chatVoice:false,chatBubbles:false,mouseLook:false,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Host',realistic:true},pos:{x:25,z:-122,h:-Math.PI/2},
      look:'1-hg_tara-hg_tara',welcome:{v:1,phase:'explore',elapsed:130}}));
    window.checkGPU=()=>{
      const el=document.querySelector('#atc-webgpu');
      const device=el?.getContext('webgpu')?.getConfiguration()?.device;
      if(window.__atc?.graphicsApi!=='webgpu' || !el?.clientWidth || !el.height || !(device instanceof GPUDevice))
        throw Error('Inactive WebGPU device');
      return device;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60); clock.overrideSky(.60);
  });
  await page.locator('.atc-welcome').click();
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
    const a=__atc,{player,peds,chatter,traffic,world,camera}=a;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {hullContains}=await import('/js/carhull.js');
    const {WORLD_EPOCH_MS}=await import('/js/config.js');
    const {x,z}=player.pos;
    const r={p:[[x+12,z,-1,0,1],[x-8,z,-1,0,1]],_pedCum:[0,20]};
    const flow={span:20,steps:[{r}],speed:0,phase:9.4,pass:.1,offset:-.1};
    const p=peds._attach({flow,span:20,steps:flow.steps,speed:0,seed:11654723,cross:[],lat:0},peds.now());
    const update=peds.update, render=WorldRenderer.prototype.render, react=peds.reactions.update;
    let c;
    const b=window.report={t:0,events:[[],[]],clear:true,max:[0,0],shots:{},arms:[0,0]};
    chatter._ambCd=chatter._pairT=chatter._proxT=120; chatter._driverAt=Infinity;
    peds.update=function(dt,...args) {
      b.t+=dt;
      if ((b.t>6 && b.t<8.2) || b.t>11) {
        const from=b.t>11 ? player.pos : {x,z};
        c ??= a.vehicles.add('octavia',from.x-10,from.z,-Math.PI/2,0x2977ba,0);
        c.speed=11;
        c.x+=dt*c.speed;
        c.y=world.surfaceY(c.x,c.z,c.y).y;
        c.mesh.position.set(c.x,c.y,c.z);
        this.cars.push(c);
      } else if (c) {
        a.vehicles.remove(c);
        c=null;
      }
      update.call(this,dt,...args);
    };
    peds.reactions.update=function(dt,...args) {
      react.call(this,dt,...args);
      if (b.t>.15 && !b.models) {
        b.models=[player._cit.avatar?.id,p.cit.avatar?.id];
        chatter._utter(p,null,'player_near_nazdar','Nazdar, jak je?','friendly',null,1.7);
      }
      if (b.t>2.2 && !b.horn) {b.horn=true; traffic.onHonk(x,z-8);}
      if (b.t>3.7 && !b.crash) {b.crash=true; world.crashDebris(x+5,player.y,z,0x999999,2,1);}
      if (b.t>9.2 && !b.control) {b.control={...player.pos}; a.input.keys.add('KeyW');}
      if (b.t>9.85 && b.walk==null) {
        a.input.keys.delete('KeyW');
        b.walk=Math.hypot(player.pos.x-b.control.x,player.pos.z-b.control.z);
        b.rejoin=Math.abs(p.z-z); b.hp=p.hp;
        peds.onGunfire({id:'street-test',x:x+6,z,y:player.y+1.4,end:{x:x+6,z,y:player.y+26},
          at:WORLD_EPOCH_MS+peds.now()*1000});
      }
      const actors=[player,p];
      for (let i=0;i<2;i++) {
        const actor=actors[i], kind=this.states.get(actor)?.current?.kind;
        if (kind && !b.events[i].includes(kind)) b.events[i].push(kind);
        const pos=actor.pos ?? actor;
        if (c && b.t<9) {
          if (hullContains(c,pos.x,pos.z,i ? .35 : .38)) b.clear=false;
          b.max[i]=Math.max(b.max[i],Math.abs(pos.z-z));
        }
        const j=(actor._cit ?? actor.cit).parts;
        if (kind==='wave' && j) b.arms[i]=Math.max(b.arms[i],j.armL.rotation.x,j.armR.rotation.x);
      }
      if (b.t>11 && !b.interrupt && player.dodge?.phase>.34) {
        b.interrupt=player.dodge.phase;
        a.input.keys.add('KeyW');
      } else if (b.interrupt || b.t>12) {
        b.cancelled=!player.dodge && player.speed>0;
        a.input.keys.delete('KeyW');
        a.vehicles.remove(c);
        b.done=true;
        this.update=react; peds.update=update;
      }
    };
    WorldRenderer.prototype.render=function(frame) {
      if (this.device!==checkGPU()) throw Error('WebGPU renderer changed');
      const key=b.t>.94 && b.t<1.3 ? 'greeting' : b.t>4.05 && b.t<4.2 ? 'crash' :
        c && b.t<8 && c.x>x-3.1 && c.x<x-.4 ? 'dodge' : b.t>10.31 && b.t<10.7 ? 'cover' : null;
      if (capture && key) {
        if (key==='dodge') {
          camera.position.set(x+5.25,player.y+2.6,z-4.25);
          camera.lookAt(x+.3,player.y+.85,z);
        } else {
          camera.position.set(x+1.55,player.y+1.33,z-3.5);
          camera.lookAt(x+1.3,player.y+.95,z);
        }
        camera.updateMatrixWorld(true);
      }
      const result=render.call(this,frame);
      if (capture && key && !b.shots[key]) b.shots[key]=this.canvas.toDataURL('image/jpeg',.92);
      if (b.done) WorldRenderer.prototype.render=render;
      return result;
    };
  },!!dir);
  await page.waitForFunction(()=>!!checkGPU() && report.done,null,{timeout:100000});
  const {shots,...result}=await page.evaluate(()=>report);
  console.log(JSON.stringify(result));
  if (dir) {
    await mkdir(dir,{recursive:true});
    for (const [name,data] of Object.entries(shots))
      await writeFile(join(dir,name+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
  }
  assert.ok(result.models.some(id=>id?.startsWith('hg_')));
  for (const events of result.events) for (const kind of ['wave','look','startle','dodge','cover']) assert.ok(events.includes(kind),kind);
  assert.ok(result.arms.every(x=>x>1) && result.max.every(x=>x>1.38));
  assert.ok(result.clear && result.hp===100 && result.walk>.6 && result.rejoin<.08);
  assert.ok(result.interrupt>0 && result.interrupt<1 && result.cancelled);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
