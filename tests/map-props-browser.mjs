// One local guest and one meshing worker. Use atc-heavy and supply an output
// directory. Count actual triangles in the game and its worker at draw time.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { KINDS } from '../js/map-props/schema.js';

const dir=process.argv[2];
if (!process.env.ATC_HEAVY_SLOT || !dir) throw Error('Run under atc-heavy with an output directory');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
mkdirSync(dir,{recursive:true});
let server,browser,page;
const report={errors:[],shots:[],main:{},worker:{}};
const save=()=>writeFileSync(join(dir,'webgpu.json'),JSON.stringify(report,null,2));
const shots=[
  ['hlavacova','n12198908539',281.4,-242.4,4.7,1.85],
  ['tepleho','n10300638408',377.6,522.9,4.6,-1.7],
  ['tepleho-noc','n10300638408',377.6,522.9,3.8,1.3,true],
  ['rozkova','n12704173281',688.9,287.8,3.9,1.5],
  ['jilemnickeho','n12892060149',289.3,853.5,7,-1],
  ['bankomat-gorkeho','n429084502',591.6,760.9,3.8,1.05],
  ['bankomat-ressla','n429084499',164.3,920.6,3.5,1.1],
  ['automat','n11037163177',-97.2,-110.8,3.5,1.1],
  ['skrine','n12962071054',-93,-162.4,4,1.4],
  ['billboard','n12927529807',-98.2,-205.5,8,2.4],
  ['billboard-palackeho','n13469036597',-286.6,-166.1,10,1.7],
  ['billboard-druhy','n12927529806',-91.2,-218.9,9,1.5],
  ['bankomat','n13115033025',-181.7,-294.5,3.6,-1.05],
  ['rozcestnik','n13506920919',16.1,-117.8,4.6,1.1],
  ['rozcestnik-jmeno','n4724247606',352,-259.8,4,.6],
  ['nabijeni','n12571345768',109.4,-68.6,3.9,1.4],
  ['posed','n12475638238',-2384.1,-1915.4,9,3.1],
  ['zlin-jatecni','n12112471100',134943.7,90288.6,6.6,2.4],
  ['zlin-vachy','n13011876491',134521.8,90589.7,9,1.3],
  ['zlin-zarami','n10293245127',136794.7,89456.3,4.7,1.6],
];
// Instrument only this test server. No geometry, placement or material changes.
function observe(draw,k) {
  return (...args)=>{
    const [sink,x,y,z,fallback,,,,,f]=args;
    const start=sink.mark();
    const result=draw(...args);
    const end=sink.mark();
    if (end>start) {
      const lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
      for (let i=start;i<end;i++) {
        const d=i%3, a=sink.pos[i];
        lo[d]=Math.min(lo[d],a); hi[d]=Math.max(hi[d],a);
      }
      const main=typeof window!=='undefined';
      // Some models turn towards the street during placement. The front
      // of the plinth or the printed face gives the actual camera bearing.
      const at=k==='billboard'?end-3:start+36;
      const h=['locker','atm','billboard'].includes(k)?Math.atan2(sink.nrm[at],sink.nrm[at+2]):fallback;
      console.debug('props-proof '+JSON.stringify({k,source:f.source,x,y,z,h,lo,hi,main,triangles:(end-start)/9}));
    }
    return result;
  };
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54873,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'map-props-proof',enforce:'pre',transform(code,id) {
      if (!id.endsWith('/js/map-props/registry.js')) return;
      return code.replace('mapDraw[k] = mod.draw;', 'mapDraw[k] = observe(mod.draw,k);')+'\n'+observe.toString();
    }}]});
  await server.listen();
  const base=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.setDefaultTimeout(90000);
  page.on('pageerror',e=>{report.errors.push(e.message);console.log('Page error',e.message.slice(0,200));});
  page.on('console',m=>{
    const v=m.text();
    if (v.startsWith('props-proof ')) {
      const sample=JSON.parse(v.slice(12));
      report[sample.main?'main':'worker'][sample.source]=sample;
    } else if (/OSM model|OSM street|meshpool:|worker chunk|GPUValidation|WebGPU:|shader error/.test(v)) {
      report.errors.push(v.slice(0,240)); console.log(v.slice(0,240));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(base+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(base) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio))\//.test(u))
      return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',resScale:1,autoQuality:false,
      season:'summer',weather:'clear',graphicsApi:'webgpu',mouseLook:false,volume:0,chatter:false,chatVoice:false,v:2}));
    window.gpuCheck=()=>{
      const canvas=document.querySelector('#atc-webgpu');
      const device=canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height || !(device instanceof GPUDevice))
        throw Error('Missing active WebGPU device');
      const {vendor,architecture,description}=device.adapterInfo;
      return {api:__atc.graphicsApi,vendor,architecture,description,device:device.constructor.name,preset:__atc.settings.preset};
    };
  });
  await page.goto(base + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click();
  await page.locator('.fp-go:enabled').click();
  console.log('Loading local game');
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.width &&
    __atc.game.mode==='play' && !document.getElementById('enter-overlay'),null,{timeout:270000});
  report.gpu=await page.evaluate(()=>gpuCheck());
  console.log('WebGPU active',report.gpu);save();
  await page.waitForFunction(()=>document.querySelector('.welcome-film') || __atc.career.welcomeReady());
  if (await page.locator('.welcome-film').count()) await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') && __atc.career.welcomeReady());
  report.registry=await page.evaluate(async()=>{
    gpuCheck();
    const {world}=__atc;
    await world.city.mapPropsReady;
    const {mapDraw}=await import('/js/map-props/registry.js');
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const clock=await import('/js/worldclock.js');
    const render=WorldRenderer.prototype.render;
    const probe=window.probe={frames:0};
    WorldRenderer.prototype.render=function(frame) {
      if (probe.eye) {
        const cam=__atc.camera;
        cam.position.set(...probe.eye); cam.lookAt(...probe.aim);
        cam.fov=probe.fov;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);
      }
      const out=render.call(this,frame);
      probe.frames++;
      return out;
    };
    probe.visit=async(x,z,night)=>{
      gpuCheck();
      const tod=night ? .97 : .55;
      clock.overrideTod(tod);clock.overrideSky(tod);
      const {player}=__atc;
      probe.eye=null;
      // Across the country the ground is unknown until the new grid lands.
      // Don't let the free-play guest fall through a provisional zero plane.
      const position=()=>{
        Object.assign(player.pos,{x:x+6,z:z+5});
        Object.assign(player,{y:world.walkY(x+6,z+5),vy:0,grounded:true,speed:0});
      };
      world.terrain.ensure(x,z);
      const begin=performance.now();
      while (!world.terrain.ready(x,z)) {
        if (performance.now()-begin>30000) throw Error('Height grid unavailable');
        await new Promise(requestAnimationFrame);
      }
      position();
      await world.city.ensureTiles(x,z);
      position();
    };
    return Object.keys(mapDraw).sort();
  });
  console.log('Loaded models',report.registry);save();
  assert.deepEqual(report.registry,[...KINDS].sort());
  await page.addStyleTag({content:'body > *:not(#game):not(canvas):not(script):not(style){visibility:hidden!important}'});
  for (const [name,id,x,z,d,u,night] of shots) {
    if (process.env.SHOTS && !new RegExp(process.env.SHOTS).test(name)) continue;
    console.log('Visit',name);
    await page.evaluate(([x,z,n])=>probe.visit(x,z,n),[x,z,night]);
    const key=Math.floor(x/120)+','+Math.floor(z/120);
    await page.waitForFunction(([key,x,z])=>{
      gpuCheck();
      const {world}=__atc;
      return world._detail.get(key)==='full' && !world._stale.has(key) && world.terrain.ready(x,z);
    },[key,x,z],{timeout:120000}).catch(async error=>{
      console.log(await page.evaluate(key=>{
        const {player,world,game}=__atc;
        return {key,eye:probe.eye,at:[player.pos.x,player.y,player.pos.z],mode:game.mode,
          focus:[world._lfx,world._lfz],lod:world._detail.get(key),stale:world._stale.has(key)};
      },key));
      throw error;
    });
    const p=report.worker[id]??report.main[id];
    if (!p) {console.log('Site omitted',name);continue;}
    const state=await page.evaluate(async({key,p,d,u})=>{
      const {world}=__atc;
      const {lo,hi,k}=p;
      const [x,y,z]=lo.map((a,i)=>(a+hi[i])/2);
      let h=p.h;
      // Use the display normal from the streamed, decoded mesh.
      const {cellUV}=await import('/js/signfaces.js');
      const [a,b,c,e]=cellUV('lockerScreen');
      let screen=false;
      if (k==='locker') world.built.get(key)?.traverse(o=>{
        const attr=o.geometry?.attributes;
        if (!attr?.uv || !attr.normal || !attr.position || o.material!==world.mats.streetDeco) return;
        for (let i=0;i<attr.position.count;i++) {
          const s=attr.uv.getX(i),t=attr.uv.getY(i);
          if (s<a-.001 || s>c+.001 || t<b-.001 || t>e+.001) continue;
          const pos=o.position.clone().fromBufferAttribute(attr.position,i).applyMatrix4(o.matrixWorld);
          if (Math.hypot(pos.x-x,pos.z-z)>1.65) continue;
          h=Math.atan2(attr.normal.getX(i),attr.normal.getZ(i));screen=true;
          break;
        }
      });
      const aim=k==='stand'?y+.25:k==='billboard'?hi[1]-1.5:k==='guidepost'?y+.55:y+.075;
      const eye=[x+Math.sin(h)*d+Math.cos(h)*u,lo[1]+1.77,z+Math.cos(h)*d-Math.sin(h)*u];
      const fov=k==='stand'?44:k==='billboard'?39:d>6?44:38;
      Object.assign(probe,{eye,aim:[x,aim,z],fov});
      const goal=probe.frames+18;
      while(probe.frames<goal) await new Promise(requestAnimationFrame);
      const {pool}=world;
      return {eye,aim:probe.aim,h,screen,answered:pool?.answered,workers:pool?.size,...gpuCheck()};
    },{key,p,d,u});
    console.log(name,id,p.triangles,state.screen,state.answered);
    report.shots.push({name,id,key,...state});save();
    await page.screenshot({path:join(dir,name+'.jpg'),quality:94});
  }
  report.coverage=Object.fromEntries(['main','worker'].map(k=>[k,Object.fromEntries(KINDS.map(kind=>
    [kind,Object.values(report[k]).filter(item=>item.k===kind).length]))]));
  console.log(report.coverage);
  // The pool can hand any particular cell back to the main thread if its
  // one worker is busy. Check both paths for the full set in map-props.test.
  if (!process.env.SHOTS) {
    for (const k of KINDS) assert.ok(report.coverage.worker[k] || report.coverage.main[k],k);
    assert.ok(report.shots.some(s=>s.screen));
    assert.ok(Object.keys(report.worker).length && report.shots.at(-1).answered>0);
    assert.ok(report.shots.some(s=>s.name.startsWith('zlin-')));
  }
  assert.ok(report.shots.every(s=>s.workers===1));
  assert.equal(report.errors.length,0);
} finally {
  save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
