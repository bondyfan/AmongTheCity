// One offline guest page, under atc-heavy. TOUCH=1 exercises the touch shortcuts.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { STATION_DROPOFF as stop } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = !!process.env.TOUCH, dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const key = k => page.keyboard.press(k);
const wait = (fn, timeout = 25000) => page.waitForFunction(fn, null, {timeout});
const control = code => page.locator('[data-control="' + code + '"]').tap();
const button = name => page.getByRole('button', {name, exact:true});
const choose = name => touch ? button(name).tap() : button(name).click();
const waypoint = () => page.evaluate(() => __atc.worldMap.waypoint);
async function open() {
  if (touch) { await control('more'); await choose('Mobil'); }
  else await key('p');
  await button('Kampaně').waitFor();
}
async function shot(name) {
  await page.waitForTimeout(600);
  const info = await page.evaluate(() => {
    checkGPU();
    const {player, scene, phone, cam, game, camera} = __atc;
    const mesh = scene.getObjectByName('Mobil v ruce') ?? game.car?.mesh.userData.cabin?.userData.phone.phone;
    const xyz = mesh?.getWorldPosition(camera.position.clone());
    return {screen:phone.isOpen && phone.screen.title, first:cam().armFoot || cam().fpView,
      model:mesh?.name, human:player._cit.human, holder:phone.dock?.kind, distance:xyz?.distanceTo(camera.position),
      projected:xyz?.project(camera).toArray(), fov:camera.fov};
  });
  console.log(name, info.model, info.screen, info.projected?.map(x=>x.toFixed(2)));
  if (info.model) assert.ok(info.projected.every(x=>Math.abs(x)<.92),name);
  if (dir) await page.screenshot({path:dir+'/'+(touch?'touch-':'')+name+'.jpg',quality:92});
}
async function held() {
  await wait(() => {
    checkGPU();
    const {scene, phone} = __atc;
    const glass = scene.getObjectByName('Displej mobilu');
    return glass?.visible && glass.material.map.image === phone.display;
  });
  assert.equal(await page.evaluate(()=>__atc.scene.getObjectsByProperty('name','Mobil v ruce').length),1);
}
async function stowed() {
  await wait(()=>!__atc.phone.isOpen && !__atc.player._cit.state?.phoneGrip && !__atc.scene.getObjectByName('Mobil v ruce'));
}
async function checkFoot() {
  await shot('01-pesky');
  await open();
  await held();
  await shot('02-plocha');
  const home = await page.evaluate(()=>__atc.phone.display.toDataURL());
  await page.evaluate(()=>{__atc.phone.panel.body.scrollTop=500;});
  await page.waitForTimeout(150);
  assert.ok(await page.evaluate(prev=>__atc.phone.display.toDataURL()!==prev,home));
  await page.evaluate(()=>{__atc.phone.panel.body.scrollTop=0;});
  await choose('Banka');
  await wait(()=>__atc.phone.screen.title==='Banka');
  assert.ok(await page.evaluate(prev=>__atc.phone.display.toDataURL()!==prev,home));
  await shot('03-banka');
  if (!touch) {
    // A drag starting on the card must not dismiss the panel.
    const box = await page.locator('.atc-phone').boundingBox();
    await page.mouse.move(box.x+80,box.y+55);
    await page.mouse.down(); await page.mouse.move(20,15); await page.mouse.up();
    assert.ok(await page.evaluate(()=>__atc.phone.isOpen));
    await page.mouse.click(20,15);
  } else await choose('Zavřít');
  await stowed();
  if (!touch) {
    await page.evaluate(()=>{__atc.input.dragX = -1.65/.004;});
    await page.waitForTimeout(500);
    await open();
    await held();
    await shot('15-bok');
    await key('Escape');
    await stowed();
    await page.evaluate(()=>{__atc.input.dragX = 1.65/.004;});
    await page.waitForTimeout(350);
  }
  await (touch ? control('KeyC') : key('c'));
  await wait(()=>__atc.cam().armFoot);
  if (!touch) {
    await page.evaluate(()=>__atc.footCombat.arms.refillSlot(1));
    await key('2');
    await wait(()=>__atc.footCombat.armed);
  }
  await open();
  await held();
  assert.ok(await page.evaluate(()=>!__atc.footCombat.armed));
  await shot('04-oci');
  await choose('Zprávy');
  await shot('05-zpravy');
  await key('Escape');
  await stowed();
  if (!touch) {
    await page.keyboard.down('w');
    try {
      await open();
      await held();
      await wait(()=>__atc.player.speed>.2);
      await shot('11-chuze');
    } finally { await page.keyboard.up('w'); }
    await key('m');
    await wait(()=>__atc.worldMap.open);
    await stowed();
    await key('m');
    await wait(()=>!__atc.worldMap.open);
    await page.evaluate(()=>{
      const state=__atc.career.kubaCampaign();
      delete state.kuba.called;
      delete state.kuba.outcome;
      state.elapsed=120;
    });
    await page.locator('.kb-banner').waitFor();
    await key('p');
    await page.locator('.atc-phone .kb-line').waitFor();
    await held();
    await shot('12-hovor');
    await key('Escape');
    await stowed();
  }
  await (touch ? control('KeyC') : key('c'));
  await wait(()=>!__atc.cam().armFoot);
}
async function checkCar() {
  await page.evaluate(()=>{
    const {player,world,career}=__atc;
    const c=career.debug.garage.car;
    c.unlocked = true;
    const x = c.x-1.6*Math.cos(c.heading), z = c.z+1.6*Math.sin(c.heading);
    Object.assign(player.pos,{x,z});
    player.y = world.walkY(x,z);
  });
  await page.waitForTimeout(360);
  await (touch ? control('KeyE') : key('e'));
  await wait(()=>__atc.game.car && !__atc.player.doorAnim && __atc.player.driverAction && !__atc.player.driverAction.phone);
  await page.evaluate(()=>__atc.worldMap.setWaypoint(115,-153));
  const pin = await waypoint();
  assert.ok(pin);
  await open();
  await shot('06-auto');
  await key('p');
  await stowed();
  await (touch ? control('KeyC') : key('c'));
  await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
  await shot('07-navigace');
  const atlas = () => page.evaluate(()=>{
    const {game,phone,scene}=__atc;
    const {panel,phone:mount}=game.car.mesh.userData.cabin.userData;
    if (!mount?.phone.visible || scene.getObjectByName('Mobil v ruce') ||
        (phone.isOpen && phone.dock !== game.car)) throw Error('Invalid mount');
    const g=panel.mesh.material.map.image.getContext('2d');
    return g.getImageData(904,2,110,220).data.reduce((v,n)=>v+n,0);
  });
  const nav = await atlas();
  await open();
  await shot('08-aplikace');
  assert.ok(await page.evaluate(()=>['radio','action-hint'].every(id=>
    getComputedStyle(document.getElementById(id)).visibility==='hidden')));
  assert.notEqual(await atlas(),nav);
  await choose('Banka');
  await shot('09-auto-banka');
  await choose('Navigace');
  await stowed();
  await shot('10-zpet');
  assert.deepEqual(await waypoint(),pin);
  await open();
  await choose('Kampaně');
  await key('p');
  await stowed();
  assert.deepEqual(await waypoint(),pin);
  if (!touch) {
    // Sample the real exit between the seat release and the last door step.
    await key('e');
    await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting);
    console.log('Door still closing',await page.evaluate(()=>!!__atc.player.doorAnim));
    await open();
    await held();
    await shot('14-dvere');
    await key('Escape');
    await stowed();
    await key('e');
    await wait(()=>__atc.game.car && !__atc.player.doorAnim && __atc.player.driverAction && !__atc.player.driverAction.phone);
    if (!await page.evaluate(()=>__atc.cam().fpView)) await key('c');
    await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
    await page.keyboard.press('f',{delay:950});
    await wait(()=>__atc.game.car.ignition==='running');
    await page.keyboard.down('s');
    try {
      await wait(()=>Math.abs(__atc.game.car.speed)>.5);
      await open();
      await shot('13-jizda');
      assert.equal(await page.evaluate(()=>__atc.game.car.ignition),'running');
      assert.deepEqual(await waypoint(),pin);
    } finally { await page.keyboard.up('s'); }
    await key('Escape');
    await stowed();
  }
}
try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport: touch ? {width:844,height:390} : {width:1280,height:720}});
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,400)); });
  page.on('console', m => {
    if (/^WebGPU:|Chyba při načítání|^\[welcome\]/.test(m.text()) ||
        (m.type() === 'error' && !m.text().startsWith('Failed to load resource')))
      console.error(m.text().slice(0,360));
  });
  await page.routeWebSocket(u => u.host !== new URL(url).host, ws => ws.close());
  await page.route('**/*', route => {
    const req = route.request(), u = req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return route.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || req.method() !== 'GET' || /\/(api|local-assets)\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({mobile,seed,stop}) => {
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    for (const delay of [15000, 45000, 90000, 180000, 300000, 450000]) setTimeout(() => {
      if (document.getElementById('enter-overlay')) console.warn('[welcome]', document.getElementById('enter-label')?.textContent);
    }, delay);
    localStorage.setItem('atc-look','1-m06-m06');
    if (seed && !localStorage.getItem('atc-save-free-welcome')) {
      localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2891,played:147,savedAt:10,
        look:'1-m06-m06',freeCharacter:{name:'Zkušební řidič',realistic:true},
        pos:{...stop,h:0},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
        welcome:{v:1,phase:'explore',elapsed:70,revision:'fixture',kuba:{outcome:'missed'}}}));
    }
    localStorage.setItem(mobile ? 'atc-settings-mobile' : 'atc-settings', JSON.stringify({
      preset:'low', graphicsApi:'webgpu', resScale:1, mouseLook:false, season:'summer',
      weather:'clear', showFps:false, volume:0, v:2,
    }));
    window.checkGPU = () => {
      const canvas = document.querySelector('#atc-webgpu');
      const device = canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi !== 'webgpu' || !(device instanceof GPUDevice) || __atc.net ||
          !canvas?.width || !canvas.height || !canvas.clientWidth)
        throw Error('No active WebGPU surface');
    };
  }, {mobile:touch,seed:true,stop});
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:80000});
  await page.evaluate(async () => {
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.5);
    clock.overrideSky(.5);
  });
  await page.locator('.atc-welcome').click();
  await button('Pokračovat, kde jsem skončil').click({timeout:45000});
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),210000);
  await page.evaluate(()=>checkGPU());
  console.log('WebGPU + GPUDevice');
  await wait(()=>__atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned);
  await checkFoot();
  await checkCar();
  assert.deepEqual(errors,[]);
  console.log('OK');
} catch (error) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,
    boot:document.getElementById('enter-label')?.textContent,
    panel:document.querySelector('.atc-open .atc-pn-head')?.textContent,
    car:window.__atc?.game.car?.kind,cam:window.__atc?.cam(),human:window.__atc?.player?._cit?.human})).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
