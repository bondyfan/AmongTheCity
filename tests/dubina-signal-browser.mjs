// A single local #dubina game. Set CAPTURE_DIR for isolated stills, leave
// it unset for uninterrupted timings. All non-local traffic is intercepted.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir, API='webgpu', PRESET='low', TOUCH, PORTRAIT, NIGHT, BASELINE, REDUCED }=process.env;
const mobile=!!(TOUCH || PORTRAIT);
const viewport=PORTRAIT ? {width:390,height:844} : TOUCH ? {width:844,height:390} : {width:1440,height:810};
const frames=REDUCED ? [] : [['car',-4.9],['crowd',-3.54],['three',-2.65],['lift',-2.1],['raise',-1.58]];
frames.push(['one',-.55],['go',0],['drive',.38]);
let page,browser,server;
const errors=[];
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5379,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'dubina-signal-probe',transform(code,id) {
      // The race normally uses locked noon. Night is an explicit test fixture.
      if (NIGHT && id.endsWith('/js/race/traffic.js')) return code.replace('7 + .5 - START_TOD','7 + .95 - START_TOD');
      if (id.endsWith('/js/main.js')) return code
        .replace('function tick(src) {','function tick(src) { if (window.holdShot) {if(src!=="interval") graphics.schedule(tick);return;}')
        .replace('raceSession?.update();','raceSession?.update(); if (raceSession) window.afterRace(raceSession);');
      if (id.endsWith('/js/race/start-camera.js')) return code.replace('export function startCamera','function lens')+
        '\nexport function startCamera(c){const film=lens(c);return (car,f)=>{window.introMs=f.intro;return film(car,f);};}';
      if (id.endsWith('/js/race/start-crowd.js')) return code.replace('export function raceCrowd','function cast')+
        '\nexport function raceCrowd(...a){const play=cast(...a);return (...args)=>{window.goSec=args[3];const t=performance.now();play(...args);window.cost=performance.now()-t;};}';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true});
  page=await browser.newPage({serviceWorkers:'block',viewport,hasTouch:mobile,isMobile:mobile,
    reducedMotion:REDUCED ? 'reduce' : 'no-preference'});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{
    if (e.type()==='error' && !/Failed to load resource|blocked by CORS/.test(e.text()) && errors.length<4) errors.push(e.text().slice(0,420));
  });
  await page.route('**/*',route=>{
    const u=route.request().url();
    if (u.startsWith(url)) return route.continue();
    if (u.includes('/dubina-v1/')) {
      const mock={board:{top:[],best:null},start:{ticket:crypto.randomUUID()}};
      return route.fulfill({json:mock[u.split('/').pop()]||{},headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.abort();
  });
  await page.addInitScript(({frames,api,preset,hold})=>{
    const settings=JSON.stringify({preset,volume:0,graphicsApi:api});
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,settings);
    window.logs=[];window.stats=[];window.introMs=0;
    window.afterRace=session=>{
      if (!Number.isFinite(window.goSec)) return;
      const {camera,scene,game,graphicsApi}=window.__atc;
      if (document.querySelector('.db-count').dataset.cue==='wait') return;
      const t=introMs ? -3-introMs/1000 : goSec;
      stats.push([performance.now(),t,window.cost]);
      if (!frames.length || t<frames[0][1]) return;
      const label=frames.shift()[0];
      const bank=scene.getObjectByName('dubina-fans'), starters=bank.getObjectByName('dubina-starters');
      const tip=starters.getObjectByName('signal-muzzle'), flash=starters.getObjectByName('signal-flash');
      camera.updateMatrixWorld();
      let draws=0,triangles=0,people=0;
      bank.traverseVisible(o=>{
        if (!o.isMesh) return;
        draws++; people+=o.userData.racePeople || 0;
        triangles+=Math.min(o.geometry.drawRange.count,o.geometry.index?.count ?? o.geometry.attributes.position.count)*(o.count??1)/3;
      });
      const project=o=>{
        const pt=o.getWorldPosition(camera.position.clone()).project(camera);
        return [(pt.x+1)*innerWidth/2,(1-pt.y)*innerHeight/2,pt.z];
      };
      window.firstPistol ??= tip;
      logs.push({label,t,api:graphicsApi,locked:session.locked,camera:camera.position.toArray(),rotation:camera.quaternion.toArray(),
        tip:tip && project(tip),flash:flash?.visible,centre:flash && project(flash),draws,triangles,people,speed:game.car.speed,
        cue:document.querySelector('.db-count').dataset.cue});
      if (hold) window.holdShot=label;
    };
  },{frames,api:API,preset:PRESET,hold:!!dir});
  await page.goto(url+'?devmode#dubina',{waitUntil:'domcontentloaded',timeout:85000});
  const go=page.locator('.db-primary:enabled').first();
  await go.waitFor({timeout:60000});
  if (mobile) await go.tap(); else await go.click();
  await page.waitForFunction(()=>logs.length,null,{timeout:160000});
  if (dir) for (const [label] of frames) {
    await page.waitForFunction(label=>window.holdShot===label,label,{timeout:24000,polling:25});
    const bytes=await page.screenshot({path:dir+'/'+label+'.jpg',quality:94});
    if (label==='go' && !BASELINE) {
      // Check the final composited screen, including HTML, depth and any
      // parked cars. A projected point alone doesn't prove visibility.
      await page.evaluate(async data=>{
        const bitmap=await createImageBitmap(await (await fetch('data:image/jpeg;base64,'+data)).blob());
        const canvas=new OffscreenCanvas(bitmap.width,bitmap.height), ctx=canvas.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        const shot=logs.at(-1),[x,y]=shot.centre;
        const rgba=ctx.getImageData(x-12,y-12,24,24).data;
        shot.hotPixels=0;
        for(let i=0;i<rgba.length;i+=4) if (rgba[i]>220 && rgba[i+1]>100 && rgba[i]-rgba[i+2]>56) shot.hotPixels++;
      },bytes.toString('base64'));
    }
    if (label==='one' && !mobile) await page.keyboard.down('w');
    await page.evaluate(()=>{window.holdShot=null;});
  }
  await page.waitForFunction(()=>logs.at(-1)?.label==='drive',null,{timeout:24000});
  const result=await page.evaluate(async ()=>{
    const {surfaceCell}=await import('/js/roadlevels.js');
    const {nearestSeg}=await import('/js/roadsegments.js');
    const {world,scene,camera}=__atc;
    const bank=scene.getObjectByName('dubina-fans');
    const actors=bank.children.filter(g=>g.isGroup).flatMap(g=>g.children.filter(o=>o.isGroup));
    const positions=actors.map(o=>o.getWorldPosition(camera.position.clone()));
    // Both sides of the forecourt span a cell boundary. Include the
    // centreline over the border even for actors back from the kerb.
    const roads=new Set(positions.flatMap(({x,z})=>surfaceCell(world.city,x,z).roads));
    const clearances=positions.map(({x,y,z},i)=>{
      let road=Infinity;
      for (const r of roads) if (r.d) {
        const out={};
        nearestSeg(r,x,z,20,out);
        road=Math.min(road,out.d-r.w/2);
      }
      const gap=Math.min(...positions.map((p,j)=>i===j ? Infinity : Math.hypot(x-p.x,z-p.z)));
      return {i,road,gap,x,y,z,blocked:world.collide({x,z},.29,{interior:true,aboveY:y+.3})};
    });
    return {logs,stats,clearances};
  });
  console.log('Clearance',Math.min(...result.clearances.map(p=>p.road)),
    Math.min(...result.clearances.map(p=>p.gap)),result.clearances.filter(p=>p.blocked || p.road<.32));
  if (dir) await writeFile(dir+'/data.json',JSON.stringify(result,null,2));
  const {logs,stats}=result;
  const samples=stats.filter(r=>r[1]>=-1 && r[1]<.35);
  const pct=(data,p)=>data.sort((a,b)=>a-b)[Math.floor(data.length*p)];
  const dt=samples.slice(1).map((r,i)=>r[0]-samples[i][0]);
  console.log(JSON.stringify({logs,frames:dt.length,dt50:pct(dt,.5),dt95:pct(dt,.95),
    crowdMean:samples.reduce((n,r)=>n+r[2],0)/samples.length,errors},null,1));
  const [one,zero,drive]=logs.slice(-3);
  assert.deepEqual(errors,[]);
  assert.equal(zero.t,0);
  assert.ok(one.locked && !zero.locked && !drive.locked);
  assert.deepEqual(one.camera,zero.camera);
  assert.deepEqual(one.rotation,zero.rotation);
  assert.equal(zero.people,32);
  if (!BASELINE) {
    assert.equal(result.clearances.length,32);
    assert.ok(result.clearances.every(p=>Number.isFinite(p.road) && p.road>.32 && p.gap>.8 && !p.blocked));
    if (dir) assert.ok(zero.hotPixels>5,'muzzle light hidden on final image');
    if (dir && !mobile) assert.ok(drive.speed>0);
    assert.ok(!one.flash && zero.flash && !drive.flash);
    const [x,y,z]=zero.tip;
    assert.ok(x>0 && x<viewport.width && y>0 && y<viewport.height && Math.abs(z)<1);
    if (dir && !REDUCED) {
      const raised=logs.find(r=>r.label==='raise');
      assert.equal(raised.cue,'2');
      assert.ok(raised.tip[0]<viewport.width/2 && raised.tip[1]>0 && raised.tip[1]<viewport.height*.48);
    }
    if (!mobile) {
      await page.keyboard.up('w');
      await page.locator('.db-hud button').click();
      await page.getByText('Jet znovu',{exact:true}).click();
      await page.waitForFunction(()=>window.goSec<0 && document.querySelector('.db-count').dataset.cue==='3');
      const retry=await page.evaluate(()=>{
        const bank=__atc.scene.getObjectByName('dubina-fans');
        return {same:bank.getObjectByName('signal-muzzle')===firstPistol,flash:bank.getObjectByName('signal-flash').visible,
          smoke:bank.getObjectByName('signal-smoke').visible,short:goSec>=-3};
      });
      assert.deepEqual(retry,{same:true,flash:false,smoke:false,short:true});
      console.log('Retry',retry);
    }
  }
} catch (error) {
  console.error(errors,await page?.evaluate(()=>[document.body.innerText.slice(-450),window.logs]).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
