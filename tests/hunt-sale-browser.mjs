// Offline guest. Seed a wild boar and its hit outside a mapped shop, then
// use E or the on-screen action (--touch) for pickup, entry and sale.
import { createServer } from 'vite';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const touch=process.argv.includes('--touch');
const errors=[];
let server,browser,page;
const wait=(fn,timeout=40000)=>page.waitForFunction(fn,null,{timeout});
const press=key=>touch && key==='KeyE' ? page.locator('.touch-actions [data-control="KeyE"]').tap() : page.keyboard.press(key);
const hint=()=>page.locator('#action-hint').textContent();
async function approach() {
  const reached=()=>wait(()=>probe.live() && probe.z< -2.54);
  if (!touch) {
    await page.keyboard.down('KeyW');
    try { await reached(); } finally { await page.keyboard.up('KeyW'); }
    return;
  }
  const pad=await page.locator('.touch-pad').boundingBox();
  const input=await page.context().newCDPSession(page);
  const finger={x:pad.x+pad.width*.5,y:pad.y+pad.height*.23};
  await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]});
  try { await reached(); }
  finally {
    await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await input.detach();
  }
}
try {
  server=await createServer({server:{host:'127.0.0.1',port:54859,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',hasTouch:touch,viewport:{width:1100,height:670}});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule|WGSL reader|shader error/i.test(m.text())) errors.push(m.text());});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || r.request().method()!=='GET') return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      season:'summer',weather:'clear',resScale:.8,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:1012,z:-390,h:0}}));
    const configure=GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure=function(opts) {
      configure.call(this,opts);
      if (this.canvas.id==='atc-webgpu') {
        window.saleDevice=opts.device;
        saleDevice.addEventListener('uncapturederror',e=>console.error('GPUValidation',e.error.message));
      }
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-mode.free:enabled,.atc-welcome:enabled').first().waitFor({timeout:80000});
  const free=page.locator('.atc-mode.free:enabled');
  if (await free.count()) {
    const dialog=await free.getAttribute('aria-haspopup')==='dialog';
    await free.click();
    if (dialog) {
      await page.locator('.atc-cities input').check();
      await page.getByRole('button',{name:'Pardubice',exact:true}).click();
    }
  } else {
    await page.locator('.atc-welcome:enabled').click();
    await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:180000});
  }
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    (document.querySelector('.welcome-film') || __atc.game.mode==='play'),200000);
  console.log('GPU',await page.evaluate(()=>{
    const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    if (!(device instanceof GPUDevice) || device!==window.saleDevice || __atc.graphicsApi!=='webgpu') throw Error('Inactive renderer');
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  }));
  if (await page.locator('.welcome-film').count()) await press('Escape');
  await wait(()=>__atc.game.mode==='play' && !document.querySelector('.welcome-film'));
  await page.evaluate(async()=>{
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {atButcher}=await import('/js/stores/butcher/street.js');
    const {world,player,interiors}=__atc;
    const p=window.probe={frames:0};
    p.shop=()=>[...interiors.butchers?.keys()||[]].find(u=>u.name==='Maso Francouz');
    p.ready=()=>p.shop() && world.ready(player.pos) && player.grounded;
    p.door=()=>atButcher(interiors,player)?.name==='Maso Francouz';
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.live=()=>__atc.graphicsApi==='webgpu' && p.backend?.device===saleDevice &&
      p.backend.canvas===document.getElementById('atc-webgpu') && p.backend.canvas.isConnected;
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      p.backend=this;
      p.visit=frame.scene.userData?.interiorVisit?.pickup?.group?.name;
      p.z=frame.camera.position.z;
      p.frames++;
      return draw.call(this,frame);
    };
  });
  await wait(()=>probe.live() && probe.frames>15 && probe.ready(),90000);
  console.log('Door',await page.evaluate(async()=>{
    const {unproject}=await import('/js/regions.js');
    const {world,player}=__atc,unit=probe.shop(),{door,nx,nz}=unit.e;
    // Close to the threshold, outside the boot interaction of parked cars.
    const x=door[0]+nx*.84,z=door[1]+nz*.84;
    Object.assign(player.pos,{x,z});
    Object.assign(player,{y:world.walkY(x,z),heading:Math.atan2(nx,nz),vy:0,speed:0,grounded:true});
    return {name:unit.name,door,...unproject(...door)};
  }));
  await wait(()=>probe.live() && probe.door() && /Vstoupit do řeznictví/.test(probe.hint()));
  console.log('Empty-handed',await hint());
  await press('KeyE');
  await wait(()=>probe.live() && probe.visit==='Butcher / Maso Francouz');
  assert.doesNotMatch(await hint(),/Prodat/);
  await press('Escape');
  await wait(()=>probe.live() && !probe.visit && probe.door());
  await page.evaluate(()=>{
    const {player,world}=__atc,herd=world.wildlife;
    const {nx,nz}=probe.shop().e,x=player.pos.x+nx*.57,z=player.pos.z+nz*.57;
    player.heading=Math.atan2(-nx,-nz);
    const boar=probe.boar=herd.add({id:'c854321',species:'boar',x,z,y:world.walkY(x,z),heading:player.heading,scale:1});
    herd.hit(boar,{x:0,z:0},120,'body');
  });
  await wait(()=>probe.live() && probe.boar.rest && probe.hint().includes('Vzít na ramena'));
  console.log('Pickup',await hint());
  await press('KeyE');
  await wait(()=>probe.live() && __atc.player.huntLoad && probe.hint().includes('Výkup zvěře'));
  const before=await page.evaluate(()=>({money:__atc.wallet.money(),earned:__atc.career.debug.progress.stats.earned}));
  await press('KeyE');
  await wait(()=>probe.live() && probe.visit==='Butcher / Maso Francouz');
  assert.doesNotMatch(await hint(),/Prodat/);
  await approach();
  console.log('Counter',await hint());
  assert.match(await hint(),/Prodat.*Prase divoké.*1\s100\sKč/);
  assert.equal(await page.evaluate(()=>__atc.wallet.money()),before.money);
  await press('KeyE');
  await wait(()=>probe.live() && probe.hint().includes('Vyplaceno'));
  console.log('Payment',await hint());
  await press('KeyE');
  await wait(()=>probe.live() && !probe.visit && probe.door());
  const after=await page.evaluate(()=>{
    const {wallet,career,player}=__atc;
    const money=wallet.money(),earned=career.debug.progress.stats.earned;
    const carried=!!player.huntLoad,removed=probe.boar.root.parent===null;
    if (!career.autosave('mission')) throw Error('Could not write guest checkpoint');
    const saved=career.debug.store.load().state;
    wallet.setMoney(0);
    if (!career.reloadLast()) throw Error('Could not restore guest checkpoint');
    return {money,earned,carried,removed,saved:saved.money,savedEarned:saved.stats.earned,restored:wallet.money()};
  });
  console.log({before,after});
  assert.equal(after.money,before.money+1100);
  assert.equal(after.earned,before.earned+1100);
  assert.ok(after.removed && !after.carried);
  assert.equal(after.saved,after.money);
  assert.equal(after.savedEarned,after.earned);
  assert.equal(after.restored,after.money);
  assert.deepEqual(errors,[]);
} catch (error) {
  if (page && !page.isClosed()) console.error(await page.evaluate(()=>({
    api:window.__atc?.graphicsApi,hint:window.probe?.hint(),visit:window.probe?.visit,z:window.probe?.z,
    pos:window.probe && __atc.player.pos,grounded:window.probe && __atc.player.grounded,
    loaded:!!window.probe && !!__atc.player.huntLoad,ui:document.body.innerText.slice(0,250),
  })).catch(()=>null));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
