// One local offline game. Only the two test appointments have a scripted
// clock. The game's own pedestrian update, camera pass and bone upload run.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const cacheDir=await mkdtemp(join(tmpdir(),'atc-locomotion-'));
const errors=[];
let server, browser, page;
try {
  server=await createServer({configFile:false,root:process.cwd(),cacheDir,logLevel:'error',
    server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    resolve:{alias:{three:resolve('libs/three.module.js')}},worker:{format:'es'}});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:960,height:540}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,240));});
  page.on('console',m=>{if(/GPUValidation|Invalid ShaderModule|^WebGPU:/.test(m.text())) errors.push(m.text().slice(0,200));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.startsWith(url) && r.request().method()==='GET' && !/\/assets\/(music|radio|club-music)\//.test(u)) return r.continue();
    return r.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false,
      traffic:0,peds:45,police:0}));
    localStorage.setItem('atc-look','1-m01-m01');
    const live={name:'Local',choice:{mode:'single',freeroam:true,realistic:true,start:null}};
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:25,z:-122,heading:-Math.PI/2},carry:{devPlace:'Pardubice',live}}));
    window.deviceForGame=()=>document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  });
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' && deviceForGame() instanceof GPUDevice &&
    __atc.game.mode==='play' && __atc.world.ready(__atc.player.pos),null,{timeout:180000});
  const gpu=await page.evaluate(async()=>{
    const d=deviceForGame();
    if (__atc.graphicsApi!=='webgpu' || !(d instanceof GPUDevice) || __atc.net || d.adapterInfo.isFallbackAdapter)
      throw Error('Need local hardware WebGPU');
    await d.queue.onSubmittedWorkDone();
    return [__atc.graphicsApi,d.adapterInfo.vendor,d.adapterInfo.architecture];
  });
  console.log('Active device',gpu);
  const result=await page.evaluate(async capture=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {SceneDraws}=await import('/js/webgpu/scene.js');
    const {SLOT}=await import('/js/characters/skeletonmap.js');
    const {DW}=await import('/js/dwell.js');
    const {peds,camera}=__atc, device=deviceForGame();
    const render=WorldRenderer.prototype.render, upload=SceneDraws.prototype.pose, step=peds._schedStep;
    const frames=[], shots=[], people=[], others=new Set();
    const hz=30;
    for (let i=0;i<2;i++){
      const end=33+i*2.6, z=-121.4;
      const r={p:[[end-10,z,1,0,1],[end,z,1,0,1]],_pedCum:[0,10]};
      const steps=[{r,off:0,dir:1,base:0,len:10}];
      const s={key:'turn-'+i,steps,span:10,lat:0,cross:[],side:-1,pair:1,seed:0,speed:1.25,
        tl:{t:[0,8,9.3,17.3],k:[0,DW.TALK,0,0],a:[0,10,10,0],d:[0,10,10,20],r:[-1,-1,-1,-1],n:4,i:0}};
      if(!i) s.flow={span:10,steps,phase:0,pass:.32,speed:1.25,offset:0};
      for (let seed=i*70+1;seed<=i*70+70;seed++){
        s.seed=seed;
        const p=peds._attach(s,7);
        if (!p.prop && p.cit.avatar?.meta.hg && (i===0 || p.cit.avatar.sex!==people[0].cit.avatar.sex)){
          people.push(p);
          break;
        }
        peds._drop(peds.peds.indexOf(p));
      }
      if (people.length!==i+1) throw Error('HG street models missing');
    }
    let tick=0;
    peds._schedStep=function(p,dt,wt,...rest){
      if (people.includes(p)) {
        if (p===people[0]) tick++;
        return step.call(this,p,1/hz,7+tick/hz,...rest);
      }
      const result=step.call(this,p,dt,wt,...rest);
      if(p.steering && p.cit?.avatar) others.add(p.pid);
      return result;
    };
    const matrices=[];
    SceneDraws.prototype.pose=function(mesh,index,texture) {
      const offset=upload.call(this,mesh,index,texture);
      if (offset) for (let i=0;i<people.length;i++) {
        const c=people[i].cit;
        if (mesh!==c.parts?.cluster) continue;
        const values=[];
        for(const slot of [SLOT.head,SLOT.chest,SLOT.upperLegL,SLOT.footR]) {
          const b=(offset-1+c.avatar.rig.slotBone[slot])*16;
          values.push(...this.bones.slice(b,b+16));
        }
        if(values.length!==64 || !values.every(Number.isFinite)) throw Error('Invalid pose');
        matrices[i]=values;
      }
      return offset;
    };
    try {
      await new Promise((done,fail)=>{
        const timer=setTimeout(()=>fail(Error('No complete walk, tick '+tick)),120000);
        WorldRenderer.prototype.render=function(frame) {
          try {
            if (frame.camera!==camera) return render.call(this,frame);
            if(__atc.graphicsApi!=='webgpu' || this.device!==device || deviceForGame()!==device) throw Error('Device changed');
            camera.position.set(33.7,people[0].mesh.position.y+1.35,-127.6);
            camera.lookAt(33.7,people[0].mesh.position.y+.9,-121.4);
            camera.fov=30; camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
            matrices.length=0;
            const r=render.call(this,frame);
            if(tick>0 && frames.at(-1)?.tick!==tick) {
              const rows=people.map((p,i)=>({avatar:p.cit.avatar.id,x:p.x,z:p.z,v:p.speed,
                yaw:p.mesh.rotation.y,pose:p.pose,kind:p.cit.state?.kind,
                head:p.steering.head,chest:p.steering.chest,matrices:matrices[i]}));
              frames.push({tick,rows});
              if(capture && [18,30,44,68,85,119].includes(tick)) shots.push([tick,this.canvas.toDataURL('image/jpeg',.9)]);
              if(tick===105){
                // Sound directly behind the second walker. Only this call
                // reads the appointment clock of the scripted route.
                const p=people[1], prior=peds.clock;
                peds.clock=()=>7+tick/hz;
                try { peds.panic(p.x+.15,p.z,.25); }
                finally { peds.clock=prior; }
              }
            }
            if(tick>=123) { clearTimeout(timer); done(); }
            return r;
          } catch(e) {clearTimeout(timer); fail(e);}
        };
      });
      await device.queue.onSubmittedWorkDone();
      return {frames,others:others.size,shots};
    } finally {
      WorldRenderer.prototype.render=render;
      SceneDraws.prototype.pose=upload;
      peds._schedStep=step;
      for(const p of people) peds._drop(peds.peds.indexOf(p));
    }
  },!!process.env.CAPTURE_DIR);
  const {frames,shots,others}=result;
  if(process.env.CAPTURE_DIR) {
    const dir=process.env.CAPTURE_DIR;
    for(const [tick,data] of shots) await writeFile(join(dir,'turn-'+tick+'.jpg'),Buffer.from(data.split(',')[1],'base64'));
    await writeFile(join(dir,'turn.json'),JSON.stringify({gpu,others,frames}));
  }
  console.log('Other scheduled walkers',others,'recorded frames',frames.length);
  assert.ok(frames.length>90);
  for(const i of [0,1]){
    const rows=frames.map(f=>f.rows[i]);
    const uploaded=rows.filter(r=>r.matrices);
    const peak=Math.max(...rows.slice(1).map((r,j)=>Math.abs(r.yaw-rows[j].yaw)/(frames[j+1].tick-frames[j].tick)));
    const head=Math.max(...rows.map(r=>Math.abs(r.head))), chest=Math.max(...rows.map(r=>Math.abs(r.chest)));
    console.log({avatar:rows[0].avatar,uploads:uploaded.length,peak,head,chest,finalSpeed:rows.at(-1).v});
    assert.ok(uploaded.length>60 && uploaded.some(r=>Math.abs(r.chest)>.1));
    assert.ok(peak<7/30+.00001 && head>chest && chest>.14);
    assert.ok(rows.at(-1).v>1 && rows.at(-1).kind==='move');
    assert.ok(Math.abs(rows.at(-1).yaw-rows[0].yaw)>2.9);
    if (i===1) {
      assert.ok(rows.filter(r=>r.kind==='idle' && r.pose===1 && !r.v).length>20);
      assert.ok(rows.slice(1).every((r,j)=>r.yaw<=rows[j].yaw+.0001));
      const panic=frames.filter(f=>f.tick>=105).map(f=>f.rows[i]);
      assert.ok(panic[0].v<1.5 && panic.at(-1).v>5 && panic.some(r=>r.v>5 && r.matrices));
      for(let j=1;j<panic.length;j++) {
        assert.ok(panic[j].x<panic[j-1].x && panic[j].v-panic[j-1].v<=.5001);
      }
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await rm(cacheDir,{recursive:true,force:true});
}
