// One temporary offline guest, a real WebGPU device and one page. No bypass
// of the call, vehicle interaction, passenger animations or retry handlers.
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { start as cars } from '../js/welcome/story/m2/drive/site.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const slot = 'atc-save-free-p-'+'e'.repeat(32);
const errors = [];
let server,browser,page,url;
const wait = (fn,timeout=40000) => page.waitForFunction(fn,null,{timeout});
const button = name => page.getByRole('button',{name,exact:true});
const key = k => page.keyboard.press(k);

async function gpu() {
  const hardware = await page.evaluate(()=>{
    const d = document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
    const a = d?.adapterInfo;
    return window.__atc?.graphicsApi==='webgpu' && d instanceof GPUDevice && !!a?.vendor &&
      !a.isFallbackAdapter && !/swiftshader|llvmpipe|software/i.test(a.description) && [a.vendor,a.architecture];
  });
  assert.ok(hardware,'Hardware WebGPU required');
  return hardware;
}
async function inspect(label) {
  await gpu();
  const data = await page.evaluate(async()=>{
    const {chunkKey}=await import('/js/geo.js');
    const {game:{car},player,career,scene,wallet,wanted,failureSpeed,camera}=__atc;
    const {x,z}=player.pos;
    const {phase,kuba,elapsed,next}=career.kubaCampaign();
    return {phase,enRoute:kuba.enRoute,picked:kuba.picked,elapsed,transfer:next.transfer,
      terrain:[career.welcomeReady(),__atc.world.terrain.ready(x,z),__atc.world.built.has(chunkKey(x,z))],
      car:car && [car.kind,car.ignition,car===window.driver,car.seats?.[1]?.seat],
      stars:wanted.stars(),clock:wanted.time(),money:wallet.money(),hp:__atc.vitals.hp(),
      speed:failureSpeed,pos:[player.pos.x,player.pos.z],eye:[...camera.position.toArray(),...camera.quaternion.toArray()],
      sound:window.cues,walk:scene.getObjectByName('Kuba · odchod')?.position.toArray(),
      hint:document.querySelector('.kb-failure,.kb-rewind,.kb-objective,.kb-trip,.kb-line,.kb-banner')?.innerText};
  });
  console.log(new Date().toISOString(),label,JSON.stringify(data));
  return data;
}
async function enter(leg) {
  await page.goto(url+'hra?attempt='+leg,{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:90000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play',180000);
  console.log('GPUDevice',await gpu());
  await wait(()=>!document.getElementById('enter-overlay') && __atc.career.welcomeReady(),120000);
  assert.ok(await page.evaluate(slot=>!__atc.net && __atc.career.debug.store.key===slot,slot));
  await page.evaluate(async()=>{
    const {cachedSound}=await import('/js/audio.js');
    window.cues=[];
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      start.apply(this,args);
      for (const id of ['slow','failed','resume']) {
        if (this.buffer && this.buffer===cachedSound('mission-'+id)) cues.push(this.loop?'loop':id);
      }
    };
  });
  await inspect(leg);
}

async function fail(label) {
  await gpu();
  await page.evaluate(()=>{
    window.cues.length=0;
    window.previous=__atc.wallet.money();
    __atc.wanted.add(18);
  });
  const modal = page.locator('.kb-failure [role=dialog]');
  await modal.waitFor({timeout:5000});
  assert.match(await modal.innerText(),/Mise selhala[\s\S]*policie/);
  assert.ok(await button('Opakovat misi').isEnabled());
  const first = await inspect(label+' first');
  await wait(()=>__atc.failureSpeed<.005,12000);
  await page.keyboard.press('e');
  await page.waitForTimeout(500);
  const hold = await inspect(label+' slow');
  assert.equal(hold.stars,1);
  assert.equal(hold.elapsed,first.elapsed);
  assert.equal(hold.clock,first.clock);
  assert.equal(hold.hp,first.hp);
  assert.equal(hold.money,7350);
  assert.deepEqual(hold.pos,first.pos);
  assert.equal(await page.locator('#hud').isVisible(),false);
  assert.notDeepEqual(hold.eye,first.eye);
  assert.deepEqual(hold.sound,['slow','failed']);
  if (process.env.ATC_SHOTS) await page.screenshot({path:process.env.ATC_SHOTS+'/'+label+'.png'});
  return hold;
}

async function retry(fleet) {
  await button('Opakovat misi').click();
  await wait(()=>document.querySelector('.kb-rewind') && !__atc.wanted.stars());
  const loaded = await inspect('destination');
  assert.ok(loaded.speed<.01);
  if (fleet) {
    await wait(()=>document.querySelector('.kb-rewind')?.style.opacity<.85 && !__atc.wanted.stars());
    assert.deepEqual(await fleet(),['rx7','silvia']);
  }
  await wait(()=>__atc.failureSpeed>.03 && __atc.failureSpeed<.97);
  await wait(()=>__atc.failureSpeed===1 && !document.querySelector('.kb-rewind'));
  const r = await inspect('resumed');
  assert.equal(r.stars,0);
  assert.equal(r.money,7350);
  assert.deepEqual(r.sound,['slow','failed','resume']);
  return r;
}

async function ride() {
  await enter('ride');
  await wait(()=>__atc.career.debug.garage.car?.owned);
  await key('e');
  await wait(()=>__atc.game.car && !__atc.player.doorAnim);
  if (await page.evaluate(()=>__atc.game.car.ignition==='off')) await page.keyboard.press('f',{delay:850});
  await wait(()=>__atc.game.car.ignition==='running');
  await page.evaluate(()=>{
    window.driver=__atc.game.car;
    __atc.career.kubaCampaign().elapsed=120;
  });
  await page.locator('.kb-banner').waitFor();
  const start = await inspect('ring');
  await key('Enter');
  await page.locator('.kb-line .kb-yes').waitFor();
  await key('1');
  await wait(()=>__atc.career.kubaCampaign().kuba.enRoute && __atc.scene.getObjectByName('Kuba'));
  await page.keyboard.down('w');
  try { await page.waitForFunction(x=>driver.x<x-3,start.pos[0],{timeout:17000}); }
  finally { await page.keyboard.up('w'); }
  await fail('to-kuba');
  const again=await retry();
  assert.ok(again.enRoute);
  assert.ok(Math.hypot(again.pos[0]-start.pos[0],again.pos[1]-start.pos[1])<.4);
  assert.deepEqual(again.car.slice(0,3),['octavia','running',true]);
  assert.equal(await page.evaluate(()=>[...__atc.vehicles.cars].filter(c=>c.owned).length),1);
  await wait(()=>__atc.scene.getObjectByName('Kuba'));
  // Put the driver at the kerb, then let Kuba approach and board normally.
  await page.evaluate(()=>{
    const {player,world,scene}=__atc;
    const k=scene.getObjectByName('Kuba').position;
    const x=k.x,z=k.z+9;
    Object.assign(driver,{x,z,y:world.surfaceY(x,z).y,heading:1.93,speed:0,_lat:0,yaw:0});
    Object.assign(player.pos,{x,z});
  });
  await wait(()=>__atc.career.kubaCampaign().kuba.picked && driver.seats[1]?.inCar===driver && !driver.seats[1].doorAnim);
  await inspect('aboard');
  const before=await fail('passenger');
  assert.ok(before.walk);
  await button('Pokračovat ve volné hře').click();
  await wait(()=>__atc.failureSpeed===1 && !document.querySelector('.kb-failure'));
  const after = await inspect('continued');
  assert.equal(after.stars,1);
  assert.equal(after.phase,'explore');
  assert.deepEqual(after.sound,['slow','failed','resume']);
  assert.ok(Math.hypot(after.pos[0]-before.pos[0],after.pos[1]-before.pos[1])<.45);
  assert.ok(await page.evaluate(()=>__atc.game.car===driver && !driver.seats[1]));
  await page.waitForFunction(([x,,z])=>{
    const p=__atc.scene.getObjectByName('Kuba · odchod')?.position;
    return p && Math.hypot(p.x-x,p.z-z)>2.3;
  },before.walk,{timeout:30000});
  await inspect('walking');
  await wait(()=>!__atc.scene.getObjectByName('Kuba · odchod'));
  assert.ok(await page.evaluate(()=>!document.querySelector('.kb-failure,.kb-banner') && __atc.wallet.money()===7350));
}

async function drive() {
  await enter('drive');
  await key('p');
  await button('Kampaně').click();
  await page.locator('.atc-phone').getByRole('button',{name:'Navigovat k autům v Přelouči',exact:true}).click();
  await wait(()=>__atc.scene.getObjectByName('Kuba'));
  await page.evaluate(()=>{
    const {scene,player,world}=__atc;
    const {x,z}=scene.getObjectByName('Kuba').position;
    Object.assign(player.pos,{x:x-1.1,z});
    player.y=world.walkY(x-1.1,z);
  });
  await button('Začít').click();
  const objective = page.locator('.kb-objective').filter({hasText:/klíčky/i});
  await objective.waitFor();
  const at=await inspect('forecourt');
  const fleet=()=>page.evaluate(()=>[...__atc.vehicles.cars].filter(c=>c.story && ['rx7','silvia'].includes(c.kind)).map(c=>c.kind).sort());
  assert.deepEqual(await fleet(),['rx7','silvia']);
  await page.keyboard.down('w');
  try {
    await page.waitForFunction(([x,z])=>Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)>2.5,at.pos,{timeout:15000});
  } finally { await page.keyboard.up('w'); }
  await fail('mazda');
  assert.deepEqual(await fleet(),[]);
  const back=await retry(fleet);
  await objective.waitFor();
  assert.equal(back.transfer,'drive');
  assert.ok(Math.hypot(back.pos[0]-at.pos[0],back.pos[1]-at.pos[1])<.55);
  assert.deepEqual(await fleet(),['rx7','silvia']);
  await page.evaluate(()=>{
    window.cues.length=0;
    __atc.vitals.damage(1000,'nehoda');
  });
  const modal=page.locator('.kb-failure [role=dialog]');
  await modal.waitFor();
  assert.match(await modal.innerText(),/zranění/);
  const injured=await inspect('injured');
  // The pending hospital trip would otherwise move the player after four seconds.
  await page.waitForTimeout(4450);
  const still=await inspect('hospital cancelled');
  assert.equal(still.elapsed,injured.elapsed);
  assert.equal(still.money,7350);
  assert.deepEqual(still.pos,injured.pos);
  assert.deepEqual(still.sound,['slow','failed']);
  assert.deepEqual(await fleet(),[]);
  await key('Escape');
  await wait(()=>__atc.failureSpeed===1 && !document.querySelector('.kb-failure'));
  const walking=await inspect('free');
  assert.deepEqual(walking.sound,['slow','failed','resume']);
  assert.ok(walking.hp>0 && walking.money===7350 && !walking.car);
  assert.deepEqual(await fleet(),[]);
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,450));});
  page.on('console',m=>{if (/\[welcome\]|\[mission\]|GPUValidation|Invalid ShaderModule|WGSL reader|TypeError|ReferenceError/.test(m.text()))
    errors.push(m.text().slice(0,320));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(req.method()) ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({slot,cars})=>{
    const drive = new URLSearchParams(location.search).get('attempt')==='drive';
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,v:2,season:'summer',weather:'clear'}));
    localStorage.setItem(slot,JSON.stringify({v:3,money:7350,played:50,savedAt:10,tod:.5,
      freeCharacter:{name:'Frank',realistic:true},look:'1-m06-m06',
      pos:drive ? {...cars,h:1.55} : {x:893,z:-492.7,h:1.82},
      car:drive ? null : {kind:'octavia',x:892.5,z:-494.5,h:1.82,color:0x2061aa,fuel:40},
      welcome:{v:1,elapsed:50,...(drive ? {phase:'station',kuba:{paid:true,outcome:'delivered'},next:{transfer:'drive'}}:{phase:'explore'})}}));
  },{slot,cars});
  if (process.argv[2]!=='drive') await ride();
  if (process.argv[2]!=='ride') await drive();
  assert.deepEqual(errors,[]);
  console.log('PASS');
} catch(error) {
  if (page) await inspect('diagnostic').catch(()=>{});
  console.error(errors.slice(-6));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
