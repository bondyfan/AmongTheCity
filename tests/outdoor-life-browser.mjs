// One local offline guest. Camera and daylight are fixed for the photos.
// The street samples come first, before any controlled activity.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { join } from 'node:path';
if (!process.env.ATC_HEAVY_SLOT || !process.env.CAPTURE_DIR) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
await mkdir(dir,{recursive:true});
const errors=[], report={samples:[],photos:[],errors};
let server,browser,page;
const save=()=>writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
async function waitFrames(n=18) {
  const end=await page.evaluate(n=>probe.frames+n,n);
  await page.waitForFunction(end=>probe.frames>=end,end,{timeout:35000});
}
async function warp(x,z) {
  await page.evaluate(([x,z])=>place(x,z),[x,z]);
  await page.waitForFunction(()=>a.world.terrain.ready(a.player.pos.x,a.player.pos.z));
  await waitFrames(20);
}
async function snap(name,view) {
  await page.evaluate(view=>{checkGPU();probe.view=view;},view);
  await waitFrames(9);
  const state=await page.evaluate(()=>{checkGPU();return sample();});
  const data=await page.evaluate(()=>probe.shot=new Promise(resolve=>{probe.take=resolve;}));
  await writeFile(join(dir,name+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
  report.photos.push({name,view,state});
  console.log('photo',name,JSON.stringify(state.counts));
  await save();
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(105000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,600));});
  page.on('console',m=>{
    if(!/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader|could not be built/.test(m.text()))return;
    errors.push(m.text().slice(0,240));
    if(errors.length<4) console.error(errors.at(-1));
    if(/No WebGPU adapter|WebGPU:/.test(m.text())) void page.close().catch(()=>{});
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url)||r.request().method()!=='GET')return r.abort();
    if(u===url+'gpu-probe')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>WebGPU</title>'});
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Procházka',realistic:true},pos:{x:1331,z:-599,h:1.55}}));
  });
  // Check the adapter on an empty local document before loading any of
  // the game. A failed preflight must not start a fallback session.
  await page.goto(url+'gpu-probe');
  report.adapter=await page.evaluate(async()=>{
    const adapter=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
    return {secure:isSecureContext,available:!!adapter,vendor:adapter?.info?.vendor};
  });
  if(!report.adapter.available){
    const cdp=await browser.newBrowserCDPSession();
    const {gpu}=await cdp.send('SystemInfo.getInfo');
    report.gpuStatus=gpu.featureStatus.webgpu;
    throw Error('No WebGPU adapter ('+report.gpuStatus+')');
  }
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.64);clock.overrideSky(.64);
  });
  await page.locator('.atc-welcome:enabled').click();
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,{timeout:185000});
  report.api=await page.evaluate(async()=>{
    window.checkGPU=()=>{
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return device;
    };
    const device=checkGPU();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {actionFor}=await import('/js/outdoor-actions.js');
    const {playLane}=await import('/js/play-sites.js');
    window.a=__atc;
    const {world,camera,player}=a;
    const render=WorldRenderer.prototype.render;
    window.probe={frames:0,actionFor,playLane};
    WorldRenderer.prototype.render=function(frame) {
      const v=probe.view;
      if (v) {
        camera.position.set(v.x,v.y,v.z);
        camera.lookAt(v.tx,v.ty,v.tz);
        camera.fov=v.fov;
        camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
      const result=render.call(this,frame);
      probe.frames++;
      if(probe.take) {
        probe.take(this.canvas.toDataURL('image/jpeg',.94));
        probe.take=null;
      }
      return result;
    };
    window.place=(x,z)=>{
      checkGPU(); probe.view=null;
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,landT:-1,grounded:true});
    };
    window.sample=()=>{
      checkGPU();
      const peds=a.peds.peds, play=a.life.play, pos=player.pos, s=play.spot;
      const counts={total:peds.length,compact:0,moving:0,sideSpots:0}, actors=[];
      for(const p of peds){
        if(p.cit?.compact) counts.compact++;
        if(p.speed>.1) counts.moving++;
        if(p.sch?.flow?.pause) counts.sideSpots++;
        const kind=p.pose===2?'bench':actionFor(p,15.36);
        if(!kind) continue;
        counts[kind]=(counts[kind] || 0)+1;
        actors.push({kind,x:p.x,z:p.z,y:p.gy,h:p.heading,d:Math.hypot(p.x-pos.x,p.z-pos.z),key:p.sch?.key,
          pid:p.pid,rig:p.cit.avatar?.id,action:p.outdoorEdit?.kind,prop:p.prop,age:p.pauseAge,sit:p.cit.state?.sitK});
      }
      return {x:pos.x,z:pos.z,counts,actors:actors.sort((a,b)=>a.d-b.d),play:s&&{x:s.x,z:s.z,dx:s.dx,dz:s.dz,
        field:s.field.game??s.field.t,id:s.field._id,seed:s.seed,ball:play.ball.position.toArray(),alarm:play.delay,
        children:play.kids.map(p=>({id:p.c.avatar?.id,height:p.c.headTop,pos:p.c.group.position.toArray()}))}};
    };
    return [a.graphicsApi,device.constructor.name,device.adapterInfo?.vendor];
  });
  console.log('active',report.api);
  await waitFrames(45);
  const found=new Set(), lawns=new Map();
  const focused=process.argv.includes('--focus-play');
  for(const [x,z] of focused ? [] : [[1331,-599],[24,-125],[1893,-703],[1612,-442]]) {
    if(report.samples.length) await warp(x,z);
    await waitFrames(23);
    const sample=await page.evaluate(()=>window.sample());
    // Scout only actually loaded cells, using the current day's unmodified
    // eligibility. Revisit any lawns found to see if the live game uses one.
    const spots=await page.evaluate(async()=>{
      const {CHUNK}=await import('/js/config.js');
      const {dayAt,isWeekend}=await import('/js/dayrhythm.js');
      const {worldT,tod}=await import('/js/worldclock.js');
      const {PlaySites}=await import('/js/play-sites.js');
      const sites=new PlaySites(a.world), now=worldT(), candidates=[];
      for(const id of a.world.built.keys()){
        const [i,j]=id.split(',').map(Number);
        const focus={x:(i+.5)*CHUNK,z:(j+.5)*CHUNK};
        for(const s of sites.nearby(focus,tod()*24,isWeekend(now),dayAt(now)))
          if(!s.field.game) candidates.push({x:s.x,z:s.z,seed:s.seed});
      }
      return candidates;
    });
    for (const q of spots) lawns.set(q.seed,q);
    report.samples.push(sample);
    console.log('natural',x,z,sample.counts, sample.play?.field);
    await save();
    if(report.samples.length===1) await snap('ulice',{x:1331,y:222,z:-599,tx:1349,ty:221.3,tz:-601,fov:43});
    for(const kind of ['phone','bench','smoke','wait','look']){
      if(found.has(kind))continue;
      const p=sample.actors.find(p=>p.kind===kind && !p.prop && (p.d<86 || kind==='smoke'||kind==='bench') && (kind!=='bench'||p.sit>.96));
      if(!p)continue;
      if(p.d>14) await warp(p.x-8*Math.sin(p.h-.8),p.z-8*Math.cos(p.h-.8));
      const q=await page.evaluate(id=>window.sample().actors.find(p=>p.pid===id),p.pid);
      if(q?.kind!==kind || (kind!=='bench'&&!q.action))continue;
      const angle=q.h-(kind==='bench' ? .54 : .97);
      await snap('bezne-'+kind,{x:q.x-3.5*Math.sin(angle),z:q.z-3.5*Math.cos(angle),y:q.y+1.31,
        tx:q.x,tz:q.z,ty:q.y+(kind==='bench'?.78:1.06),fov:34});
      found.add(kind);
    }
  }
  report.lawns=Array.from(lawns.values());
  if(focused) await warp(1612,-442);
  console.log('lawn candidates',report.lawns);
  for(const loc of report.lawns.slice(0,4)){
    await warp(loc.x+8,loc.z+6);
    await waitFrames(30);
    const play=await page.evaluate(()=>window.sample().play);
    if(play?.seed!==loc.seed)continue;
    const {x,z,dx,dz,children}=play, y=children[0].pos[1];
    for(const side of [-1,1]) await snap('trava'+(side<0?'':'-2'),{x:x-dz*6*side,y:y+1.6,z:z+dx*6*side,
      tx:x,ty:y+.68,tz:z,fov:40});
    break;
  }
  report.fields=await page.evaluate(()=>{
    checkGPU();
    const {world}=a;
    const seen=new Set(), fields=[];
    for(const cell of world.city.chunkIndex.values()) for(const f of cell.green){
      if(f.game!=='playground'||!f._sport || seen.has(f)) continue;
      seen.add(f);
      const {x,z,L,W,pieces}=f._sport;
      if(Math.hypot(x-1500,z+620)>1350||L<13||W<10) continue;
      const lane=probe.playLane(world,f,1);
      fields.push({x,z,L,W,id:f._id,pieces:pieces.length,hasMesh:!!world.built.get(f._home)?.userData?.sports?.[f._id],lane});
    }
    return fields.sort((a,b)=>Number(!!b.lane)-Number(!!a.lane)||b.pieces-a.pieces);
  });
  console.log('playgrounds',report.fields.length,report.fields.filter(f=>f.lane).length,report.fields.slice(0,3));
  let games=0;
  for (const f of report.fields.filter(f=>f.lane).slice(0,6)) {
    await warp(f.x,f.z);
    await waitFrames(36);
    const q=await page.evaluate(()=>window.sample());
    if(!q.play || q.play.field!=='playground') continue;
    const {x,z,dx,dz,children}=q.play, y=children[0].pos[1];
    const side=(f.x-x)*(-dz)+(f.z-z)*dx>0?-1:1;
    const view={x:x-dz*5.2*side+dx*.7,y:y+1.45,z:z+dx*5.2*side+dz*.7,tx:x,ty:y+.85,tz:z,fov:49};
    await warp(x-dz*7*side,z+dx*7*side);
    await waitFrames(44);
    const suffix=games ? '-'+games : '';
    await snap('hriste'+suffix,view);
    await page.waitForTimeout(740);
    await snap('prihravka'+suffix,view);
    await snap('hriste-profil'+suffix,{...view,x:x-dz*3.1*side+dx*6.4,z:z+dx*3.1*side+dz*6.4,y:y+1.28,fov:30});
    await snap('hriste-druha-strana'+suffix,{...view,x:x+dz*7.6*side,z:z-dx*7.6*side,y:y+2.55,fov:34});
    report.interrupt=await page.evaluate(()=>{checkGPU();const p=a.life.play,s=p.spot;
      if(!s)return null;
      probe.objects=[p.ball,...p.kids.map(k=>k.c.group)];
      p.scare(s.x-4,s.z,15);
      return p.alarm;
    });
    await page.waitForFunction(()=>window.sample().play?.alarm>.92,null,{timeout:10000});
    report.interrupted=await page.evaluate(()=>window.sample().play?.alarm);
    await snap('test-preruseni'+suffix,view);
    if(!games){
      await page.waitForFunction(()=>window.sample().play?.alarm===0,null,{timeout:14000});
      report.resumed=await page.evaluate(()=>window.sample().play);
      assert.equal(report.resumed.seed,q.play.seed);
    }
    await warp(1331,-599);
    report.left=await page.evaluate(()=>window.sample().play?.seed??null);
    assert.notEqual(report.left,q.play.seed);
    report.released=await page.evaluate(()=>probe.objects.every(o=>!o.parent));
    assert.ok(report.released);
    if(++games===2 || focused)break;
  }
  // Isolated fixture for precise phases of the same movement, after the
  // natural observations. Only the test walker uses the stepped timeline.
  await warp(146,-114);
  report.staged=await page.evaluate(async()=>{
    checkGPU();
    const {benchApproach}=await import('/js/outdoor-pauses.js');
    const {OutdoorActions}=await import('/js/outdoor-actions.js');
    const {DW}=await import('/js/dwell.js');
    const {SITE}=await import('/js/crowdsites.js');
    const sys=Object.assign(Object.create(a.peds),{peds:[],crossers:[],cars:[],hulls:[],_useGrid:false,street:null,
      _benchers:new Map(),_lastHour:15});
    const near=[];
    sys.sites.near(146.7,-121.5,35,near);
    const q=near.filter(q=>q.kind===SITE.BENCH).sort((a,b)=>Math.hypot(a.x-146.7,a.z+121.5)-Math.hypot(b.x-146.7,b.z+121.5))
      .find(q=>{
        const dx=Math.sin(q.h),dz=Math.cos(q.h);
        return [-.42,.42].every(u=>benchApproach(sys,q.x+dx*2,q.z+dz*2,q,q.x+dx*.49+dz*u,q.z+dz*.49-dx*u));
      });
    if(!q)throw Error('Missing clear bench');
    const dx=Math.sin(q.h),dz=Math.cos(q.h), x=q.x+dx*2,z=q.z+dz*2;
    const r={p:[[x-10*dz,z+10*dx],[x+10*dz,z-10*dx]],_pedCum:[0,20]};
    const s={key:'fixture',steps:[{r,off:0,dir:1,base:0,len:20}],seed:11654723,rs:11654723,span:20,
      speed:1,lat:0,stops:[{kind:DW.BENCH,site:q}],cross:[],tight:[],seatRev:0,
      tl:{t:[0,10,26,36],k:[0,1,0,0],a:[0,10,10,20],d:[0,10,10,20],r:[-1,0,-1,-1],n:4,i:0}};
    let p=sys._attach(s,9);
    while(p.prop || !['m30','f30','m60','f60'].includes(p.arch)){
      if(s.seed>11654800)throw Error('Could not find a free hand');
      sys._drop(0);s.seed++;p=sys._attach(s,9);
    }
    const edits=new OutdoorActions();
    let t=9;
    window.fixture=(until,kind)=>{
      checkGPU();edits.dispose();p.outside=null;
      while(t<until-.0001){ t=Math.min(t+.05,until);sys._schedStep(p,.05,t); }
      if(kind){
        p.standPose();p.pose=1;
        p.outside={smoke:true,duration:20};p.pauseAge=kind==='puff'?3.45:2;p.pauseWeight=1;
        p.pauseVisit=0;
        while(probe.actionFor(p,15)!==(kind==='puff'?'smoke':kind)&&p.pauseVisit<500)p.pauseVisit++;
        if(p.pauseVisit>=500)throw Error('Missing activity '+kind);
        edits.update([p],p,15);
        const angle=p.heading+(kind==='wait' ? .61 : -1.23);
        return {x:p.x-2.28*Math.sin(angle),z:p.z-2.28*Math.cos(angle),y:p.gy+1.37,
          tx:p.x,tz:p.z,ty:p.gy+1.26,fov:26};
      }
      return {x:q.x+dx*3.65+dz*2.7,z:q.z+dz*3.65-dx*2.7,y:p.gy+1.45,
        tx:q.x+dx*.48,tz:q.z+dz*.48,ty:p.gy+.83,fov:32,pose:p.pose,sit:p.cit.state?.sitK};
    };
    window.cleanupFixture=()=>{edits.dispose();sys._drop(0);};
    return {bench:q,who:p.cit.avatar.id};
  });
  console.log('fixture',report.staged);
  for(const [t,name,kind] of [[10.5,'prichod'],[12.35,'sedani'],[16,'lavicka'],[23.58,'vstavani'],[27,'odchod'],
     [27,'telefon','phone'],[27,'cigareta','smoke'],[27,'kour','puff'],[27,'cekani','wait']]){
    const v=await page.evaluate(([t,k])=>fixture(t,k),[t,kind]);
    await snap('test-'+name,v);
  }
  await page.evaluate(()=>cleanupFixture());
  assert.deepEqual(report.photos.filter(f=>f.view.pose!=null).map(f=>f.view.pose),[0,2,2,2,0]);
  assert.equal(report.photos.find(f=>f.name==='test-lavicka').view.sit,1);
  await save();
  assert.deepEqual(errors,[]);
  assert.ok(report.photos.some(p=>p.name==='hriste'&&p.state.play?.field==='playground'));
} catch(e) {
  report.failure=e.message.split('\n')[0];
  throw e;
} finally {
  await save();
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
