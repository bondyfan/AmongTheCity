// One local WebGPU guest, no remote traffic. Run with atc-heavy, CAPTURE_DIR,
// PLAYWRIGHT_MODULE and optionally --walk. Camera poses use the mapped corner,
// independent of the current door, so before and after frames coincide.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';

const dir = process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy with CAPTURE_DIR');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server, browser, page;
const report = { shots: {}, walk: [], errors: [] };
const wait = (fn, arg, timeout=30000) => page.waitForFunction(fn, arg, { timeout });
const shots = {
  parkoviste: [-14, 24, 2.45, 6, 0, 3.2, 48],
  vchod: [5.4, 10.4, 1.65, 6.8, 0, 2.5, 58],
  roh: [-24, -2, 2.25, -4, -11, 3.1, 53],
  uvnitr: [5.6, -8, 1.72, 4.9, -18.4, 1.65, 63],
  pekarna: [1, -13.1, 1.65, -4, -18.1, 1.67, 58],
  akce: [8.6, -12.9, 1.72, 8.6, -19.5, 1.25, 62],
  pokladny: [11, -13, 1.73, 16, -9.1, 1.44, 60],
  pylon: [-31, 44, 2.4, 0, 26, 4, 46],
  prehled: [-48, 55, 51, 5, -2, 0, 53],
  prijezd: [-47, 7.4, 1.77, -1, 0, 2.4, 49],
  nabidka: [8.52,-12.1,1.66,8.48,-18,1.98,57],
  samoobsluha: [9.58,-12.86,1.65,8.3,-8.32,1.81,63],
  pasy: [4.6, -13, 1.7, -1.5, -9, 1.49, 62],
  noc: [-14, 24, 2.45, 6, 0, 3.2, 48],
};

async function capture(name, pose) {
  const count = await page.evaluate(({name, pose}) => {
    const p = window.lidl;
    p.check();
    p.time(name==='noc' ? .95 : .49);
    p.view = pose;
    return p.frames;
  }, {name, pose});
  await wait(n => lidl.frames > n+7, count);
  report.shots[name] = await page.evaluate(() => (lidl.check(), lidl.pose));
  await page.screenshot({path:join(dir,name+'.jpg'), quality:92,
    style:'body > :not(#atc-webgpu):not(:has(#atc-webgpu)) {visibility:hidden!important}'});
  console.log('Shot',name);
}

async function tour() {
  const move = async (target) => {
    await page.evaluate(t => { lidl.target=t; },target);
    await wait(()=>!lidl.target);
    const status = await page.evaluate(()=>lidl.state());
    console.log('Walk',status);
    report.walk.push(status);
    return status;
  };
  const path = await page.evaluate(() => {
    const {rec:p}=lidl, {room, lane, selfs, crossA, points}=p.full.layout;
    const bakery=points.find(q=>q.cat==='bakery');
    const self=selfs[0];
    const gate=room.at(crossA,lane.c);
    const aisle=room.at(crossA,bakery.b);
    return { outside:p.site.dw(0,3.8), inside:p.site.dw(0,-2.1), gate, aisle,
      shelf:[bakery.x,bakery.z], lane:room.at(crossA,self.b), till:[self.x,self.z] };
  });
  await move(path.outside);
  const result = await move(path.inside);
  assert.ok(result.inside && result.door > .5);
  for (const t of [path.gate,path.aisle,path.shelf]) await move(t);
  await page.keyboard.press('e');
  await page.getByRole('button',{name:'Vzít',exact:true}).first().click({timeout:5000});
  await page.keyboard.press('Escape');
  await wait(()=>!lidl.shop.panel.isOpen && lidl.shop.cart.count()===1);
  report.purchase=await page.evaluate(()=>({product:lidl.shop.cart.list()[0],cost:lidl.shop.cart.total(),
    before:lidl.shop.d.wallet.money()}));
  for (const t of [path.aisle,path.lane,path.till]) await move(t);
  await page.keyboard.press('e');
  await page.getByRole('button',{name:/^(Zaplatit|Převzít)$/}).click({timeout:6000});
  await wait(()=>!lidl.shop.panel.isOpen && lidl.shop.cart.empty && lidl.shop.bag.count()===1);
  report.purchase.after=await page.evaluate(()=>lidl.shop.d.wallet.money());
  assert.ok(Math.abs(report.purchase.before-report.purchase.after-report.purchase.cost)<.01);
  await page.evaluate(()=>lidl.time(.95));
  await wait(()=>!lidl.rec.open && lidl.rec.doorK<.01);
  for (const t of [path.lane,path.gate,path.inside]) await move(t);
  const end = await move(path.outside);
  assert.ok(!end.inside && end.bag===1);
  report.exitAfterClosing=true;
}

