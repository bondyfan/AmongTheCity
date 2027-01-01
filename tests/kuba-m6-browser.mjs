// One temporary guest. Inject the mission-selection handle into the dev
// server only. Drive the route by fixture, use real E input for the doors,
// the hiding sequence and the return to the driver's seat.
import {createServer} from 'vite';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {HIDEOUT as start} from '../js/welcome/story/m5/site.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir=process.env.CAPTURE_DIR;
let server,browser,page;
const errors=[];
const wait=(fn,arg,timeout=40000)=>page.waitForFunction(fn,arg,{timeout});
const act=()=>page.keyboard.press('e');
const check=()=>page.evaluate(()=>{
  const device=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
  if(window.__atc?.graphicsApi!=='webgpu' || !(device instanceof GPUDevice)) throw Error('WebGPU inactive');
  return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
});
async function shot(name) {
  await check();
  console.log(name,await page.evaluate(()=>[m6card()?.hint,__atc.player.pos]));
  if(dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:80,timeout:12000});
}
try {
  if(dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error',
    plugins:[{name:'m6-controls',transform(code,id) {
      if(id.endsWith('/js/main.js')) return code+'\nwindow.m6card=()=>welcome?.campaign()?.continuation;window.m6step=dt=>welcome.update(dt);';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1184,height:666}});
  const error=s=>{if(errors.length<8){errors.push(s);console.log('Error',s);}};
  page.on('pageerror',e=>error(e.stack?.slice(0,600)));
  page.on('console',m=>{if(/GPUValidationError|Invalid ShaderModule|\[welcome\] mission/.test(m.text())) error(m.text().slice(0,500));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(!u.startsWith(url)||r.request().method()!=='GET'||/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(start=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:.45,mouseLook:false,chatter:false,chatVoice:true}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      pos:{x:start.x-2.9,z:start.z-1.6,h:start.h},look:'1-m06-m06',
      freeCharacter:{name:'Marek Test',initial:true},welcome:{v:1,revision:'six',phase:'life',
        kuba:{outcome:'delivered',paid:true},next:{won:true,completed:true,story:{through:5}}}}));
  },start);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:110000});
  await page.locator('.atc-welcome:enabled').click({timeout:110000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  const profile=page.getByRole('button',{name:'Marek Test',exact:true});
  if (await profile.isVisible()) await profile.click();
  await page.locator('.fp-go:visible').or(page.getByRole('button',{name:'Pokračovat, kde jsem skončil'})).first().click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcomeReady() && __atc.player.grounded,null,180000);
  console.log('GPU',await check());
  assert.equal(await page.evaluate(async()=>{
    if(__atc.net) throw Error('Offline guest expected');
    window.r=await import('/js/welcome/story/m6/route.js');
    window.parkAt=(p)=>{
      const {world,player}=__atc;
      Object.assign(player.pos,{x:p.x,z:p.z});
      Object.assign(player,{y:world.walkY(p.x,p.z),speed:0,vy:0,grounded:true});
    };
    return m6card()?.select(6);
  }),true);
  await wait(()=>__atc.parked.some(c=>c.story && c.kind==='bmw'));
  await page.evaluate(()=>{
    window.car=__atc.parked.find(c=>c.story && c.kind==='bmw');
    parkAt(r.offset(car,-1.6,.18));
  });
  await shot('bay');
  await act();
  await wait(()=>__atc.game.car===car && !__atc.player.doorAnim);
  await page.evaluate(()=>{
    const {player,world}=__atc,road=r.course();
    car.ignition='running';
    for(let i=0;i<road.forest;i+=1) {
      const {x,z,h}=road.at(i);
      Object.assign(car,{x,z,heading:h,speed:20});
      Object.assign(player.pos,{x,z});
      m6step(.05);
    }
    const {x,z,h}=r.FOREST;
    Object.assign(car,{x,z,y:world.surfaceY(x,z).y,heading:h,speed:0,_lat:0,yaw:0});
    Object.assign(player.pos,{x,z});
    car.mesh.position.set(x,car.y,z);
    car.mesh.rotation.y=h;
    m6step(.04);
  });
  await wait(()=>m6card()?.hint.includes('Vystup a hned'));
  await page.waitForTimeout(1800);
  await shot('fork');
  await act();
  await wait(()=>!!__atc.player.exiting);
  await page.keyboard.down('s');
  try { await wait(()=>!__atc.player.exiting && !__atc.player.doorAnim); }
  finally { await page.keyboard.up('s'); }
  await page.evaluate(()=>parkAt(r.offset(car,0,car.len*.5+.75)));
  await wait(()=>m6card()?.hint.includes('Otevři kufr'));
  await act();
  await wait(()=>m6card()?.hint.includes('Schovej se do kufru'));
  assert.ok(await page.evaluate(()=>car.mesh.getObjectByName('trunk-hinge')?.rotation.x<-1.64));
  assert.equal(await page.locator('#action-hint').evaluate(h=>h.style.visibility),'hidden');
  await shot('open');
  await act();
  await wait(()=>!__atc.player.mesh.visible);
  await wait(()=>m6card()?.hint.includes('Zavři za sebou kufr'));
  await act();
  await wait(()=>m6card()?.hint.includes('Zůstaň potichu'));
  await wait(()=>__atc.camera.near<.04 && car.mesh.getObjectByName('trunk-lining')?.material?.emissive?.b>.01,null,75000);
  await shot('flash');
  await wait(()=>!!__atc.scene.getObjectByName('M6 · policista 1')?.visible,null,75000);
  await shot('police');
  await wait(()=>__atc.scene.getObjectByName('M6 · policista 2')?.visible &&
    __atc.scene.children.filter(c=>c.name==='Searchlight' && c.visible && c.power>0).length===2);
  assert.ok(await page.evaluate(()=>!__atc.scene.getObjectByName('M6 · paprsek') &&
    car.mesh.getObjectByName('M6 · zadní sklo')?.geometry.index.count>0));
  await shot('search');
  if (dir) { await page.waitForTimeout(730); await shot('wheel'); }
  await wait(()=>__atc.camera.position.y>car.y+1.54 && __atc.camera.position.y<car.y+1.6);
  await shot('rear');
  if (dir) { await page.waitForTimeout(810); await shot('bench'); }
  await wait(()=>__atc.camera.position.y>car.y+1.73);
  await shot('run');
  await wait(()=>m6card()?.hint.includes('Vylez'));
  await act();
  await wait(()=>__atc.player.mesh.visible && !car.mesh.getObjectByName('trunk'));
  await page.evaluate(()=>parkAt(r.offset(car,-1.8,.29)));
  await act();
  await wait(()=>__atc.game.car===car && !__atc.player.doorAnim);
  assert.notEqual(await page.locator('#action-hint').evaluate(h=>h.style.visibility),'hidden');
  await page.keyboard.down('w');
  try { await wait(()=>Math.abs(car.speed)>3 && r.distance(r.FOREST,car)>34); }
  finally { await page.keyboard.up('w'); }
  await shot('escape');
  const crossing=await page.evaluate(()=>({x:car.x,z:car.z,sinking:!!car.sinking,damage:car.damage??0}));
  console.log('Crossed bridge',crossing);
  assert.ok(crossing.x<3661 && !crossing.sinking && crossing.damage<1);
  await page.evaluate(async()=>{
    const {SERVICE:p}=await import('/js/welcome/story/m6/site.js');
    const {world,player}=__atc;
    Object.assign(car,{x:p.x,z:p.z,heading:p.h,speed:0,_lat:0,yaw:0});
    Object.assign(player.pos,{x:p.x,z:p.z});
    car.y=world.surfaceY(p.x,p.z).y;
  });
  await wait(()=>m6card()?.hint.includes('Vystup'));
  await page.waitForTimeout(2000);
  await shot('workshop');
  await act();
  await wait(()=>m6card()?.through===6);
  assert.ok(await page.evaluate(()=>car.mesh.parent && car.delivered===6 && !car.unlocked && !car.owned &&
    __atc.vehicles.cars.has(car) && __atc.parked.filter(c=>c===car).length===1 &&
    !__atc.game.car && !__atc.player.inCar && __atc.player.mesh.visible));
  assert.deepEqual(errors,[]);
  console.log('M6 complete');
} catch(e) {
  console.error(await page?.evaluate(()=>[document.body.innerText.slice(-440),window.m6card?.()?.hint,window.__atc?.graphicsApi]).catch(()=>null));
  throw e;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
