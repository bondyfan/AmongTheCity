// One fresh game page. MODE defaults to speed. Also exercise radio, return
// missing and public separately. Neither radio requests nor board calls leave here.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { MODE='speed', CAPTURE_DIR, TOUCH }=process.env;
assert.ok(['speed','radio','return','missing','public'].includes(MODE));
const radioOnly=MODE==='missing' || MODE==='public';
// Use Vite's production env flags on a local server, without packaging the game.
if (MODE==='public') process.env.NODE_ENV='production';
const expectSpeed=MODE==='speed' || MODE==='return';
const touch=!!TOUCH;
let browser,page,server;
const errors=[],requests=[];
try {
  if (CAPTURE_DIR) await mkdir(CAPTURE_DIR,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5393,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'dubina-audio-probe',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code.replace('raceSession?.update();',
        'raceSession?.update(); if (raceSession && !raceSession.locked) window.onUnlock();')+
        '\nwindow.currentRace=()=>({raceSession,radio,mode:raceChoice?.musicMode});';
      if (id.endsWith('/js/race/start-timing.js')) return code
        .replace('return view(ms);','window.audioFrame={ms,heard:run.heard,target:run.go,now}; return view(ms);');
      if (id.endsWith('/js/race/start-scene.js')) return code
        .replace('display.textContent=text;','display.textContent=text; window.onCue(mode);');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch ? {width:844,height:390} : {width:1680,height:1000}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('filechooser',()=>errors.push('Unexpected file dialog'));
  let audioRequests=0;
  let held,release;
  const wait=new Promise(resolve=>{release=resolve;});
  await page.route('**/*',async route=>{
    const request=route.request(),u=request.url();
    if (u.startsWith(url+'local-assets/')) {
      audioRequests++;
      assert.equal(u,url+'local-assets/dubina/speed.mp3');
      if (request.method()!=='GET' || request.postData()) errors.push('Unexpected asset request');
      if (radioOnly) return route.fulfill({contentType:'text/html',body:'<html></html>'});
    }
    if (u.startsWith(url+'assets/loading/') || request.resourceType()==='media') return route.abort();
    if (u.startsWith(url)) return route.continue();
    if (u.includes('/dubina-v1/')) {
      const action=u.split('/').pop();
      requests.push(action);
      if ((request.postData()?.length || 0)>512) errors.push('Unexpected request body');
      if (action==='start' && !held) { held=true; await wait; }
      return route.fulfill({json:action==='board'?{top:[],best:null}:{ticket:crypto.randomUUID()},
        headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.abort();
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.addInitScript(()=>{
    HTMLAudioElement.prototype.play=async ()=>{};
    const settings=JSON.stringify({preset:'low',volume:.7,graphicsApi:'webgpu'});
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,settings);
    window.marks=[]; window.sounds=[];
    window.onUnlock=()=>{
      const go=marks.at(-1);
      if (go?.mode==='go' && go.unlock==null) go.unlock=performance.now();
    };
    window.onCue=mode=>{
      const {raceSession,radio}=currentRace();
      if (!raceSession) return;
      const {traffic,camera,fps}=__atc;
      marks.push({mode,...window.audioFrame,locked:raceSession.locked,traffic:traffic.now(),receiver:radio.car===__atc.game.car,
        radio:!!radio.media,local:!!radio.local,camera:camera.position.toArray(),fps});
    };
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(at,offset,duration) {
      if (this.context instanceof OfflineAudioContext) return start.apply(this,arguments);
      const len=this.buffer?.duration;
      const kind=len>170 && len<172?'music':Math.abs(len-.28)<.00001 && duration===len?'cap':
        duration===.75 && Math.abs(len-4)<.05?'word':null;
      if (kind) {
        const ctx=this.context;
        sounds.push({kind,at,offset,lead:at-ctx.currentTime,rate:ctx.sampleRate});
        window.ctx=ctx;
        if (kind==='cap') window.capBuffer=this.buffer;
        if (kind==='music') {
          window.song=this;
          const am=ctx.createAnalyser();
          this.connect(am);
          window.energy=()=>{
            const data=new Float32Array(am.fftSize);
            am.getFloatTimeDomainData(data);
            return Math.max(...data.map(Math.abs));
          };
        }
      }
      return start.apply(this,arguments);
    };
  });
  const capture=async name=>{
    if (CAPTURE_DIR) await page.screenshot({path:CAPTURE_DIR+'/'+name+'.jpg',quality:92});
  };
  const click=b=>touch ? b.tap() : b.click();
  const music=page.locator('.db-music');
  const speed=music.getByRole('button',{name:/Speed/});
  const radio=music.getByRole('button',{name:/Autorádio/});
  const selected=async expected=>{
    await music.waitFor({timeout:60000});
    if (radioOnly) await speed.waitFor({state:'detached',timeout:5000});
    assert.equal(await music.locator('button').count(),radioOnly?1:2);
    assert.equal(await page.locator('.db-card input[type=file]').count(),0);
    assert.doesNotMatch(await music.textContent(),/MP3|soubor|odebrat|nahrát/i);
    if (!radioOnly) assert.equal(await speed.getAttribute('aria-pressed'),String(expected===speed));
    assert.equal(await radio.getAttribute('aria-pressed'),String(expected===radio));
    assert.equal(await page.evaluate(()=>localStorage.getItem('atc-dubina-sound')),MODE==='return'?'radio':null);
  };
  await page.goto(url+'?devmode'+(MODE==='return'?'':'#dubina'),{waitUntil:'domcontentloaded',timeout:85000});
  if (MODE==='return') {
    const entry=page.locator('#atc-menu .db-entry');
    await entry.waitFor({timeout:60000});
    assert.equal(audioRequests,0);
    await page.evaluate(()=>localStorage.setItem('atc-dubina-sound','radio'));
    await Promise.all([page.waitForRequest(url+'local-assets/dubina/speed.mp3'),click(entry)]);
    await selected(speed);
    await click(radio);
    await selected(radio);
    await page.keyboard.press('Escape');
    await music.waitFor({state:'detached'});
    await click(entry);
    await selected(speed);
    await click(radio);
    await selected(radio);
    await click(speed);
  }
  await selected(radioOnly?radio:speed);
  await capture('initial');
  if (MODE==='radio') {
    await click(radio);
    await selected(radio);
  }
  if (!expectSpeed) await capture('selected');
  console.log('Picker',MODE,radioOnly?'radio only':'two choices, Speed by default','no file input');
  await click(page.locator('.db-primary:enabled'));
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    window.currentRace?.().raceSession && !document.getElementById('enter-overlay'),null,{timeout:160000});
  assert.equal(await page.evaluate(()=>currentRace().mode),expectSpeed?'speed':'radio');
  const cue=mode=>page.waitForFunction(mode=>document.querySelector('.db-count')?.dataset.cue===mode,mode,{timeout:25000});
  const log=()=>page.evaluate(()=>({marks,sounds,api:__atc.graphicsApi,locked:currentRace().raceSession.locked,
    audio:window.ctx && {rate:ctx.sampleRate,base:ctx.baseLatency,output:ctx.outputLatency},
    local:!!currentRace().radio.local,energy:window.energy?.()}));
  await page.waitForTimeout(500);
  assert.ok(held);
  assert.equal((await log()).sounds.length,0);
  release();
  await cue('1');
  await page.keyboard.down('w');
  assert.equal(await page.evaluate(()=>__atc.game.car.speed),0);
  await cue('go');
  await page.waitForTimeout(120);
  const first=await log();
  await page.keyboard.up('w');
  assert.ok(await page.evaluate(()=>__atc.game.car.speed>0));
  console.log('First start',first.api,first.audio,first.marks.map(m=>[m.mode,m.fps]));
  function verify(result) {
    const {marks,sounds,locked}=result;
    const words=sounds.filter(s=>s.kind==='word');
    const gun=sounds.filter(s=>s.kind==='cap');
    const music=sounds.filter(s=>s.kind==='music').at(-1);
    const go=marks.at(-1);
    assert.deepEqual(marks.slice(-4).map(m=>m.mode),['3','2','1','go']);
    assert.ok(marks.slice(-4).every(m=>m.locked && m.traffic===go.traffic));
    assert.equal(locked,false);
    assert.equal(gun.length,1);
    assert.deepEqual(words.slice(-4).map(w=>w.offset),[0,1,2,3]);
    words.slice(-4).forEach((w,i)=>assert.ok(Math.abs(w.at+3-i-go.target)<1e-8 && w.lead>=0));
    assert.equal(gun[0].at,go.target);
    assert.ok(go.receiver);
    if (expectSpeed) {
      assert.ok(go.local && !go.radio && result.energy>.01);
      const drop=music.offset+go.target-music.at;
      assert.ok(Math.abs(drop-20.85773)<.04);
      console.log('Decoded drop',drop,'sample',Math.round(drop*music.rate));
    } else assert.ok(!music && !go.local);
    const gap=(go.heard-go.target)*1000+(go.unlock-go.now);
    assert.ok(gap>=0 && gap<120);
    console.log('GO minus estimated audible cue (ms)',gap);
  }
  verify(first);
  await capture('go');
  if (expectSpeed) {
    // Measure both starts on separate channels using the actual scheduled
    // sample offsets. Only return indices, never copy PCM off the device.
    const delta=await page.evaluate(async ()=>{
      const music=sounds.filter(s=>s.kind==='music').at(-1);
      const cap=sounds.find(s=>s.kind==='cap');
      const rate=music.rate;
      const start=Math.floor(music.at*rate)/rate;
      const out=new OfflineAudioContext(2,Math.ceil((cap.at-start+.05)*rate),rate);
      const split=out.createChannelMerger(2);
      split.connect(out.destination);
      for (const [cue,buffer,ch] of [[music,song.buffer,0],[cap,capBuffer,1]]) {
        const source=out.createBufferSource();
        source.buffer=buffer;
        source.connect(split,0,ch);
        source.start(cue.at-start,cue.offset);
      }
      const result=await out.startRendering();
      const gun=result.getChannelData(1).findIndex(v=>Math.abs(v)>.001);
      const track=result.getChannelData(0),width=Math.round(rate/1000);
      for (let i=gun-Math.round(.08*rate);i<track.length-width;i++) {
        let sum=0;
        for (let j=i;j<i+width;j++) sum+=track[j]**2;
        if (sum>=width*.15) return i-gun;
      }
      throw Error('Drop missing from render');
    });
    console.log('Music onset minus cap (samples)',delta);
    assert.ok(Math.abs(delta)<=1);
    // Let Chrome deliver the normal end event without playing the full file.
    await page.evaluate(()=>song.stop());
    await page.waitForFunction(()=>!currentRace().radio.local && currentRace().radio.car===__atc.game.car);
  }
  const menu=()=>click(page.locator('.db-hud button'));
  const retry=async ()=>{
    await menu();
    await page.evaluate(()=>{marks.length=sounds.length=0;});
    await click(page.getByText('Jet znovu',{exact:true}));
    await cue('3');
  };
  await retry();
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(350);
  assert.ok((await log()).locked);
  await page.evaluate(()=>{
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await cue('1');
  // Block the main thread right across the old deadline. Web Audio runs on.
  await page.evaluate(()=>{const end=performance.now()+1350;while(performance.now()<end){}});
  await cue('3');
  assert.equal((await log()).sounds.filter(s=>s.kind==='cap').length,0);
  await cue('go');
  const second=await log();
  console.log('Retry after hide and stall',second.marks.map(m=>m.mode));
  verify(second);
  if (expectSpeed) {
    await page.keyboard.press('Minus');
    assert.equal(await page.evaluate(()=>currentRace().radio.volume),55);
    await page.keyboard.press('Period');
    const switched=await page.evaluate(()=>[!!currentRace().radio.local,currentRace().radio.station.name]);
    assert.ok(!switched[0] && ['Evropa 2','OOC Radio'].includes(switched[1]));
    await retry();
    await menu();
    assert.ok((await log()).locked);
    await page.keyboard.press('Escape');
    await cue('3');
    await page.evaluate(()=>ctx.suspend());
    await page.getByText('Klepni pro zvuk a start').waitFor({timeout:4500});
    await click(page.getByText('Klepni pro zvuk a start'));
    await cue('go');
    verify(await log());
    await page.evaluate(()=>{__atc.game.car.damage=1;});
    await page.getByText('Nedokončeno').first().waitFor({timeout:5000});
    assert.ok(!(await log()).local);
  }
  assert.ok(!requests.includes('finish'));
  assert.equal(audioRequests,MODE==='public'?0:MODE==='return'?2:1);
  assert.deepEqual(errors,[]);
  console.log('OK',MODE,first.api,touch?'touch':'desktop',requests);
} catch (error) {
  console.error(errors,await page?.evaluate(()=>[document.body.innerText.slice(-520),window.marks?.slice(-5),window.sounds?.slice(-6)]).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
