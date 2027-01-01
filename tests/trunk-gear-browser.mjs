// One offline guest. Use atc-heavy, CAPTURE_DIR and optionally --touch.
// The fixture places an unlocked vehicle and player on the same road as
// hunt-trunk-browser. The game makes the draw and handles every interaction.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

const dir=process.env.CAPTURE_DIR, touch=process.argv.includes('--touch');
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let page,server,browser;
const report={touch,checks:[],errors:[]};
const wait=(fn,arg,timeout=24000)=>page.waitForFunction(fn,arg,{timeout});
const hint=s=>wait(s=>probe.hint().includes(s),s);
const use=()=>touch?page.locator('[data-control=KeyE]').tap():page.keyboard.press('e');
const close=()=>touch?page.locator('#action-hint button').filter({hasText:'Zavřít'}).tap():page.keyboard.press('f');

async function shot(name, zoom=false) {
  const frame=await page.evaluate(z=>{probe.check(); probe.zoom=z; return probe.frames;},zoom);
  await wait(n=>probe.frames>n+4,frame);
  const check=await page.evaluate(()=>probe.state());
  report.checks.push({name,...check});
  console.log(name,check);
  await page.screenshot({path:join(dir,name+'.jpg'),quality:92,style:zoom?'#hud {visibility:hidden!important}':undefined});
  await page.evaluate(()=>{probe.zoom=false;});
}

async function start(url) {
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:45000});
  console.log('Continuing local guest save');
  await wait(()=>{
    const fatal=[...document.querySelectorAll('body > div')].find(e=>e.textContent.startsWith('⚠ '));
    if(fatal) throw Error(fatal.textContent);
    return window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
      __atc.game.mode==='play';
  },null,185000);
  report.gpu=await page.evaluate(async()=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice)) throw Error('Inactive WebGPU');
      if (__atc.net) throw Error('Expected offline guest');
      return device;
    }
    const device=check();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {kitInCar}=await import('/js/hunting/trunk-gear.js');
    const kits=await import('/js/stores/tie-downs.js');
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const {world,settings,camera,player,traffic,vehicles,parked}=__atc;
    settings.traffic=0;
    traffic.resetTrips();
    const p=window.probe={frames:0,check,kits,bag:world.stores.bag};
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.mesh=()=>p.car?.mesh.getObjectByName('trunk-tie-down-kit');
    p.count=()=>kits.strapCount(p.bag);
    p.state=()=>({api:__atc.graphicsApi,kind:p.car?.kind,slot:p.car?.parkIdx,hint:p.hint(),count:p.count(),cash:__atc.wallet.money(),
      kit:!!p.mesh()?.visible,location:p.mesh()?.position.toArray(),hands:!!player.huntLoad});
    p.place=(across,back)=>{
      const {x,z,heading:h}=p.car,c=Math.cos(h),s=Math.sin(h);
      Object.assign(player.pos,{x:x+c*across+s*back,z:z-s*across+c*back});
      Object.assign(player,{y:world.walkY(player.pos.x,player.pos.z),heading:h,vy:0,speed:0,grounded:true});
    };
    p.behind=()=>p.place(-.31,p.car.len*.5+1.05);
    p.spawn=({kind,found=true,locked=false})=>{
      if(p.car) {
        const i=parked.indexOf(p.car);
        if(i>=0) parked.splice(i,1);
        vehicles.remove(p.car);
      }
      const c=p.car=vehicles.add(kind,92800,62087.1,Math.atan2(60,-6.11),0x226089);
      c.unlocked=!locked;
      if(locked) c._lockDraw=.99;
      c.parkIdx=40000;
      while(!!kitInCar(c)!==found && c.parkIdx<41000) c.parkIdx++;
      if(!!kitInCar(c)!==found) throw Error('No matching vehicle');
      parked.push(c);
      p.behind();
    };
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return render.call(this,frame);
      p.frames++;
      if(!p.zoom || !p.mesh()) return render.call(this,frame);
      const c=p.car, pos=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      const aim=p.mesh().getWorldPosition(pos.clone());
      const angle=Math.sin(c.heading),cos=Math.cos(c.heading);
      camera.position.set(aim.x+angle*1.12+cos*.29,aim.y+.63,aim.z+cos*1.12-angle*.29);
      aim.y+=.077;
      camera.lookAt(aim);
      camera.fov=35;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      player.mesh.visible=false;
      try {return render.call(this,frame);}
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor,device.adapterInfo.architecture];
  });
  console.log('Active GPU',report.gpu);
  await wait(()=>probe.frames>5);
  if(!report.parked) report.parked=await page.evaluate(async()=>{
    const {kitInCar}=await import('/js/hunting/trunk-gear.js');
    const {isLocked}=await import('/js/carlocks.js');
    const {parked,player}=__atc;
    const dist=c=>Math.hypot(c.x-player.pos.x,c.z-player.pos.z);
    const matches=parked.filter(c=>kitInCar(c) && !isLocked({...c}));
    return {checked:parked.length,available:matches.length,
      closest:matches.sort((a,b)=>dist(a)-dist(b)).slice(0,3).map(c=>({
        kind:c.kind,id:kitInCar(c),x:c.x,z:c.z,distance:Math.round(dist(c)),
      }))};
  });
}

