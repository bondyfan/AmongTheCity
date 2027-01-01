// Run through atc-heavy with PLAYWRIGHT_MODULE and CAPTURE_DIR.
// One real game. Repeat a straight walk at the station with the same people,
// pavement and timing on both runs. Only the test party has a scripted clock.
import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir = process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy and supply CAPTURE_DIR');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
mkdirSync(dir, {recursive:true});
let browser, server, page;
try {
  server = await createServer({server:{host:'127.0.0.1',port:54271,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:960,height:540}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/^WebGPU:|GPUValidation|shader error/.test(m.text())) errors.push(m.text().slice(0,200));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url)&&r.request().method()==='GET'?r.continue():r.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',mouseLook:false,
      resScale:1,volume:0,season:'summer',weather:'clear',chatter:false,chatVoice:false,v:2}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    window.checkGPU=()=>{
      const c=document.querySelector('#atc-webgpu');
      if (__atc.graphicsApi!=='webgpu'|| !c?.width || !c.getContext('webgpu')?.getConfiguration()?.device)
        throw Error('No active WebGPU');
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  page.setDefaultTimeout(110000);
  await page.locator('.atc-welcome:enabled').waitFor();
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.60);
    clock.overrideSky(.60);
  });
  await page.locator('.atc-welcome').click();
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu'&&__atc.game.mode==='play'&&
    !document.querySelector('#enter-overlay')&&document.querySelector('#atc-webgpu')?.width,null,{timeout:210000});
  await page.evaluate(()=>checkGPU());
  console.log('WebGPU active');
  if (await page.evaluate(()=>__atc.career.welcome()?.phase==='film')) {
    await page.waitForSelector('.welcome-film');
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(()=>!document.querySelector('.welcome-film')&&__atc.peds?.peds.some(p=>p.cit.avatar&&p.speed>0));
  const result = await page.evaluate(async()=>{
    checkGPU();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {SceneDraws}=await import('/js/webgpu/scene.js');
    const {WalkerBatches}=await import('/js/pedestrian-batches.js');
    const {SLOT}=await import('/js/characters/skeletonmap.js');
    const a=__atc, camera=a.camera;
    const sys=Object.assign(Object.create(a.peds),{peds:[],batches:new WalkerBatches(a.scene),cars:[],
      crossers:[],hulls:[],playerCar:null,_useGrid:false,street:null});
    const rows=[],shots=[],render=WorldRenderer.prototype.render,pose=SceneDraws.prototype.pose;
    let group, step=-12, section=0, measured;
    const spec=[[-2004359653,1.26], [11654723,1.35], [821356021,1.46]];
    function spawn(){
      sys.batches.dispose();
      sys.batches=new WalkerBatches(a.scene);
      while(sys.peds.length)sys._drop(0);
      group=spec.map(([seed,speed],i)=>{
        const z=-121.4+i*.1, span=55;
        const r={p:[[47,z,-1,0,1],[-8,z,-1,0,1]],_pedCum:[0,span]};
        const flow={span,steps:[{r}],phase:12-i*1.52,speed,offset:0,pass:.25};
        return sys._attach({flow,span,steps:flow.steps,speed,seed,cross:[],lat:0},0);
      });
    }
    // Read the actual matrix sent to the GPU, after joint resolution,
    // instance selection and conversion of the three packed matrix rows.
    SceneDraws.prototype.pose=function(o,i,t){
      const offset=pose.call(this,o,i,t);
      if (!offset || !group) return offset;
      const p=group[0], av=p.cit.avatar;
      if (p.cit.compact ? o!==sys.batches.batches.values().next().value||i!==0 : o!==p.cit.parts.cluster) return offset;
      const points=[];
      for (const slot of [SLOT.footL,SLOT.footR,SLOT.handL,SLOT.hips,SLOT.head]) {
        const bone=av.rig.slotBone[slot], b=(offset-1+bone)*16;
        const v=av.rig.worldP, j=bone*3, m=this.bones;
        for(let k=b;k<b+3;k++)points.push(m[k]*v[j]+m[k+4]*v[j+1]+m[k+8]*v[j+2]+m[k+12]);
      }
      measured=points;
      return offset;
    };
    return await new Promise((resolve,reject)=>{
      WorldRenderer.prototype.render=function(frame){
        try {
          checkGPU();
          if (step===-12)spawn();
          const fps=section===2?30:60, t=(step+13)/fps, compact=section===1;
          // Real schedule advances uniformly, frame time measured earlier in
          // tick oscillates by 2 ms at 60 Hz. No change to the main game clock.
          const dt=(1+(step%2===0?.12:-.12))/fps;
          sys.batches.begin();
          for(const p of group){
            sys._schedStep(p,dt,t);
            const focus=section===2?22+10*Math.cos(t*2.7):compact?30:4;
            sys.batches.draw(p,p.x+focus,p.z,null);
          }
          sys.batches.end();
          const x=35.3-1.3*t, viewX=section===2?x+4.5-3*t:35.0;
          camera.position.set(viewX,222.04,-127.6);
          camera.lookAt(section===2?x:35.0,221.75,-121.4);
          camera.fov=30;
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld(true);
          measured=null;
          const start=performance.now(), r=render.call(this,frame),end=performance.now();
          if (step>=0) {
            rows.push({section,step,t,ms:end-start,at:end,points:measured,
              peds:group.map(p=>({id:p.pid,av:p.cit.avatar.id,x:p.x,y:p.mesh.position.y,z:p.z,h:p.heading,
                v:p.speed,poseV:(p.cit.state??p.cit).poseV,phase:p.cit.phase??p.cit.state.phase,compact:!!p.cit.compact}))});
            shots.push([section,step,this.canvas.toDataURL('image/jpeg',.91)]);
          }
          if (++step===fps*2) {step=-12;section++;}
          if(section===3){
            WorldRenderer.prototype.render=render;
            SceneDraws.prototype.pose=pose;
            sys.batches.dispose();
            while (sys.peds.length) sys._drop(0);
            resolve({api:a.graphicsApi,rows,shots});
          }
          return r;
        } catch(e) { WorldRenderer.prototype.render=render;reject(e); }
      };
    });
  });
  for (const [section,step,data] of result.shots)
    writeFileSync(join(dir,section+'-'+String(step).padStart(3,'0')+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
  delete result.shots;
  writeFileSync(join(dir,'poses.json'),JSON.stringify({...result,errors}));
  assert.equal(result.api,'webgpu');
  console.log('Frames',result.rows.length,'with pose',result.rows.filter(r=>r.points).length,errors.slice(0,3));
  assert.ok(result.rows.every(r=>r.points?.every(Number.isFinite)));
  for (const [i,row] of result.rows.entries()) if (row.step) {
    const last=result.rows[i-1];
    assert.notDeepEqual(row.points,last.points);
    for (const [j,p] of row.peds.entries()) {
      assert.equal(p.id,last.peds[j].id);
      assert.ok(Math.abs(p.poseV-last.peds[j].poseV)<.001);
      assert.ok((p.phase-last.peds[j].phase+1)%1<.08);
    }
  }
  // Return control to the game. Check the first steps after getting out
  // of the nearby vehicle, without changing its driver or the player's pose.
  await page.waitForFunction(()=>__atc.career.welcome()?.phase==='explore' && !document.body.classList.contains('story-cinema') &&
    __atc.parked.some(c=>c.parkOrigin==='loan'&&Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<3.4));
  await page.keyboard.press('e');
  await page.waitForFunction(()=>__atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim,null,{timeout:25000});
  await page.keyboard.press('e');
  await page.waitForFunction(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim,null,{timeout:25000});
  const first = await page.evaluate(()=>{
    checkGPU();
    const p=__atc.player;
    return {avatar:p._cit.avatar.id,walkT:p.walkT,phase:p._cit.state.phase,frame:p._cit.state.frame};
  });
  await page.keyboard.down('s');
  try {
    await page.waitForFunction(f=>{
      const p=__atc.player;
      return p.walkT>f.walkT+.3 && p._cit.state.frame>f.frame && p._cit.state.kind==='move';
    },first,{timeout:5000});
  } finally { await page.keyboard.up('s'); }
  const walked = await page.evaluate(()=>{
    checkGPU();
    const p=__atc.player;
    return {avatar:p._cit.avatar.id,walkT:p.walkT,phase:p._cit.state.phase,frame:p._cit.state.frame,
      visible:p.mesh.visible && p._cit.parts.cluster.visible && p._cit.parts.cluster.skeleton.boneMatrices.every(Number.isFinite)};
  });
  console.log('Exit',first,walked);
  assert.equal(first.avatar,walked.avatar);
  assert.notEqual(first.phase,walked.phase);
  assert.ok(walked.visible);
  writeFileSync(join(dir,'exit.json'),JSON.stringify({first,walked}));
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close();
  await server?.close();
}
