// Run via atc-heavy. One disposable guest with actual WebGPU and Web Audio.
// Capture signal levels only. No account or multiplayer requests leave the page.
import {createServer} from 'vite';
import assert from 'node:assert/strict';
if(!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
let browser,server;
const skip=process.env.SKIP==='1';
try {
  server=await createServer({server:{host:'127.0.0.1',port:55429,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
  page.on('console',m=>{if(/\[welcome|^mix check/.test(m.text()))console.log(m.text().slice(0,180));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request();
    if(req.url().startsWith(url+'account/'))return route.fulfill({json:{}});
    if(req.url().startsWith(url)&&req.method()==='GET')return route.continue();
    return route.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,preset:'medium',
      season:'summer',weather:'clear',volume:.7,v:2}));
    const original=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts){
      original.call(this,opts);
      if(this.canvas.id==='atc-webgpu')window.device=opts.device;
    };
    const start=AudioBufferSourceNode.prototype.start;
    window.scoreStarts=[];
    AudioBufferSourceNode.prototype.start=function(){
      if(this.loop&&Math.abs(this.buffer?.duration-91.2)<.06){
        const video=document.querySelector('.wf-montage video');
        window.scoreStarts.push({time:this.context.currentTime,visible:video?Number(video.style.opacity)>0:
          !!document.querySelector('.welcome-film[data-shot]'),shot:document.querySelector('.welcome-film')?.dataset.shot});
      }
      return start.apply(this,arguments);
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:90000});
  await page.waitForSelector('.fp-go:enabled',{timeout:120000});
  await page.waitForFunction(()=>document.querySelector('.fp-stage canvas[data-api=webgpu]')?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice,null,{timeout:65000});
  await page.evaluate(async()=>{
    const {audioGraph}=await import('/js/audio.js');
    const graph=audioGraph();
    if(!graph)throw Error('Missing audio graph');
    window.coverTest={samples:0,volume:0,blends:0,maxLayers:0,motion:0};
    const meter=graph.ctx.createAnalyser();
    meter.fftSize=1024;
    graph.worldOutput.connect(meter);
    const block=new Float32Array(meter.fftSize);
    const volume=graph.worldOutput.gain;
    window.coverTest.peak=0;
    window.coverTest.nonZero=[];
    window.coverTimer=setInterval(()=>{
      const splash=document.querySelector('#enter-overlay');
      if(!splash){clearInterval(window.coverTimer);return;}
      if(splash.style.visibility!=='visible')return;
      const stats=window.coverTest;
      stats.samples++;
      meter.getFloatTimeDomainData(block);
      for(const value of block)stats.peak=Math.max(stats.peak,Math.abs(value));
      if(volume.value>0&&stats.nonZero.length<4)stats.nonZero.push({sample:stats.samples,v:volume.value,t:graph.ctx.currentTime});
      stats.volume=Math.max(stats.volume,graph.worldOutput.gain.value);
      stats.maxLayers=Math.max(stats.maxLayers,splash.querySelectorAll('.loading-scene').length);
      for(const a of splash.getAnimations({subtree:true})){
        if(a.animationName==='loading-blend')stats.blends++;
        if(a.animationName==='loading-pan'&&a.currentTime>0)stats.motion++;
      }
    },25);
  });
  await page.locator('.fp-go:enabled').click({timeout:120000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu'&&window.device instanceof GPUDevice&&
    document.querySelector('#atc-webgpu')?.isConnected,null,{timeout:160000});
  console.log('Verified WebGPU',await page.evaluate(()=>device.adapterInfo.vendor));
  await page.waitForFunction(()=>document.body.classList.contains('story-cinema'),null,{timeout:160000});
  await page.evaluate(async()=>{
    const {audioGraph}=await import('/js/audio.js');
    const {ctx,master,worldOutput,film}=audioGraph();
    if(ctx.state!=='running')throw Error('No active audio');
    const measure=bus=>{
      const tap=ctx.createAnalyser();
      tap.fftSize=1024;
      bus.connect(tap);
      const samples=new Float32Array(tap.fftSize);
      return ()=>{
        tap.getFloatTimeDomainData(samples);
        let peak=0;
        for(const value of samples)peak=Math.max(peak,Math.abs(value));
        return peak;
      };
    };
    const city=measure(master),out=measure(worldOutput),sound=measure(film);
    const stats=window.mixTest={city:0,out:0,sound:0,after:0,frames:0,shots:[],beforePicture:0};
    const initial=ctx.currentTime;
    window.mixTimer=setInterval(()=>{
      const now=ctx.currentTime;
      const shot=document.querySelector('.welcome-film')?.dataset.shot;
      if(document.body.classList.contains('story-cinema')){
        if(now-initial<.08)return;
        if(!scoreStarts.length)stats.beforePicture=Math.max(stats.beforePicture,sound());
        if(shot&&!stats.shots.includes(shot)){
          stats.shots.push(shot);
          console.log('mix check',shot,Math.round((now-initial)*1000));
        }
        stats.city=Math.max(stats.city,city());
        stats.out=Math.max(stats.out,out());
        stats.sound=Math.max(stats.sound,sound());
        stats.frames++;
      }else{
        stats.after=Math.max(stats.after,out());
        stats.level=worldOutput.gain.value;
      }
    },25);
  });
  await page.waitForFunction(()=>mixTest.sound>.001,null,{timeout:70000});
  const cover=await page.evaluate(()=>window.coverTest);
  console.log('Loading',cover);
  assert(cover.samples>0&&cover.motion>0&&cover.maxLayers<=2);
  assert.equal(cover.peak,0,'world output peaked under loading artwork');
  assert.equal(cover.volume,0,'gameplay gain was nonzero under loading artwork');
  if(skip)await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.body.classList.contains('story-cinema')&&mixTest.level>.99&&mixTest.after>0,
    null,{timeout:skip?15000:165000});
  const result=await page.evaluate(()=>{clearInterval(mixTimer);return {...mixTest,scoreStarts};});
  console.log(JSON.stringify(result));
  assert.equal(result.out,0,'gameplay audio leaked into the film');
  assert.equal(result.beforePicture,0);
  assert(result.city>0&&result.after>0&&result.sound>0&&result.frames>0);
  assert.equal(result.scoreStarts.length,1);
  assert(result.scoreStarts[0].visible);
  if(!skip)for(const shot of ['arrival','kitchen','terminal'])assert(result.shots.includes(shot),shot);
  assert.deepEqual(errors,[]);
  console.log('Opening isolated, world audible after',skip?'skip':'handoff');
} finally {
  await browser?.close();
  await server?.close();
}