async function spawn(kind,found=true,locked=false) {
  const frame=await page.evaluate(args=>{probe.spawn(args);return probe.frames;},{kind,found,locked});
  await wait(n=>probe.frames>n+6,frame);
  await hint('Otevřít');
}

async function stag() {
  await page.evaluate(()=>{
    const {player,world}=__atc;
    probe.place(-2.2,1.3);
    const {x,z}=player.pos;
    const a=world.wildlife.add({id:'gear-stag',species:'stag',x,y:player.y,z:z+.49,heading:Math.PI/2,scale:1});
    world.wildlife.down(a,{vx:0,vy:0,vz:0,spin:0});
    probe.animal=a;
  });
  await wait(()=>probe.animal.rest);
  await hint('Vzít');
  await use();
  await wait(()=>__atc.player.huntLoad?.plant===false);
  const frame=await page.evaluate(()=>{probe.place(-1.59,.78);return probe.frames;});
  await wait(n=>probe.frames>n+18,frame);
  await hint('Položit na střechu');
  await use();
  await hint('Upnout');
  assert.equal(await page.evaluate(()=>probe.count()===2 && !probe.car.mesh.getObjectByName('cargo-tie-downs')),true);
  await use();
  await hint('Uvolnit popruhy');
  assert.equal(await page.evaluate(()=>probe.count()===1 && !!probe.car.mesh.getObjectByName('cargo-tie-downs')),true);
  await shot('secured');
  await inspect(1,'bag-secured');
  await use();
  await hint('Upnout');
  assert.equal(await page.evaluate(()=>probe.count()===2 && !probe.car.mesh.getObjectByName('cargo-tie-downs')),true);
  report.checks.push({name:'released',...await page.evaluate(()=>probe.state())});
  await page.keyboard.press('f');
  await wait(()=>!!__atc.player.huntLoad);
  const release=await page.evaluate(()=>{probe.place(0,6);return [probe.frames,performance.now()];});
  await hint('Odložit');
  // Carry has a recovery interval after the load returns to the shoulder.
  await wait(([n,start])=>probe.frames>n+18 && performance.now()-start>600,release);
  await use();
  await wait(()=>!__atc.player.huntLoad);
}
async function inspect(n,name) {
  if (touch) {
    await page.locator('[data-control=more]').tap();
    await page.getByRole('button',{name:'Taška',exact:true}).tap();
  } else await page.keyboard.press('i');
  const panel=page.locator('.atc-pn-back.atc-open .atc-pn-body');
  await panel.waitFor({state:'visible'});
  const text=await panel.innerText();
  assert.ok(text.includes('Sada upínacích popruhů '+n+'×'),text);
  assert.match(text,/Výbava/);
  assert.doesNotMatch(text,/Sníst|Vypít/);
  await shot(name);
  if(touch) await page.locator('.atc-pn-back.atc-open [aria-label="Zavřít"]').tap();
  else await page.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
}

