// One offline guest. Exercise the keyboard and the real touch button on one page.
import assert from 'node:assert/strict';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
let server,browser,page;
const wait=(fn,timeout=20000)=>page.waitForFunction(fn,null,{timeout});
async function sample(label) {
  const state=await page.evaluate(()=>probe.state());
  console.log(label,JSON.stringify(state));
  return state;
}
try {
  const plugins=[{name:'siren-display',transform(code,id) {
    if (id.endsWith('/js/render-host.js')) return code+"\nbindNativeDisplay(document.createElement('canvas'));";
  }}];
  server=await createServer({plugins,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:940,height:440},hasTouch:true,serviceWorkers:'block'});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,320));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',v:2,resScale:1,graphicsApi:'webgpu',
      season:'summer',weather:'clear',traffic:0,peds:0,police:0,volume:.35,mouseLook:false,chatter:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.checkGPU=()=>{
      const d=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return d;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play' && __atc.ambulance && __atc.world.ready(__atc.player.pos),160000);
  console.log('GPU',await page.evaluate(async()=>{
    const device=checkGPU();
    await device.queue.onSubmittedWorkDone();
    const {initAudio}=await import('/js/audio.js');
    window.addEventListener('pointerdown',initAudio,{once:true,capture:true});
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  }));
  await page.mouse.click(14,12);
  await page.waitForTimeout(1500);
  console.log('road',await page.evaluate(async()=>{
    checkGPU();
    const {laneAt}=await import('/js/ailane.js');
    const {audioGraph}=await import('/js/audio.js');
    const {ambulanceBuffer}=await import('/js/ambulance-siren.js');
    const {traffic:t,player,game,ambulance:a}=__atc;
    const e=t.edges.filter(e=>!e.mw && e.twin && !e.road.br && !e.road.tun && !t.kerbOf?.(e.road)
      && e.road.w>=6.9 && e.len>117 && Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<290 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.996)
      .sort((a,b)=>Math.hypot(a.mx-621,a.mz+252.7,a.len-129)-Math.hypot(b.mx-621,b.mz+252.7,b.len-129))[0];
    if (!e) throw Error('Missing test street');
    const mid=e.len/2, now=t.now();
    const job={p:laneAt([{e,base:0}],0,0,mid+44,5,{}),age:0,attempt:0,confirmed:false};
    a._ambientAt=Infinity;
    if (!a.dispatch(job,{e,s:mid-30,path:[],length:74,walk:5})) throw Error('Dispatch failed');
    const c=job.unit.car;
    // Keep the dispatched van stationary. The player still has to enter
    // through the driver's door, remove its driver and take the wheel.
    if (!a.reserve(c,true)) throw Error('Missing ambulance');
    player.pos.x=c.x-1.75*Math.cos(c.heading);
    player.pos.z=c.z+1.75*Math.sin(c.heading);
    player.y=c.y;
    const p=t._fixed({key:'siren-test',kind:'octavia',seed:300,t0:now,tEnd:now+150,vK:1,
      route:[{e,base:-mid,turnIn:0,turnOut:0}],startS:mid,len:e.len-mid,stops:[],color:0x1e5469});
    p.stops=null;
    p.nwait=90;
    t._nomTo(p,now);
    t._attach(p,now,t._nomPose(p,now));
    if (!p.car) throw Error('Civilian not admitted');
    const offset=()=>Math.abs((p.sx-e.a.x)*e.fdz-(p.sz-e.a.z)*e.fdx);
    const start=offset();
    const {ctx}=audioGraph();
    const buffer=ambulanceBuffer(ctx), create=ctx.createBufferSource.bind(ctx);
    const meter=ctx.createAnalyser(), values=new Float32Array(meter.fftSize);
    let honks=0, voices=0;
    const onHonk=t.onHonk;
    t.onHonk=(x,z)=>{if (x===c.x && z===c.z) honks++;onHonk(x,z);};
    ctx.createBufferSource=()=>{
      const s=create(),connect=s.connect.bind(s);
      s.connect=(target,...args)=>{
        if (s.buffer===buffer && s.loop) {
          target.connect(meter);
          voices++;
          s.addEventListener('ended',()=>voices--);
        }
        return connect(target,...args);
      };
      return s;
    };
    const lamps=new Set();
    window.probe={c,state(){
      checkGPU();
      if(c._cop.st) lamps.add(c._cop.st);
      meter.getFloatTimeDomainData(values);
      return {honks,siren:c.siren,lamp:c._cop.st,alternates:lamps.size===2,voices,peak:Math.max(...values),
        plan:!!t.responses?.has(c),yielding:!!p.refuge,shift:offset()-start,driving:game.car===c,
        crew:!!c.rescue,seat:player.seat,dist:Math.hypot(c.x-player.pos.x,c.z-player.pos.z)};
    }};
    return [e.road.n,e.road.w,e.len];
  }));
  const button=page.locator('.touch-actions [data-control="KeyH"]');
  const board=async()=>{
    await page.keyboard.press('e');
    await wait(()=>__atc.game.car===probe.c && !__atc.player.doorAnim);
    const state=await sample('driver seated');
    assert.ok(!state.crew && !state.siren && !state.voices && !state.plan && state.seat===0);
  };
  await board();
  await button.waitFor({state:'visible'});
  await page.keyboard.press('h');
  const tap=await sample('keyboard tap');
  assert.ok(tap.honks===1 && !tap.siren && !tap.voices && !tap.plan);
  await page.keyboard.down('h');
  await wait(()=>{const s=probe.state();return s.plan && s.alternates && s.peak>.01 && s.shift>.32;});
  await page.keyboard.up('h');
  const on=await sample('keyboard hold');
  assert.ok(on.honks===1 && on.siren && on.voices===1 && on.yielding);
  await button.tap();
  assert.equal((await sample('touch tap')).honks,2);
  const box=await button.boundingBox();
  const touch=await page.context().newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
  await wait(()=>!probe.state().siren);
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await touch.detach();
  await wait(()=>!probe.state().yielding && !probe.state().voices);
  const off=await sample('touch hold and rejoin');
  assert.ok(off.honks===2 && !off.plan && !off.lamp && !off.siren && Math.abs(off.shift)<.12);
  await page.keyboard.press('h',{delay:850});
  await wait(()=>probe.state().plan && probe.state().peak>.01);
  await page.keyboard.press('e');
  await wait(()=>!probe.state().voices && !probe.state().yielding && !__atc.player.exiting && !__atc.player.doorAnim);
  const exit=await sample('exit');
  assert.ok(!exit.driving && !exit.plan && !exit.lamp && !exit.siren && !exit.peak);
  await board();
  await page.keyboard.down('h');
  await wait(()=>probe.state().plan);
  await page.keyboard.press('e');
  await page.keyboard.up('h');
  await wait(()=>!probe.state().voices && !probe.state().yielding);
  const secondExit=await sample('exit while holding');
  assert.ok(!secondExit.driving && !secondExit.siren && !secondExit.plan && secondExit.honks===2);
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>window.probe?.state() ?? document.body.innerText.slice(0,180)).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
