// One offline guest page, one live WebGPU device at a time. Exercise the
// actual campaign buttons and inject a single star into the real wanted API.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { STATION, PAVEMENT } from '../js/welcome/kuba/route.js';
import { start as cars } from '../js/welcome/story/m2/drive/site.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [];
let server, browser, page;
const button = name => page.getByRole('button',{name,exact:true});
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});

async function gpu() {
  const active = await page.evaluate(()=>{
    const canvas = document.getElementById('atc-webgpu');
    return window.__atc?.graphicsApi==='webgpu' &&
      canvas?.getContext('webgpu')?.getConfiguration()?.device instanceof GPUDevice;
  });
  assert.ok(active,'Active WebGPU device required');
}

async function enter(url,leg) {
  await page.goto(url+'hra?policeTest='+leg,{waitUntil:'domcontentloaded',timeout:95000});
  await page.locator('.atc-welcome:enabled').click({timeout:95000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:80000});
  const profile = button('Marek Test');
  if (await profile.isVisible()) await profile.click();
  await button('Pokračovat, kde jsem skončil').click();
  console.log(leg,'loading offline save');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play',120000);
  await gpu();
  console.log(leg,'WebGPU + GPUDevice');
  await wait(()=>{
    const fatal = [...document.body.children].find(el=>el.textContent.startsWith('⚠ '));
    if (fatal) throw Error(fatal.textContent);
    return !document.getElementById('enter-overlay') && __atc.career.welcomeReady();
  },60000);
  assert.ok(await page.evaluate(()=>!__atc.net && __atc.wanted.stars()===0));
}

async function start(leg) {
  if (!await page.evaluate(()=>__atc.phone.isOpen)) await page.keyboard.press('p');
  await button('Kampaně').click();
  const action = leg==='ride' ? 'Navigovat ke Kubovi' :
    leg==='train' ? 'Navigovat ke Kubovi na hlavák' : 'Navigovat k autům v Přelouči';
  await page.locator('.atc-phone').getByRole('button',{name:action,exact:true}).click();
  await wait(()=>__atc.scene.getObjectByName('Kuba'));
  await page.evaluate(()=>{
    const {scene,player,world}=__atc;
    const {x,z}=scene.getObjectByName('Kuba').position;
    Object.assign(player.pos,{x:x-1.1,z});
    player.y=world.walkY(x-1.1,z);
  });
  await button('Začít').waitFor();
  assert.equal(await page.locator('.kb-trip,.kb-objective,.kb-failure').count(),0);
  await button('Začít').click();
  if (leg==='ride') {
    await page.locator('.kb-trip').waitFor();
  } else {
    await page.locator('.kb-objective').filter({hasText:leg==='train'?/vchodu|haly/:/klíčky/i}).waitFor();
  }
  assert.equal(await page.locator('.kb-failure').count(),0);
}

async function fail(leg) {
  await gpu();
  if (leg==='train') {
    await page.keyboard.press('p');
    await wait(()=>__atc.phone.isOpen);
  }
  const before = await page.evaluate(()=>{
    const money = __atc.wallet.money();
    const {x,z}=__atc.player.pos;
    __atc.player.pos.x+=18;
    __atc.wanted.add(18);
    return {money,x,z};
  });
  const alert = page.locator('.kb-failure [role=dialog]');
  await alert.waitFor({timeout:3000});
  await gpu();
  const result = await alert.evaluate((el,{x,z})=>{
    const {phase,kuba,next} = __atc.career.kubaCampaign();
    const b = el.getBoundingClientRect();
    return {text:el.innerText,stars:__atc.wanted.stars(),money:__atc.wallet.money(),phase,
      gap:Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z),
      onFoot:!__atc.player.inCar && !__atc.game.car && !__atc.player.boarding,
      outcome:kuba.outcome,paid:!!kuba.paid,transfer:next.transfer,phone:__atc.phone.isOpen,
      fits:b.left>=0 && b.top>=0 && b.right<=innerWidth && b.bottom<=innerHeight,
      cars:[...__atc.vehicles.cars].filter(c=>c.story && (c.kind==='rx7' || c.kind==='silvia')).length};
  },before);
  console.log(leg,result);
  assert.match(result.text,/Mise selhala[\s\S]*policie/);
  assert.match(result.text,leg==='ride'?/Mise 1/i:/Mise 2/i);
  assert.ok(result.fits);
  assert.ok(await button('Opakovat misi').isEnabled());
  assert.ok(await button('Pokračovat ve volné hře').isEnabled());
  assert.equal(result.stars,1);
  assert.equal(result.money,before.money);
  assert.ok(Math.abs(result.gap-18)<.5 && result.onFoot);
  assert.equal(result.phone,false);
  assert.equal(result.phase,leg==='ride'?'explore':'station');
  assert.equal(result.outcome,leg==='ride'?'missed':'delivered');
  assert.equal(result.paid,leg!=='ride');
  assert.equal(result.transfer,leg==='ride'?undefined:leg);
  assert.equal(result.cars,0);
  await wait(()=>__atc.career.welcomeReady());
  assert.equal(await page.locator('.kb-trip,.kb-objective,.kb-subtitle').count(),0);
  await button('Opakovat misi').click();
  await alert.waitFor({state:'detached'});
  await page.locator(leg==='ride'?'.kb-trip':'.kb-objective').waitFor();
  await wait(()=>!document.querySelector('.kb-rewind') && __atc.failureSpeed===1);
  assert.ok(await page.evaluate(({x,z})=>!__atc.wanted.stars() &&
    Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)<.6,before));
  assert.equal(await page.evaluate(()=>__atc.phone.isOpen),false);
}

try {
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',viewport:{width:1152,height:648}});
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{
    const msg = m.text();
    if (errors.length<8 && /\[welcome\]|GPUValidationError|TypeError|ReferenceError|RangeError/.test(msg))
      errors.push(msg.slice(0,500));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req = route.request(), u = req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({station,cars,pavement})=>{
    const leg = new URLSearchParams(location.search).get('policeTest');
    const pos = leg==='drive' ? cars : leg==='train' ? station : pavement;
    const mission = leg==='ride' ? {phase:'explore'} :
      {phase:'station',kuba:{paid:true,outcome:'delivered'},next:{transfer:leg}};
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',mouseLook:false,
      season:'summer',weather:'clear',volume:0,chatVoice:false,v:2}));
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:50,savedAt:10,
      freeCharacter:{name:'Marek Test',initial:true},pos:{...pos,h:1.55},look:'1-m06-m06',
      welcome:{v:1,revision:'police-'+leg,elapsed:50,...mission}}));
  },{station:STATION,cars,pavement:PAVEMENT});
  for (const leg of ['ride','train','drive']) {
    await enter(url,leg);
    await start(leg);
    await fail(leg);
  }
  assert.deepEqual(errors,[]);
  console.log('Police failure, cleanup and retry OK');
} catch (error) {
  if (page && !page.isClosed() && await gpu().then(()=>true,()=>false)) {
    console.error(await page.evaluate(()=>({
      mode:__atc.game.mode,ready:__atc.career.welcomeReady(),pos:__atc.player.pos,
      phase:__atc.career.kubaCampaign()?.phase,screen:__atc.phone?.screen?.title,
      objective:document.querySelector('.kb-objective')?.textContent,
      menu:document.querySelector('#enter-overlay')?.innerText.slice(0,200),
    })));
  }
  throw error;
} finally {
  if (errors.length) console.error(errors.slice(-5));
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