try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,viewport:touch?{width:932,height:430}:{width:1280,height:720}});
  const error=s=>{if(report.errors.length<6) {report.errors.push(s);console.error(s);}};
  page.on('pageerror',e=>error(e.stack?.slice(0,490)));
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) error(m.text().slice(0,400));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify({
      graphicsApi:'webgpu',preset:'medium',v:2,season:'summer',weather:'clear',resScale:1,
      volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    if(!localStorage.getItem('atc-save-free')) localStorage.setItem('atc-save-free',JSON.stringify({
      v:3,money:2500,played:130,savedAt:10,pos:{x:92774,z:62109,h:1.67}}));
  });
  await start(url);
  assert.equal(await page.evaluate(()=>probe.kits.buyStrap(probe.bag,__atc.wallet)),true);
  await spawn('octaviaCombi',true,true);
  await use();
  await hint('zamčený');
  assert.equal(await page.evaluate(()=>!!probe.mesh()),false);
  await page.evaluate(()=>{probe.car.unlocked=true;});
  await hint('Otevřít');
  await use();
  await hint('Vzít popruhy');
  await shot('octavia',true);
  await shot('pickup');
  if(touch) {
    await close();
    await hint('Otevřít');
    await use();
    await hint('Vzít popruhy');
    assert.equal(await page.evaluate(()=>probe.count()===1 && !!probe.mesh()),true);
  }
  await use();
  await wait(()=>probe.count()===2 && !probe.mesh());
  await inspect(2,'bag');
  await hint('Zavřít');
  await use();
  await hint('Otevřít');
  await use();
  await hint('Zavřít');
  assert.equal(await page.evaluate(()=>!!probe.mesh()),false);
  await use();
  await hint('Otevřít');
  if(!touch) {
    // Simulate a normal checkpoint in the guest slot. This stores the
    // player's position and wallet. The bag has already saved the pickup.
    const saved=await page.evaluate(async()=>{
      const {autosave}=await import('/js/career.js');
      if(!autosave('mission')) throw Error('Guest checkpoint failed');
      return {cash:__atc.wallet.money(),x:__atc.player.pos.x,z:__atc.player.pos.z};
    });
    await start(url);
    const resumed=await page.evaluate(()=>({cash:__atc.wallet.money(),x:__atc.player.pos.x,z:__atc.player.pos.z}));
    report.checkpoint={saved,resumed};
    assert.equal(resumed.cash,saved.cash);
    assert.ok(Math.hypot(resumed.x-saved.x,resumed.z-saved.z)<2,JSON.stringify(report.checkpoint));
    await spawn('octaviaCombi');
    await use();
    await hint('Zavřít');
    await shot('restored');
    assert.equal(await page.evaluate(()=>!!probe.mesh()),false);
    await inspect(2,'bag-restored');
    await use();
    await hint('Otevřít');
    await stag();
    await spawn('octavia',false);
    for(let i=0;i<2;i++) {
      await use();
      await hint('Zavřít');
      assert.equal(await page.evaluate(()=>!!probe.mesh()),false);
      await use();
      await hint('Otevřít');
    }
    await spawn('van');
    await use();
    await hint('Vzít popruhy');
    await shot('van',true);
    await close();
    await hint('Otevřít');
    await spawn('ranger');
    await use();
    await hint('Vzít popruhy');
    await shot('ranger',true);
    await page.evaluate(()=>{for(let i=0;i<97;i++) if(!probe.kits.returnStrap(probe.bag)) throw Error('stack');});
    await hint('taška plná');
    await use();
    await hint('zůstaly');
    assert.equal(await page.evaluate(()=>probe.count()===99 && !!probe.mesh()),true);
    await shot('full');
    await hint('Zavřít');
    await close();
    await hint('Otevřít');
    assert.ok(await page.evaluate(()=>probe.kits.takeStrap(probe.bag)));
    await use();
    await hint('Vzít popruhy');
    await use();
    await wait(()=>probe.count()===99 && !probe.mesh());
    report.checks.push({name:'after-space-freed',...await page.evaluate(()=>probe.state())});
  }
  assert.deepEqual(report.errors,[]);
  report.complete=true;
} catch(e) {
  report.failure=String(e);
  report.last=await page?.evaluate(()=>window.probe?.car ? probe.state() : document.body.innerText.slice(0,290)).catch(()=>null);
  console.error(report.last);
  if (await page?.evaluate(()=>!!window.probe?.check()).catch(()=>false)) {
    await page.screenshot({path:join(dir,'failure.jpg'),quality:80,timeout:5000}).catch(()=>{});
  }
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2));
}
