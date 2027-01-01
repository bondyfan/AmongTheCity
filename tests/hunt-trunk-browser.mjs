// One local guest, one page. Run under atc-heavy with CAPTURE_DIR.
// Only placement and the initial fallen animal are fixtures. The game owns
// all input, poses, door motion, vehicle physics and custody of the catch.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const report={errors:[],shots:[]};
let page,browser,server;
const wait=(fn,arg,timeout=24000)=>page.waitForFunction(fn,arg,{timeout});
const press=k=>page.keyboard.press(k);
const hint=label=>wait(label=>probe.hint().includes(label),label);
async function settle() {
  const start=await page.evaluate(()=>[probe.frame,performance.now()]);
  await wait(([n,t])=>probe.frame>n+14 && performance.now()-t>420,start);
}
async function shot(name,close=true) {
  const frame=await page.evaluate(close=>{probe.check();probe.close=close;return probe.frame;},close);
  await wait(n=>probe.frame>n+3,frame);
  const data=await page.evaluate(()=>probe.state());
  assert.equal(data.api,'webgpu');
  report.shots.push({name,...data});
  console.log(name,JSON.stringify(data));
  await page.screenshot({path:join(dir,name+'.jpg'),quality:93,
    style:close?'#action-hint {visibility:hidden!important}':undefined});
  await page.evaluate(()=>{probe.close=false;});
}
async function drive() {
  await page.evaluate(()=>probe.place(-1.36,-.24));
  await settle();
  await press('e');
  await wait(()=>__atc.game.car===probe.car && !__atc.player.boarding && !__atc.player.doorAnim);
  if (await page.evaluate(()=>probe.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
  await wait(()=>probe.car.ignition==='running');
  await page.keyboard.down('w');
  try { await wait(()=>probe.metres()>8); }
  finally {await page.keyboard.up('w');}
  await page.keyboard.down('s');
  try {await wait(()=>Math.abs(probe.car.speed)<.08);}
  finally {await page.keyboard.up('s');}
  await press('e');
  await wait(()=>{
    const {game,player}=__atc;
    return !game.car && !player.inCar && !player.exiting && !player.doorAnim && player.grounded;
  });
  await page.evaluate(()=>probe.behind());
  await hint('Otevřít kufr');
}
async function sample(kind,species) {
  await page.evaluate(kind=>{
    const {vehicles,parked,fuel}=__atc;
    const p=probe;
    if(p.car) {
      const i=parked.indexOf(p.car);
      if(i>=0) parked.splice(i,1);
      vehicles.remove(p.car);
      p.animal=null;
    }
    p.car=vehicles.add(kind,92800,62087.1,Math.atan2(60,-6.11),kind==='bmw'?0x485c7c:0x9a2535);
    p.start=[p.car.x,p.car.z];
    p.car.unlocked=true;
    fuel.fill(p.car,Infinity);
    parked.push(p.car);
    p.behind();
  },kind);
  await hint('Otevřít kufr');
  await press('e');
  await hint('Zavřít kufr');
  await shot(kind+'-empty');
  await press('e');
  await hint('Otevřít kufr');
  await page.evaluate(species=>{
    const {player,world}=__atc;
    probe.place(-2.2,1.3);
    const {x,z}=player.pos;
    const a=world.wildlife.add({id:'trunk-'+species,species,x,y:player.y,z:z+.49,heading:Math.PI/2,scale:1});
    world.wildlife.down(a,{vx:0,vy:0,vz:0,spin:0});
    probe.animal=a;
  },species);
  await wait(()=>probe.animal.rest);
  await hint('Vzít');
  await press('e');
  await wait(()=>__atc.player.huntLoad?.plant===false);
  await settle();
  await page.evaluate(()=>probe.behind());
  await hint('Otevřít kufr');
  await press('e');
  await hint('Naložit');
  await press('e');
  await hint('Vyložit');
  await shot(kind+'-loaded');
  await shot(kind+'-play',false);
  await press('f');
  await hint('Otevřít kufr');
  assert.ok(await page.evaluate(()=>!probe.animal.root.visible && !probe.hinge()));
  await drive();
  await press('e');
  await hint('Vyložit');
  assert.ok(await page.evaluate(()=>probe.animal.root.visible &&
    probe.animal.root.parent===probe.car.mesh.userData.body && probe.metres()>2));
  await shot(kind+'-after-drive');
  await press('e');
  await wait(()=>__atc.player.huntLoad && probe.animal.root.parent===__atc.scene);
  await hint('Naložit');
  await press('f');
  await hint('Otevřít kufr');
  await page.evaluate(()=>probe.place(-2.65,1.4));
  await hint('Odložit');
  await press('e');
  await wait(()=>!__atc.player.huntLoad);
  await settle();
}
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  const error=s=>{if(report.errors.length<6) {report.errors.push(s);console.error(s);}};
  page.on('pageerror',e=>error(e.stack?.slice(0,550)));
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) error(m.text().slice(0,400));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:92774,z:62109,h:1.67}}));
    window.check=()=>{
      const device=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (window.__atc?.graphicsApi!=='webgpu' || !(device instanceof GPUDevice)) throw Error('Inactive WebGPU');
      return device;
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
  });
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:30000});
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,185000);
  report.device=await page.evaluate(()=>{
    const d=check();
    if (__atc.net) throw Error('Expected offline guest');
    return [__atc.graphicsApi,d.constructor.name,d.adapterInfo.vendor,d.adapterInfo.architecture];
  });
  console.log('Active GPU',report.device);
  await page.evaluate(async()=>{
    const device=check(), {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {player,world,camera,settings,traffic}=__atc;
    settings.traffic=0;
    traffic.resetTrips();
    const p=window.probe={frame:0,check};
    p.place=(across,back)=>{
      const c=p.car, cs=Math.cos(c.heading), sn=Math.sin(c.heading);
      const x=c.x+cs*across+sn*back,z=c.z-sn*across+cs*back;
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),heading:c.heading,vy:0,speed:0,grounded:true});
    };
    p.behind=()=>p.place(.47,p.car.len*.5+.97);
    p.metres=()=>Math.hypot(p.car.x-p.start[0],p.car.z-p.start[1]);
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.hinge=()=>p.car.mesh.getObjectByName('trunk-hinge');
    p.state=()=>({api:__atc.graphicsApi,label:p.hint(),metres:p.metres(),angle:p.hinge()?.rotation.x,
      kind:p.car.kind,speed:p.car.speed,player:player.pos,load:!!player.huntLoad,
      visible:p.animal?.root.visible,scale:p.animal?.root.scale.x});
    // Close-ups change only the test camera for the render pass. The play
    // screenshot uses the normal camera including the player.
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return render.call(this,frame);
      p.frame++;
      if(!p.close) return render.call(this,frame);
      const c=p.car, sign=Math.sin(c.heading), cos=Math.cos(c.heading);
      const pos=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      const back=c.len*.5+2.76;
      camera.position.set(c.x+cos*.65+sign*back,c.y+1.44,c.z-sign*.65+cos*back);
      camera.lookAt(c.x+sign*(back-3.1),c.y+(c.kind==='bmw'?.81:1.04),c.z+cos*(back-3.1));
      camera.fov=43;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      player.mesh.visible=false;
      try {return render.call(this,frame);}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
  });
  await wait(()=>probe.frame>5);
  await sample('octaviaCombi','roe');
  await sample('bmw','rabbit');
  assert.deepEqual(report.errors,[]);
  report.complete=true;
} catch(e) {
  report.failure=String(e);
  report.last=await page?.evaluate(()=>window.probe?.car ? probe.state() : document.body.innerText.slice(0,240)).catch(()=>null);
  console.error(report.last);
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await writeFile(join(dir,'trunks.json'),JSON.stringify(report,null,2));
}
