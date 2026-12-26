// One ephemeral guest and one WebGPU page. Dispatch is staged. The first
// arrest is performed by Officers.update, including pursuit and cuff time.
// The repeat and death checks deliberately invoke the hands-on callback.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { PRICE } from '../js/prices.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run using atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
const film=dir && process.env.CAPTURE_FRAMES;
const report={errors:[]}, images=[];
let server,browser,page,cdp;
const wait=(fn,timeout=40000)=>page.waitForFunction(fn,null,{timeout});
const shot=async label=>{
  await page.evaluate(()=>checkGPU());
  if (dir) await page.screenshot({path:join(dir,label+'.jpg'),quality:92,timeout:12000});
};
try {
  if(dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:54873,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.on('pageerror',e=>{report.errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{
    if (/GPUValidation|WebGPU:|Invalid ShaderModule|Chyba při načítání/.test(m.text())) {
      report.errors.push(m.text().slice(0,220)); console.error(report.errors.at(-1));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if(!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/loading)\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',mouseLook:false,
      resScale:1,volume:0,season:'summer',weather:'clear',v:2,chatter:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:611,z:-258.8,heading:-Math.PI/2},
      carry:{devPlace:'QA',live:{name:'Alex',choice:{mode:'single',freeroam:true,realistic:true}}}}));
    window.checkGPU=()=>{
      const c=document.querySelector('#atc-webgpu'),d=c?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !c?.clientWidth || !d) throw Error('No active WebGPU device');
      return d;
    };
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && checkGPU() && __atc.game.mode==='play' &&
    __atc.career.welcomeReady() && __atc.police && __atc.world.ready(__atc.player.pos),160000);
  report.start=await page.evaluate(async()=>{
    const device=checkGPU();
    await device.queue.onSubmittedWorkDone();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const a=__atc,p=a.player,w=a.world;
    window.readPose=()=>{
      checkGPU();
      const c=a.camera.position, pos=p.pos;
      return {ms:performance.now(),x:pos.x,z:pos.z,y:p.y,ground:w.walkY(pos.x,pos.z),heading:p.heading,
        altitude:c.y-p.y,range:Math.hypot(pos.x-c.x,pos.z-c.z),cam:[c.x,c.y,c.z],
        inWall:!!w.buildingHitAt(c.x,c.y,c.z),inside:!!w.buildingHitAt(pos.x,p.y+1.4,pos.z),
        front:(pos.x-c.x)*Math.sin(p.heading)+(pos.z-c.z)*Math.cos(p.heading),
        fp:a.cam().armFoot,ready:w.ready(pos),down:a.vitals.down(),held:p.held,stars:a.wanted.stars(),
        name:document.querySelector('.hospital-return .destination')?.textContent,
        card:document.querySelector('.busted-card')?.className,
        speed:p.speed,walk:p.walkT,hp:a.vitals.hp(),money:a.wallet.money()};
    };
    window.samples=[];
    window.cash=[];
    a.wallet.onChange((money,delta,what)=>cash.push({money,delta,what}));
    const sample=()=>{
      if (document.querySelector('.police-return') && samples.length<1600) samples.push(readPose());
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return {api:a.graphicsApi,vendor:device.adapterInfo.vendor,chip:device.adapterInfo.architecture,
      net:!!a.net,choice:a.career.live().choice,...readPose()};
  });
  console.log('Start',report.start);
  assert.ok(!report.start.net && report.start.choice.realistic && report.start.choice.freeroam);
  assert.ok(!report.start.name);
  report.before=await page.evaluate(()=>{
    const a=__atc,p=a.player;
    const saved=a.career.autosave('mission');
    a.wallet.setMoney(14678);
    a.footCombat.restoreWeapons([{slot:1,rounds:5,reserve:23}],p);
    a.vitals.damage(9,'test');
    a.wanted.add('rvacka');
    const car=a.traffic.spawnPatrol(p.pos.x+4.4,p.pos.z+1,0);
    if (!car || !a.police.officers.deploy({car,kind:'patrol'},1)) throw Error('No officer');
    return {...readPose(),saved,guns:a.career.live().guns};
  });
  console.log('Dispatch',report.before);
  assert.ok(report.before.saved && report.before.guns[0]?.rounds===5);
  await wait(()=>__atc.player.held!=null,20000);
  if (film) {
    cdp=await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame',({sessionId,data,metadata})=>{
      if(images.length<400 && (!images.length || metadata.timestamp-images.at(-1).time>1/24))
        images.push({data,time:metadata.timestamp});
      void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    });
    await cdp.send('Page.startScreencast',{format:'jpeg',quality:81,maxWidth:1024,maxHeight:576});
  }
  await wait(()=>document.querySelector('.busted-card.on'));
  await page.waitForTimeout(420);
  await shot('00-zatcen');
  await wait(()=>document.querySelector('.police-return.arriving'));
  report.destination=await page.evaluate(()=>readPose());
  console.log('Arriving',report.destination);
  assert.match(report.destination.name,/Na Spravedlnosti/);
  await page.waitForTimeout(750);
  await shot('01-mesto');
  await wait(()=>samples.some(f=>f.altitude>9 && f.range<2));
  await shot('02-shora');
  await wait(()=>readPose().front>4.5 && readPose().altitude<1.83);
  await shot('03-pruceli');
  await wait(()=>readPose().front<.5);
  await shot('04-oblouk');
  await wait(()=>!document.querySelector('.hospital-return'));
  report.exit=await page.evaluate(()=>({...readPose(),guns:__atc.career.live().guns}));
  console.log('Released',report.exit);
  assert.deepEqual(report.exit.guns,report.before.guns);
  assert.equal(report.exit.money,report.before.money);
  assert.ok(report.exit.hp>=report.before.hp && !report.exit.down && !report.exit.stars && report.exit.held==null);
  assert.ok(Math.hypot(report.exit.x-1292,report.exit.z-301)<2.4 && report.exit.front<0);
  assert.ok(Math.abs(report.exit.ground-report.exit.y)<.06);
  await page.keyboard.down('w');
  await wait(()=>readPose().z<298.5);
  await page.keyboard.up('w');
  await shot('05-ovladani');
  if(cdp) await cdp.send('Page.stopScreencast');
  report.walk=await page.evaluate(()=>readPose());
  report.samples=await page.evaluate(()=>samples.splice(0));
  assert.ok(report.samples.some(f=>f.altitude>65) && report.samples.some(f=>f.front>4.5 && f.altitude<1.85));
  assert.ok(report.samples.every(f=>f.ready && !f.inWall && !f.inside && Math.abs(f.y-f.ground)<.09));
  assert.ok(report.walk.z<report.exit.z-2 && !report.walk.card && !report.walk.stars);
  // A wide, staged view of the same unmodified in-game exterior.
  await page.evaluate(()=>{
    const a=__atc,p=a.player;
    p.pos.x=1292.45;p.pos.z=289.8;p.y=a.world.walkY(p.pos.x,p.pos.z);
    const update=a.camera.updateMatrixWorld.bind(a.camera);
    const c=a.camera;
    window.unpose=()=>{c.updateMatrixWorld=update;};
    c.updateMatrixWorld=(...args)=>{
      c.position.set(1293.35,p.y+3.25,271.5);
      c.rotation.set(.144,Math.PI-.036,0,'YXZ');
      update(...args);
    };
  });
  await page.waitForTimeout(1150);
  const hide=await page.addStyleTag({content:'#hud,#atc-gear,#atc-net,#toasts,.stamina-bar {visibility:hidden!important}'});
  await shot('06-exterier');
  await hide.evaluate(e=>e.remove());
  await page.evaluate(()=>unpose());
  assert.ok(await page.evaluate(()=>!document.querySelector('.hospital-return') && !__atc.wanted.stars()));
  await page.keyboard.press('c');
  await wait(()=>__atc.cam().armFoot);
  await page.evaluate(()=>{__atc.wanted.add('rvacka');__atc.police.officers.onArrest();});
  await wait(()=>document.querySelector('.police-return.arriving'));
  await page.keyboard.press('Escape');
  await wait(()=>!document.querySelector('.hospital-return') && __atc.cam().armFoot);
  report.skip=await page.evaluate(()=>readPose());
  console.log('Skipped',report.skip);
  assert.ok(!report.skip.stars && Math.abs(report.skip.z-301)<.4);
  await page.evaluate(()=>{__atc.wanted.add('rvacka');__atc.police.officers.onArrest();});
  await wait(()=>document.querySelector('.police-return.arriving'));
  await wait(()=>!document.querySelector('.hospital-return') && __atc.cam().armFoot);
  report.firstPerson=await page.evaluate(()=>readPose());
  assert.ok(report.firstPerson.range<.1 && !report.firstPerson.stars && Math.abs(report.firstPerson.z-301)<.4);
  await page.keyboard.press('c');
  await page.evaluate(()=>{__atc.wanted.add('rvacka');__atc.police.officers.onArrest();});
  await wait(()=>document.querySelector('.busted-card.on.out'));
  await wait(()=>__atc.police.tier===null && __atc.wanted.stars()===1 && !!document.querySelector('.busted-card.on.out'));
  await page.evaluate(()=>__atc.vitals.damage(400,'test'));
  await wait(()=>__atc.vitals.down() && !document.querySelector('.busted-card'));
  await wait(()=>!__atc.vitals.down() && document.querySelector('.hospital-return:not(.police-return)'));
  await page.keyboard.press('Space');
  await wait(()=>!document.querySelector('.hospital-return'));
  report.hospital=await page.evaluate(()=>readPose());
  console.log('Death',report.hospital);
  assert.equal(report.hospital.money,report.skip.money-PRICE.hospital.fee-PRICE.fine.perStar);
  assert.ok(report.hospital.x>2200 && report.hospital.x<2400);
  await wait(()=>__atc.world.ready(__atc.player.pos));
  await page.evaluate(()=>__atc.world.terrain.ensure(-95668,-6192));
  await wait(()=>__atc.world.terrain.ready(-95668,-6192));
  await page.evaluate(async()=>{
    const {world:w,player:p}=__atc;
    p.pos.x=-95668;p.pos.z=-6192;
    __atc.career.transferred();
    p.y=w.terrain.heightAt(p.pos.x,p.pos.z);p.vy=0;
    await w.city.ensureTiles(p.pos.x,p.pos.z);
  });
  await wait(()=>__atc.world.ready(__atc.player.pos) && __atc.world.terrain.ready(-95668,-6192),80000);
  report.control=await page.evaluate(()=>{
    const {world:w,player:p,police,wanted}=__atc;
    p.y=w.walkY(p.pos.x,p.pos.z);p.vy=0;
    const before=readPose();
    samples.length=0;
    wanted.add('rvacka');police.officers.onArrest();
    return before;
  });
  await wait(()=>document.querySelector('.police-return.arriving'));
  report.pragueDestination=await page.evaluate(()=>readPose());
  console.log('Control',report.control,'Station',report.pragueDestination);
  assert.match(report.pragueDestination.name,/Můstek/);
  await wait(()=>readPose().front>3.6 && readPose().altitude<2);
  await shot('07-mustek');
  await page.locator('.police-return button').click();
  await wait(()=>!document.querySelector('.hospital-return'));
  report.prague=await page.evaluate(()=>readPose());
  report.pragueSamples=await page.evaluate(()=>samples.splice(0));
  assert.ok(report.pragueSamples.every(f=>f.ready && !f.inWall && !f.inside));
  report.moneyChanges=await page.evaluate(()=>cash);
  console.log('Prague',report.prague,report.moneyChanges);
  assert.equal(report.moneyChanges.filter(e=>e.delta<0).length,2);
  assert.ok(report.prague.x<-90000 && !report.prague.stars && Math.hypot(report.prague.x+95668,report.prague.z+6192)>90);
  assert.ok(!report.prague.inside && report.prague.ready && Math.abs(report.prague.ground-report.prague.y)<.06);
  assert.deepEqual(report.errors,[]);
} catch (error) {
  if (page) {
    report.failure=await page.evaluate(()=>window.readPose?.()).catch(()=>null);
    console.error('Failure',report.failure);
    if(report.failure) await shot('failure').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  if(dir) {
    await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
    if(images.length) {
      await mkdir(join(dir,'frames'),{recursive:true});
      const lines=[];
      for(const [i,frame] of images.entries()){
        await writeFile(join(dir,'frames',i+'.jpg'),Buffer.from(frame.data,'base64'));
        lines.push("file 'frames/"+i+".jpg'",'duration '+((images[i+1]?.time-frame.time)||.08).toFixed(4));
      }
      await writeFile(join(dir,'frames.txt'),lines.join('\n')+'\n');
    }
  }
}
