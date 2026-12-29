// One local guest. No room traffic, account services or score submission.
// Use atc-heavy, CAPTURE_DIR and (if needed) PLAYWRIGHT_MODULE.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy and CAPTURE_DIR');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const errors=[];
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:"127.0.0.1",port:0,watch:null,hmr:false},logLevel:"error"});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:960,height:540},serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320))});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule/.test(m.text())) errors.push(m.text().slice(0,220));
    if (m.text().startsWith('[patrol]')) console.log(m.text());
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:120,peds:0,police:.70,volume:0,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look','1-m01-m01');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:972,z:-636,heading:.22},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() &&
    __atc.game.mode==='play' && __atc.police && __atc.world.ready(__atc.player.pos),null,{timeout:145000});
  const device=await page.evaluate(async()=>{
    const d=deviceForGame();
    await d.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);clock.overrideSky(.60);
    return {api:__atc.graphicsApi,gpu:d.adapterInfo?.vendor,chip:d.adapterInfo?.architecture,
      choice:__atc.career.live().choice,online:!!__atc.net};
  });
  console.log(device);
  assert.ok(device.choice.realistic && device.choice.freeroam && !device.online);
  const data=await page.evaluate(async()=>{
    const {vehicles,police,traffic:t,game,player,wanted}=__atc;
    const {laneAt}=await import('/js/ailane.js');
    const {roadView}=await import('/js/patrol-recognition.js');
    const {crewPresent}=await import('/js/police-presence.js');
    if(__atc.graphicsApi!=='webgpu'||!deviceForGame()) throw Error('API changed');
    const north=t.edges.find(e=>e.a.x===986.2&&e.b.x===953.4);
    const south=t.edges.find(e=>e.a.x===922.8&&e.b.x===982.1);
    function patrol(e,startS){
      const now=t.now();
      const p=t._fixed({key:'0,0/-'+startS,kind:'octavia',seed:25,t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[]});
      p.police=1;p.stops=null;
      t._nomTo(p,now);
      t._attach(p,now,t._nomPose(p,now));
      if(!p.car) return;
      p.car.speed=p.body.speed=13;
      return p.car;
    }
    const p=laneAt([{e:north,base:0}],0,0,65,1.8,{});
    const me=vehicles.add('octavia',p.x,p.z,Math.atan2(-p.dx,-p.dz),0x445566);
    me.y=police._roadY({edge:north,s:65,x:p.x,z:p.z});
    me.speed=22; me.ignition='running';
    game.car=me;player.setInCar(me);
    const cars=[patrol(north,21)??patrol(north,12)??patrol(north,31),
      patrol(south,128)??patrol(south,144)??patrol(south,116)??patrol(south,161)];
    if(cars.some(c=>!c))throw Error("Occupied approach");
    wanted.restore({heat:250,victims:12});
    // Isolate spontaneous detections from timed reinforcements.
    police._recruitAt=Infinity;
    const log=[],drive=police.update.bind(police);
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No police step')),40000);
      let elapsed=0;
      police.update=(dt,ctx)=>{
        drive(dt,ctx);
        if(__atc.graphicsApi!=='webgpu'||!deviceForGame())return reject(Error('Lost GPU'));
        elapsed+=dt;
        const row=cars.map(c=>{
          const d=Math.hypot(me.x-c.x,me.z-c.z);
          return {d:+d.toFixed(1),y:c.y,crew:crewPresent(c,c.ai??c.pursuit),
            clear:roadView(police,c,d),active:!!c.pursuit,sees:!!c.pursuit?.sees,siren:!!c.siren};
        });
        if(!log.length||elapsed>=log.length*.25)log.push({t:elapsed,row});
        if(elapsed>=2){
          clearTimeout(timer);
          police.update=drive;
          resolve({stars:wanted.stars(),seen:wanted.seen(),traffic:t.cars.size,log});
        }
      };
    });
  });
  console.log(JSON.stringify({data,errors}));
  await writeFile(join(dir,'encounter.json'),JSON.stringify({device,data,errors},null,2));
  assert.equal(data.stars,5);
  assert.ok(data.seen && data.log[0].row.every(c=>c.crew&&c.clear&&c.active&&c.sees&&c.siren));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
