// Real network opt-in, not part of node --test. Only numbers leave the page.
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const server=await createServer({server:{host:'127.0.0.1',port:5319,hmr:false,watch:null}});
let browser;
try {
  await server.listen();
  browser=await chromium.launch({timeout:180000,channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio','--ignore-gpu-blocklist']});
  const page=await browser.newPage();
  page.setDefaultTimeout(120000);
  page.on('console',m=>console.log(m.text().slice(0,480)));
  page.on('pageerror',console.error);
  await page.route('**/sound-check',r=>r.fulfill({contentType:'text/html',body:'<button>Play</button>'}));
  await page.goto(server.resolvedUrls.local[0]+'sound-check');
  await page.evaluate(async()=>{
    const {ClubSound}=await import('/js/clubs/audio.js');
    const {BAR,DOG,contains,rise}=await import('/js/clubs/plan.js');
    const {initAudio,audioGraph,setVolume}=await import('/js/audio.js');
    const sound=new ClubSound();
    window.listen=(p,v,enabled=true)=>sound.update({p,base:0,inside:()=>contains(p,0,v)},
      {pos:p.at(0,v),y:rise(p,v)},{x:p.s,z:p.c},enabled,{},.05);
    Object.assign(window,{BAR,DOG,sound,audioGraph,setVolume});
    document.querySelector('button').onclick=()=>{initAudio();listen(BAR,-9)};
  });
  await page.click('button');
  await page.waitForFunction(()=>sound.rx.status==='live' && sound.rx.mix?.hasSignal(),null,{timeout:90000});
  const result=await page.evaluate(async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const {ctx,dry}=audioGraph();
    const mix=sound.rx.mix;
    // The background renderer and audio device can advance at very
    // different speeds. Wait for actual rendered samples on both passes.
    async function settle(seconds) {
      const end=ctx.currentTime+seconds,limit=performance.now()+90000;
      while(ctx.currentTime<end && performance.now()<limit) await wait(42);
      if(ctx.currentTime<end) throw Error('audio clock stopped');
    }
    function analyse(source) {
      const split=ctx.createChannelSplitter(2);
      source.connect(split);
      return [0,1].map(i=>{
        const node=ctx.createAnalyser();
        node.fftSize=4096;
        node.smoothingTimeConstant=0;
        split.connect(node,i);
        return node;
      });
    }
    const input=analyse(mix.input), output=analyse(mix.output);
    const a=new Float32Array(4096),b=new Float32Array(4096),fft=new Float32Array(2048);
    const db=x=>+(10*Math.log10(Math.max(1e-14,x))).toFixed(2);
    function band(n) {
      n.getFloatFrequencyData(fft);
      let bass=0,high=0;
      for(let j=0;j<fft.length;j++) {
        const f=j*ctx.sampleRate/4096;
        if(f>=55 && f<=130) bass+=10**(fft[j]/10);
        if(f>=2000 && f<=8000) high+=10**(fft[j]/10);
      }
      return [bass,high];
    }
    const rows=[];
    for(const [p,points] of [[BAR,[-9,0,4,8,14,21,4,-9]],[DOG,[-9,2,6,13,-9]]]) {
      for(const v of points) {
        listen(p,v);
        await settle(1.05);
        let peak=0,l=0,r=0,diff=0,lo=0,hi=0,rawLo=0,rawHi=0;
        for(let n=0;n<12;n++) {
          const [i,j]=band(input[0]),[k,m]=band(output[0]);
          rawLo+=i;rawHi+=j;lo+=k;hi+=m;
          output[0].getFloatTimeDomainData(a); output[1].getFloatTimeDomainData(b);
          for(let t=0;t<a.length;t++) {
            l+=a[t]**2;r+=b[t]**2;diff+=(a[t]-b[t])**2;
            peak=Math.max(peak,Math.abs(a[t]),Math.abs(b[t]));
          }
          await settle(.045);
        }
        const row={club:p.label,v,hz:Math.round(sound.place.hz),bassDb:db(lo/rawLo),
          trebleDb:db(hi/rawHi),leftDb:db(l/(12*a.length)),rightDb:db(r/(12*a.length)),
          stereoDifferenceDb:db(diff/(l+r)),peak:+peak.toFixed(3)};
        console.log(JSON.stringify(row));
        rows.push(row);
      }
    }
    const same=sound.rx.mix===mix;
    setVolume(0);
    await settle(.4);
    const muted=dry.gain.value<.001;console.log('master',dry.gain.value);
    listen(DOG,0,false);await wait(250);
    return {rows,muted,same,stopped:!sound.rx.media,rate:ctx.sampleRate};
  });
  if(process.env.CLUB_OUT) writeFileSync(join(process.env.CLUB_OUT,'audio.json'),JSON.stringify(result,null,2));
  assert.ok(result.same && result.stopped && result.muted);
  for(const [i,j] of [[0,5],[8,11]]) {
    const street=result.rows[i],floor=result.rows[j];
    assert.ok(street.trebleDb<street.bassDb-21 && floor.trebleDb>street.trebleDb+30);
    assert.ok(floor.bassDb>street.bassDb+6 && floor.stereoDifferenceDb>-44 && floor.peak<1);
  }
  console.log('Live stream, stereo, spectrum, mute and release OK');
} finally { await browser?.close();await server.close(); }