try {
  await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:810}});
  page.on('pageerror',e=>{ console.error(e.message);report.errors.push(e.message); });
  page.on('console',m=>{ if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader|could not be built/.test(m.text())){
    console.error(m.text()); report.errors.push(m.text().slice(0,300)); } });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(({x,z})=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Test Dubina',realistic:true,initial:false},pos:{x,z,h:.74}}));
  },FINISH);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:45000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,160000);
  report.api=await page.evaluate(async () => {
    const check=()=>{
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Need offline WebGPU');
      return device;
    };
    const device=check();
    const clock=await import('/js/worldclock.js');
    const p=window.lidl={frames:0,check,time:t=>{clock.overrideTod(t);clock.overrideSky(t);}};
    p.time(.49);
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  });
  console.log('Active',report.api);
  await wait(()=>__atc.world.stores?.list.find(r=>r.key===639805038)?.full?.shop);
  report.site=await page.evaluate(async()=>{
    const {world,player,camera}=__atc;
    const p=lidl, shop=p.shop=world.stores, rec=p.rec=shop.list.find(r=>r.key===639805038);
    const device=p.check(),{WorldRenderer}=await import('/js/webgpu/renderer.js');
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return render.call(this,frame);
      p.frames++;
      if(!p.view) return render.call(this,frame);
      const pos=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      const [a,b,y,c,d,h,angle]=p.view;
      const point=(u,v,t)=>pos.clone().set(3454.8+.73795973*u+.67484475*v,rec.base+rec.site.floor+t,-1409.1-.67484475*u+.73795973*v);
      camera.position.copy(point(a,b,y)); camera.lookAt(point(c,d,h)); camera.fov=angle;
      camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      p.pose=[...camera.position.toArray(),...camera.quaternion.toArray(),angle];
      player.mesh.visible=false;
      try {return render.call(this,frame);}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
    const update=player.update;
    player.update=function(dt,args) {
      if(!p.target) return update.call(this,dt,args);
      const dx=p.target[0]-this.pos.x,dz=p.target[1]-this.pos.z,d=Math.hypot(dx,dz);
      if(d<.15){p.target=null;return update.call(this,dt,args);}
      // Steer only. The game integrates speed, capsule, steps, doors and inventory.
      return update.call(this,dt,{...args,camYaw:Math.atan2(-dx,-dz),
        input:{keys:new Set(),moveZ:-Math.min(1,d*1.6),moveX:0}});
    };
    p.state=()=>({x:player.pos.x,z:player.pos.z,inside:shop.at(player.pos.x,player.pos.z)===rec,
      door:rec.doorK,hint:shop.hint(),cart:shop.cart.count(),bag:shop.bag.count(),money:shop.d.wallet.money()});
    const {site:s}=rec;
    return {key:rec.key,base:rec.base,floor:s.floor,door:s.door,start:p.state(),bay:s.spots.bay};
  });
  console.log(report.site);
  await wait(()=>lidl.frames>24 && lidl.rec.open);
  for(const [name,pose] of Object.entries(shots)) if (name!=='noc') await capture(name,pose);
  if(process.argv.includes('--walk')) {
    await page.evaluate(()=>{lidl.view=null;});
    await tour();
  }
  await capture('noc',shots.noc);
  await wait(()=>!lidl.rec.open && lidl.rec.doorK<.01);
  report.closed=true;
  assert.deepEqual(report.errors,[]);
} catch(e) {
  console.error(await page?.evaluate(()=>window.lidl?.state ? [lidl.state(),lidl.target] : document.body.innerText.slice(-450)).catch(()=>null));
  throw e;
} finally {
  await browser?.close();
  await server?.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
}
