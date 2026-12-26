// One local guest. Capture the ordinary WebGPU draw immediately after the
// renderer submits, with an optional follow camera for the moving aircraft.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    logLevel:'error',plugins:[{name:'rounds-observer',enforce:'pre',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code
        .replace('const drawn = graphics.inWorld', 'window.followBurst?.(); const drawn = graphics.inWorld')
        .replace('if (!drawn) setCoverage', 'if (drawn) window.captureBurst?.(); if (!drawn) setCoverage');
      if (id.endsWith('/js/spatialsfx.js')) return code.replace('aim(v, t, true);',
        'aim(v, t, true); window.spatialShot?.(v,src);');
      if (id.endsWith('/js/police-shot-audio.js')) return code.replace('stereo.connect(exterior);',
        'stereo.connect(exterior); window.passProbe?.(stereo);');
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,320));});
  page.on('console',m=>{if(/GPUValidation|WebGPU:/.test(m.text())) errors.push(m.text().slice(0,160));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u===url+'account/profile') return route.fulfill({json:{}});
    return u.startsWith(url) && !u.startsWith(url+'local-assets/') && req.method()==='GET' ?
      route.continue() : route.abort();
  });
  await page.addInitScript(()=>{
    for(const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({v:2,graphicsApi:'webgpu',preset:'low',mouseLook:false,volume:.6,season:'summer',weather:'clear'}));
  });
  await page.goto(url+'?devmode&people=off',{waitUntil:'domcontentloaded'});
  await page.locator('button.atc-welcome:enabled').click({timeout:90000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    document.querySelector('#atc-webgpu')?.getContext('webgpu') &&
    __atc.game.mode==='play' && !document.querySelector('#enter-overlay'),null,{timeout:160000});
  await page.locator('.welcome-film button').click({timeout:45000});
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore' && __atc.police,null,{timeout:35000});
  console.log('Playing',await page.evaluate(()=>[__atc.graphicsApi,__atc.player.pos,__atc.player.y]));
  await page.evaluate(async () => {
    const {police} = __atc;
    const gun = police.gunfire;
    const {audioGraph,cachedSound} = await import('/js/audio.js');
    const {ctx}=audioGraph();
    const dest = ctx.createMediaStreamDestination();
    const names = ['atc_p12','atc_p12_b','atc_m249','atc_m249_b','hit_metal','hit_concrete','glass_break','hit_earth','hit_wood','hit_brick','hit_snow','hit_water'];
    gun.audio.prepare(5);
    window.rounds={reports:[],voices:[],hits:[],passes:[],panels:[],air:[],api:__atc.graphicsApi};
    window.buffersReady=()=>names.slice(0,5).every(n=>cachedSound(n));
    const chunks=[];
    const recorder=new MediaRecorder(dest.stream,{mimeType:'audio/webm;codecs=opus'});
    recorder.ondataavailable=ev=>chunks.push(ev.data);
    window.recordStart=()=>recorder.start();
    window.recordEnd=()=>new Promise(resolve=>{
      recorder.onstop=async()=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(new Blob(chunks));
        dest.stream.getTracks().forEach(t=>t.stop());
      };
      recorder.stop();
    });
    // Isolate only spatial gun and impact voices, no dialogue or music.
    const tapped=new WeakMap();
    window.spatialShot=(v,src)=>{
      if (tapped.has(v)) {v.pan.disconnect(dest);tapped.delete(v);}
      const name=names.find(n=>cachedSound(n)===src.buffer) ??
        (Math.abs(src.buffer.duration-.36)<1e-4 ? 'resonance' : Math.abs(src.buffer.duration-.22)<1e-4 ? 'thump' : '');
      if (!name || !v.pan) return;
      rounds.voices.push({name,x:v.x,y:v.y,z:v.z,pan:v.pan.pan.value,level:v.level,rate:src.playbackRate.value});
      v.pan.connect(dest);
      tapped.set(v,src);
      src.addEventListener('ended',()=>{
        if (tapped.get(v)===src) {v.pan.disconnect(dest);tapped.delete(v);}
      },{once:true});
    };
    window.passProbe=stereo=>stereo.connect(dest);
    const report=gun.audio.report.bind(gun.audio);
    gun.audio.report=(p,air)=>{rounds.reports.push({p,air});return report(p,air);};
    const impact=gun.fx.surface.impact.bind(gun.fx.surface);
    gun.fx.surface.impact=(hit,melee)=>{
      rounds.hits.push({material:hit.material,point:hit.point.toArray()});
      return impact(hit,melee);
    };
    for(const [key,field] of [['panel','panels'],['pass','passes']]) {
      const orig=gun.audio[key].bind(gun.audio);
      gun.audio[key]=v=>{rounds[field].push(v.clearance??v.toArray());return orig(v);};
    }
    const scan=police.air._clear.bind(police.air);
    rounds.sight={clear:0,occluded:0,aboveRoof:0,blocked:0};
    police.air._clear=(x,z,ctx,firing,height)=>{
      const clear=scan(x,z,ctx,firing,height);
      if (Number.isFinite(height)) {
        rounds.sight[clear?'clear':'occluded']++;
        if (clear && !scan(x,z,ctx,firing)) rounds.sight.aboveRoof++;
      }
      return clear;
    };
    const shoot=gun.shoot.bind(gun);
    gun.shoot=(...args)=>{
      const result=shoot(...args);
      const opts=args[9];
      if (opts?.gunship && result==='blocked') rounds.sight.blocked++;
      if (opts?.gunship && result!=='blocked') {
        const pos=opts.muzzle();
        rounds.air.push({result,error:Math.hypot(pos.x-args[0],pos.y-args[1],pos.z-args[2]),stars:__atc.wanted.stars()});
      }
      return result;
    };
  });
  await page.waitForFunction(()=>window.buffersReady(),null,{timeout:25000});
  // Two reproducible ground shots in the loaded city. The air patrol
  // subsequently selects its own lanes and runs the normal pursuit AI.
  console.log('Ground',await page.evaluate(async () => {
    const {police,player,parked,wanted,camera}=__atc;
    const gun=police.gunfire;
    const {x,z}=player.pos,y=player.y;
    const cars=parked.filter(c=>c.mesh?.visible && c.len && Math.hypot(c.x-x,c.z-z)<12)
      .sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    const rnd=gun.rnd;
    const fire=(p,target,draws)=>{
      gun.rnd=()=>draws.shift()??.89;
      try { return gun.shoot(...p,target,false,1); }
      finally { gun.rnd=rnd; }
    };
    recordStart();
    await new Promise(resolve=>setTimeout(resolve,200));
    const foot={foot:true,x,y,z,speed:0};
    const miss=fire([x,y+1.44,z-4],foot,[.08,0,.25,.25]);
    await new Promise(resolve=>setTimeout(resolve,730));
    const car=cars.find(c=>c.kind==='octavia')??cars[0];
    const panel=car && fire([x,y+.85,z],{car},[.25,.25,.25,.25]);
    await new Promise(resolve=>setTimeout(resolve,900));
    const ground={miss,panel,cars:cars.length,passed:rounds.passes.length,metal:rounds.panels.length};
    const f=gun.fx;
    window.images={};
    let frame;
    window.followBurst=()=>{
      if (!rounds.air.length || __atc.graphicsApi!=='webgpu') return;
      const shot=f.flights.find(r=>r.active && r.speed===335 && r.line.visible && r.hot.visible);
      frame=null;
      if (!shot) return;
      const source=shot.flame.position;
      const d=shot.dir;
      const l=Math.hypot(d.x,d.z);
      camera.position.set(source.x-d.z/l*16,source.y+3,source.z+d.x/l*16);
      camera.lookAt(source.x+2*d.x,source.y+2*d.y,source.z+2*d.z);
      camera.updateMatrixWorld(true);
      frame=shot;
    };
    window.captureBurst=()=>{
      if(!frame || images.burst || __atc.graphicsApi!=='webgpu') return;
      const canvas=document.getElementById('atc-webgpu');
      images.burst=canvas.toDataURL('image/jpeg',.92).split(',')[1];
      rounds.flash={width:frame.width,length:frame.line.scale.y,tip:frame.hot.visible,
        boreError:frame.flame.position.distanceTo(frame.muzzle()),canvas:[canvas.width,canvas.height]};
    };
    // Approach over the bus bays at an angle to the listening direction.
    const rolls=[.01,.5];
    police.air.rnd=()=>rolls.shift()??.5;
    wanted.restore({heat:10000,victims:12});
    return {...ground,stars:wanted.stars()};
  }));
  await page.waitForFunction(()=>rounds.air.length>=4 && rounds.flash,null,{timeout:21000})
    .catch(()=>console.log('Pursuit state', 'check report'));
  await page.waitForTimeout(1250);
  const proof=await page.evaluate(async()=>{
    const audio=await recordEnd();
    const {wanted,police,graphicsApi}=__atc;
    return {image:images.burst,audio,report:{...rounds,stats:police.gunfire.stats,stars:wanted.stars(),
      units:police.air.units.length,gpu:graphicsApi,mode:__atc.game.mode}};
  });
  const {report}=proof;
  if (dir) {
    await writeFile(join(dir,'play.json'),JSON.stringify({report,errors},null,2));
    if (proof.image) await writeFile(join(dir,'burst.jpg'),Buffer.from(proof.image,'base64'));
    if (proof.audio) await writeFile(join(dir,'sfx.webm'),Buffer.from(proof.audio,'base64'));
  }
  console.log({api:report.gpu,air:report.air.length,flash:report.flash,sight:report.sight,
    passes:report.passes,panels:report.panels.length,samples:[...new Set(report.voices.map(v=>v.name))],
    impacts:report.hits.map(h=>h.material),errors});
  assert.equal(report.gpu,'webgpu');
  assert.ok(report.air.length>=4 && report.air.every(r=>r.stars===5 && r.error<.001));
  assert.ok(report.passes.length && report.panels.length && report.flash.boreError<.001);
  assert.ok(report.flash.tip && report.flash.length>0);
  for (const prefix of ['atc_p12','atc_m249','hit_metal']) {
    assert.ok(report.voices.some(v=>v.name.startsWith(prefix) && v.level>0));
  }
  assert.ok(report.voices.some(v=>v.name.startsWith('atc_m249') && Math.abs(v.pan)>.1));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
