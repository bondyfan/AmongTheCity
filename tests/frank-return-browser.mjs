// One temporary offline profile, one game page. Run via atc-heavy.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let browser, server, page;
const slot = 'atc-save-free-p-'+'1'.repeat(32);
const errors = [];
const wait = (fn,timeout=60000) => page.waitForFunction(fn,null,{timeout});
async function enter() {
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:90000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay'),180000);
  console.log('GPU',await page.evaluate(async slot=>{
    const check = () => {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net ||
        !device.adapterInfo.vendor || device.adapterInfo.isFallbackAdapter ||
        /swiftshader|llvmpipe/i.test(device.adapterInfo.description)) throw Error('Offline hardware WebGPU required');
      return device.adapterInfo;
    };
    const info=check();
    const { audioGraph }=await import('/js/audio.js');
    const { carAudioState }=await import('/js/caraudio.js');
    const { soundscapes }=await import('/js/soundscapes/index.js');
    const { ctx,motors }=audioGraph();
    if (__atc.career.debug.store.key!==slot) throw Error('Wrong character');
    const meter=node=>{
      const analyser=ctx.createAnalyser();
      analyser.fftSize=4096;
      node.connect(analyser);
      const samples=new Float32Array(analyser.fftSize);
      return ()=> {
        analyser.getFloatTimeDomainData(samples);
        return +Math.sqrt(samples.reduce((sum,n)=>sum+n*n,0)/samples.length).toFixed(7);
      };
    };
    const bus=meter(motors), old=window.pans.filter(p=>p.dest===motors).map(p=>meter(p.src));
    window.measure=()=>{
      check();
      const {wanted,game,player,traffic,career}=__atc;
      const {stage,voices}=carAudioState(), ear=game.car??player.pos;
      const distance=c=>Math.round(Math.hypot(c.x-ear.x,c.z-ear.z));
      return {x:Math.round(ear.x),z:Math.round(ear.z),stars:wanted.stars(),event:wanted.lastStarEvent(),
        tier:__atc.police?.tier?.stars??0,
        saved:career.debug.store.peek().state.wanted,stage,player:!!voices?.player,
        traffic:[...traffic.cars].filter(c=>distance(c)<95).map(c=>[c.kind,distance(c)]),
        sources:voices?.state.slice(1).filter(Boolean).map(s=>[s.kind,distance(s)]),
        city:soundscapes.land?.city, motors:bus(),legacy:old.map(read=>read()),loops:window.loops};
    };
    return [info.vendor,info.architecture,info.description,ctx.state];
  },slot));
}
async function sample(label) {
  await page.waitForTimeout(1200);
  const reading=await page.evaluate(()=>window.measure());
  console.log(label,JSON.stringify(reading));
  return reading;
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,350));});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,240));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(req.method()) ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(slot=>{
    if (!localStorage.getItem(slot)) {
      const add=AudioWorklet.prototype.addModule;
      const gate=new Promise(resolve=>{window.releaseWorklet=resolve;});
      AudioWorklet.prototype.addModule=async function(url,...args){
        if (String(url).endsWith('worklets/car-worklet.js')) await gate;
        return add.call(this,url,...args);
      };
      localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,mouseLook:false,volume:.8}));
      localStorage.setItem(slot,JSON.stringify({v:3,money:7350,played:130,savedAt:10,
        freeCharacter:{name:'Frank',realistic:true,bag:{lockpick:2}},look:'1-m06-m06',
        pos:{x:25,z:-122,h:1},welcome:{v:1,phase:'life'}}));
    }
    const connect=AudioNode.prototype.connect;
    window.pans=[];
    AudioNode.prototype.connect=function(dest,...args){
      if(this instanceof StereoPannerNode) window.pans.push({src:this,dest});
      return connect.call(this,dest,...args);
    };
    window.loops={};
    for (const type of [AudioBufferSourceNode,OscillatorNode]) {
      const start=type.prototype.start;
      type.prototype.start=function(...args){
        if (this.loop || this instanceof OscillatorNode) {
          const tag=new Error().stack.split('\n')[2]?.trim().split(' (')[0].replace(/^at /,'');
          window.loops[tag]=(window.loops[tag]??0)+1;
          this.addEventListener('ended',()=>{if (!--window.loops[tag]) delete window.loops[tag];});
        }
        return start.apply(this,args);
      };
    }
  },slot);
  await page.goto(url+'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await enter();
  // Hold just the first worklet download so even a quiet random traffic
  // schedule has a running motor in range before the mixer takes over.
  await page.evaluate(()=>{
    const {vehicles,parked,player,world}=__atc;
    const {x,z}=player.pos;
    const car=window.nearby=vehicles.add('fabia',x+6,z,0,0x264f7c);
    car.ignition='running';
    car.y=world.walkY(car.x,car.z);
    parked.push(car);
  });
  const pending=await sample('loading');
  assert.equal(pending.stage,'loading');
  assert.ok(pending.legacy.some(n=>n>.001));
  await page.evaluate(()=>window.releaseWorklet());
  await wait(()=>measure().stage==='ready');
  const clean=await sample('clean');
  assert.equal(clean.stars,0);
  assert.ok(clean.motors>.001 && clean.sources.some(([kind,d])=>kind==='fabia' && d<10));
  assert.ok(clean.legacy.every(n=>n===0));
  const before=await page.evaluate(()=>{
    const {wanted,career}=__atc;
    wanted.add('kradez');
    if(!career.autosave('mission')) throw Error('Checkpoint failed');
    return career.debug.store.peek().state;
  });
  assert.equal(before.wanted.heat,24);
  assert.equal((await sample('active')).stars,1);
  await page.reload({waitUntil:'domcontentloaded',timeout:85000});
  await enter();
  const restored=await sample('active return');
  assert.equal(restored.stars,1);
  assert.equal(restored.event.source,'restore');
  assert.equal(restored.tier,1);
  await page.evaluate(async()=>{
    const {player,world,settings,traffic,wanted}=__atc;
    settings.traffic=0;
    traffic.resetTrips();
    const x=92774,z=62109;
    await world.city.ensureTiles(x,z);
    Object.assign(player.pos,{x,z});
    Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
    // Advance only the search clock through 63 seconds without a sighting.
    for(let i=0;i<252;i++) wanted.update(.25,{x,z});
  });
  await wait(()=>__atc.world.ready(__atc.player.pos),90000);
  const far=await sample('far');
  assert.equal(far.stars,0);
  assert.equal(far.tier,0);
  assert.equal(far.saved.heat,0);
  assert.deepEqual(far.sources,[]);
  assert.equal(far.motors,0);
  const saved=await page.evaluate(()=>__atc.career.debug.store.peek().state);
  assert.deepEqual(saved,{...before,wanted:{heat:0,crime:''},savedAt:saved.savedAt});

  // Board a running car with the real controls and leave it idling.
  await page.evaluate(()=>{
    const {vehicles,parked,player,world,fuel}=__atc;
    const x=92800,z=62083.7,h=Math.atan2(60,-6.11);
    const car=window.testCar=vehicles.add('octavia',x,z,h,0x264f7c);
    car.unlocked=true;
    car.ignition='running';
    car.y=world.surfaceY(x,z,player.y).y;
    fuel.fill(car,Infinity);
    parked.push(car);
    const px=x-1.66*Math.cos(h)-.38*Math.sin(h), pz=z+1.66*Math.sin(h)-.38*Math.cos(h);
    Object.assign(player.pos,{x:px,z:pz});
    Object.assign(player,{y:world.walkY(px,pz),heading:h-Math.PI/2,speed:0,vy:0,grounded:true});
  });
  await wait(()=>measure().sources?.some(([kind,d])=>kind==='octavia' && d<4));
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car===testCar && __atc.player.driverAction?.car===testCar &&
    !__atc.player.doorAnim && !__atc.player.driverAction.phone);
  const driver=await sample('driver');
  assert.ok(driver.player && driver.motors>.001);
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.doorAnim && !__atc.player.exiting);
  const near=await sample('left running');
  assert.ok(!near.player && near.motors>.001);
  await page.evaluate(()=>{
    const {player,world}=__atc;
    const x=testCar.x+230,z=testCar.z;
    Object.assign(player.pos,{x,z});
    Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,grounded:true});
  });
  await wait(()=>measure().sources?.length===0);
  assert.equal((await sample('out of range')).motors,0);
  await page.reload({waitUntil:'domcontentloaded',timeout:85000});
  await enter();
  const after=await sample('return');
  assert.equal(after.stars,0);
  assert.equal(after.event,null);
  assert.equal(after.tier,0);
  assert.ok(after.legacy.every(n=>n===0));
  assert.deepEqual(errors,[]);
  console.log('PASS WebGPU Frank, active and escaped pursuit, audio handover, driving, exit and distance');
} catch (error) {
  console.error(await page?.evaluate(()=>[document.body.innerText.slice(-400),window.measure?.()]).catch(()=>null));
  throw error;
} finally {
  await page?.close();
  await browser?.close();
  await server?.close();
}
