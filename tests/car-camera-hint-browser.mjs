// One offline guest page in Chrome. Run through atc-heavy, optionally with
// TOUCH=1, RACE=1 or RACE=station. FOCUSED=1 checks Kuba's pin from outside.
// ATC_PUBLIC_CHECK=<release SHA> runs that check against the published game.
// CAPTURE_DIR and PLAYWRIGHT_MODULE are optional.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { STATION_DROPOFF as stop, STATION_HOST as host } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = !!process.env.TOUCH, race = !!process.env.RACE;
const dir = process.env.CAPTURE_DIR, release = process.env.ATC_PUBLIC_CHECK;
const station = process.env.RACE === 'station';
const prefix = station ? 'station' : race ? 'race' : touch ? 'touch' : 'desktop';
const errors = [], log = [];
let server, browser, page;

const wait = (fn, timeout = 90000) => page.waitForFunction(fn, null, { timeout });
const key = k => page.keyboard.press(k);
const camera = () => touch ? page.locator('[data-control="KeyC"]').tap() : key('c');
const vehicle = () => touch ? page.locator('[data-control="KeyE"]').tap() : key('e');

async function snapshot(name, shown, fp = false, capture = true) {
  const info = await page.evaluate(() => {
    checkGPU();
    const { game, player, cam, fps, camera, graphicsApi, tod, settings } = __atc;
    const canvas = document.querySelector('#atc-webgpu');
    const hint = document.querySelector('.car-camera-hint') ?? document.querySelector('.car-camera-tip');
    const r = hint?.getBoundingClientRect();
    const overlaps = [];
    for (const other of document.querySelectorAll('#minimap,#nav-hud,#speedo,#action-hint,.db-hud,.kb-trip,.kb-banner')) {
      const b = other.getBoundingClientRect();
      if (r && b.width && b.height && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)
        overlaps.push(other.id || other.className);
    }
    return { graphicsApi, fps, size:[canvas.width,canvas.height], car:game.car?.kind,
      ignition:game.car?.ignition, speed:game.car?.speed,
      seated:!!game.car && player.inCar === game.car && player.seat === 0,
      hint:document.querySelector('.car-view-hint')?.textContent,
      start:document.querySelector('.car-start-hint')?.textContent,
      highlighted:!!document.querySelector('.car-camera-tip'),
      rect:r?.toJSON(), overlaps, ...cam(), eye:camera.position.toArray(),
      orientation:camera.quaternion.toArray(), tod, preset:settings.preset,
      used:localStorage.getItem('atc-car-camera-used') };
  });
  log.push({name, ...info});
  console.log(name, JSON.stringify(info));
  if (dir) await writeFile(dir+'/'+prefix+'.json', JSON.stringify(log,null,2));
  assert.equal(info.fpView, fp);
  const gps = shown === 'gps';
  const expected = gps ? (touch ? 'Klepni na Kamera pro zobrazení GPS' : 'Stiskni C pro zobrazení GPS')
    : shown && !touch ? 'Stiskni C pro změnu pohledu' : undefined;
  assert.equal(info.hint, expected);
  assert.equal(info.highlighted, touch && !!shown);
  assert.equal(info.start, shown === 'start' ? 'Podrž '+(touch ? 'Světla' : 'F')+' pro nastartování' : undefined);
  assert.deepEqual(info.overlaps, []);
  if (shown) {
    assert.ok(info.seated && info.rect.width && info.rect.height);
    assert.equal(info.used, gps ? '1' : null);
  }
  if (capture && dir) await page.screenshot({path:dir+'/'+prefix+'-'+name+'.jpg',quality:94});
  return info;
}

async function start() {
  await page.locator('.atc-welcome:enabled').waitFor({timeout:120000});
  if (!release) await page.evaluate(async () => {
    const clock = await import('/js/worldclock.js');
    clock.overrideTod(.5);
    clock.overrideSky(.5);
  });
  await page.locator('.atc-welcome').click();
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:90000});
  console.log('Guest selected');
  await ready();
  await wait(() => __atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,30000);
  await page.evaluate(() => {
    checkGPU();
    const { player, world, career } = __atc;
    const c = career.debug.garage.car;
    c.unlocked = true;
    const x = c.x-1.6*Math.cos(c.heading), z = c.z+1.6*Math.sin(c.heading);
    Object.assign(player.pos,{x,z});
    player.y = world.walkY(x,z);
  });
}
async function ready() {
  await wait(() => {
    const label = document.getElementById('enter-label')?.textContent;
    if (label?.startsWith('Chyba')) throw Error(label);
    if (window.__atc?.game.mode !== 'play' || document.getElementById('enter-overlay')) return false;
    return __atc.graphicsApi === 'webgpu' && document.querySelector('#atc-webgpu')?.width;
  }, 480000);
  await page.evaluate(() => checkGPU());
  console.log('WebGPU active');
}
async function enter() {
  await vehicle();
  await wait(() => { checkGPU(); return __atc.game.car && !__atc.player.boarding && !__atc.player.doorAnim; },30000);
  await page.waitForTimeout(500);
}
async function exit() {
  await vehicle();
  await wait(() => {
    checkGPU();
    const {game,player} = __atc;
    return !game.car && !player.inCar && !player.exiting && !player.doorAnim;
  });
}

async function drive(key = 'w') {
  await page.keyboard.down(key);
  try {
    await wait(() => Math.abs(__atc.game.car.speed) > .5,10000);
  } finally { await page.keyboard.up(key); }
}

async function ignite() {
  if (!touch) await page.keyboard.press('f',{delay:950});
  else {
    const b = await page.locator('.touch-actions [data-control="KeyF"]').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
      await page.waitForTimeout(950);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } finally { await cdp.detach(); }
  }
  await wait(() => __atc.game.car.ignition === 'running',20000);
  const idle = await snapshot('idle',true,true,false);
  assert.equal(idle.ignition,'running');
  assert.ok(Math.abs(idle.speed) < .035);
}

async function kubaGps(inside) {
  // Advance only the call timer. Use the real handset, campaign and map.
  await page.evaluate(()=>{ checkGPU(); __atc.career.kubaCampaign().elapsed=119.9; });
  await page.locator('.kb-banner').waitFor();
  if (touch) await page.locator('.kb-banner .kb-yes').tap();
  else await key('p');
  await page.locator('.kb-line').waitFor();
  if (touch) {
    await page.waitForTimeout(450);
    await page.locator('.kb-line .kb-yes').tap();
  } else await key('1');
  await wait(()=>__atc.career.kubaCampaign().kuba.enRoute && !!__atc.worldMap.waypoint && !__atc.phone.isOpen);
  await page.waitForTimeout(600);
  await snapshot('location',inside ? false : 'gps',inside);
  await camera();
  await page.waitForFunction(fp => __atc.cam().fpView === fp && __atc.cam().cabin === fp, !inside);
  await snapshot('location-switched',false,!inside);
  if (!inside) {
    await camera();
    await wait(()=>!__atc.cam().cabin);
    await snapshot('location-learned',false);
  }
}

async function welcomeTest() {
  await start();
  if (release || process.env.FOCUSED) {
    await enter();
    assert.equal((await snapshot('first','start',true)).ignition,'off');
    await wait(() => __atc.player.driverAction && !__atc.player.driverAction.phone,30000);
    await ignite();
    await page.waitForTimeout(8100);
    assert.ok((await snapshot('before',true,true)).cabin);
    await camera();
    await wait(() => !__atc.cam().fpView && !__atc.cam().cabin,10000);
    assert.equal((await snapshot('after',false)).used,'1');
    await kubaGps(false);
    return;
  }
  await camera();
  await wait(() => __atc.cam().armFoot);
  await snapshot('foot', false, false, false);
  await camera();
  await wait(() => !__atc.cam().armFoot);
  await enter();
  assert.equal((await snapshot('first', 'start',true)).ignition,'off');
  if (touch) {
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(700);
    await snapshot('portrait', 'start',true);
    await page.setViewportSize({width:844,height:390});
  } else {
    await page.locator('#atc-gear').click();
    await wait(() => document.body.dataset.panelOpen && !document.querySelector('.car-camera-hint'));
    await key('c');
    await snapshot('menu', false, true, false);
    await key('Escape');
    await wait(() => document.querySelector('.car-camera-hint'));
    // Simulate text entry with focus outside any panel.
    await page.evaluate(() => {
      const text = document.createElement('input');
      text.id = 'camera-test-text';
      document.body.append(text);
      text.focus();
    });
    await key('c');
    await wait(() => !document.querySelector('.car-camera-hint'));
    assert.equal(await page.locator('#camera-test-text').inputValue(), 'c');
    await snapshot('typing', false, true, false);
    await page.locator('#camera-test-text').evaluate(e => e.remove());
    await wait(() => document.querySelector('.car-camera-hint'));
    await key('Control+c');
  }
  await exit();
  await snapshot('exit', false);
  await enter();
  await snapshot('reentry','start',true);
  await ignite();
  await drive('s');
  await page.waitForTimeout(8100);
  await wait(() => Math.abs(__atc.game.car.speed) < .035,20000);
  const before = await snapshot('before', true, true);
  assert.ok(before.cabin);
  await camera();
  await wait(() => !__atc.cam().fpView && !__atc.cam().cabin);
  const after = await snapshot('after', false);
  assert.equal(after.used, '1');
  assert.notDeepEqual(before.eye, after.eye);
  await camera();
  await wait(() => __atc.cam().fpView && __atc.cam().cabin);
  const back = await snapshot('same-view', false,true);
  assert.equal(back.tod, before.tod);
  assert.ok(Math.hypot(...back.orientation.map((x,i) => x-before.orientation[i])) < .01);
  await kubaGps(true);
  if (touch) return;
  await page.reload({waitUntil:'domcontentloaded',timeout:120000});
  await start();
  await enter();
  assert.equal((await snapshot('reload', false)).used, '1');
  await exit();
  // Place the guest at a second parked car. Unlock only this test vehicle.
  await page.evaluate(() => {
    const { parked, player, world, bikes } = __atc;
    const cars = parked.filter(c => !c._show && c.kind !== 'fabia' &&
      Math.hypot(c.x-player.pos.x,c.z-player.pos.z)<180);
    const c = cars.find(c => c.kind === 'golf4') ?? cars.find(c => ['octavia','bmw','tesla'].includes(c.kind));
    if (!c) throw Error('No second car nearby');
    c.unlocked = true;
    for (const side of [-1,1]) {
      const x = c.x+side*1.6*Math.cos(c.heading), z = c.z-side*1.6*Math.sin(c.heading);
      Object.assign(player.pos,{x,z});
      player.y = world.walkY(x,z);
      if (!bikes?.nearest()) return;
    }
    throw Error('Bikes at both doors');
  });
  await enter();
  assert.notEqual((await snapshot('other-car', false)).car, 'fabia');
}

async function stationTest() {
  // Simulated post-Kuba guest. Use the actual car and control before changing slots.
  await start();
  await enter();
  await snapshot('start','start',true);
  await ignite();
  assert.equal((await snapshot('fabia', true,true)).car, 'fabia');
  await camera();
  await wait(() => !__atc.cam().cabin);
  assert.equal((await snapshot('learned', false)).used, '1');
  await exit();
  await page.evaluate(({host,stop}) => {
    const { player, world } = __atc;
    const x = host.x - 1, z = (host.z+stop.z)/2;
    Object.assign(player.pos,{x,z});
    player.y = world.walkY(x,z);
  }, {host,stop});
  await wait(() => !!__atc.scene.getObjectByName('dubina-organizer'), 20000);
  await page.getByText('Oslovit',{exact:true}).click({timeout:10000});
}

async function raceTest() {
  if (station) await stationTest();
  await page.locator('.db-music button').filter({hasText:'Autorádio'}).click({timeout:60000});
  await page.locator('.db-primary:enabled').click();
  if (station) {
    await wait(() => document.body.classList.contains('db-arriving'), 10000);
    await page.waitForTimeout(1100);
    await key('c');
    await snapshot('transition', false);
  } else await ready();
  for (const cue of ['film','3','2','1','go']) {
    await page.waitForFunction(value => document.querySelector('.db-count')?.dataset.cue === value, cue);
    if (cue !== 'go') await key('c');
    const info = await snapshot(cue, false, false, cue === 'go');
    assert.equal(info.used, station ? '1' : null);
  }
  await wait(() => document.querySelector('.db-count:empty'));
  if (!station) await drive();
  assert.equal((await snapshot('drive', !station)).car, 'octavia');
  await camera();
  await wait(() => __atc.cam().cabin);
  await snapshot('switched', false, true);
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  let url = 'https://amongthecity.com/';
  if (!release) {
    server = await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'});
    await server.listen();
    url = server.resolvedUrls.local[0];
  }
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport: touch ? {width:844,height:390} : {width:1280,height:720}});
  page.setDefaultTimeout(45000);
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,400)); });
  page.on('console', m => {
    if (/^WebGPU:|Chyba při načítání|^\[welcome\]/.test(m.text()) ||
        (m.type() === 'error' && !m.text().startsWith('Failed to load resource')))
      console.error(m.text().slice(0,360));
  });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', route => {
    const req = route.request(), u = req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return route.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || req.method() !== 'GET' || /\/(api|local-assets|assets\/loading)\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({mobile,seed,stop,station}) => {
    for (const delay of [15000, 45000, 90000, 180000, 300000, 450000]) setTimeout(() => {
      if (document.getElementById('enter-overlay')) console.warn('[welcome]', document.getElementById('enter-label')?.textContent);
    }, delay);
    localStorage.setItem('atc-look','1-m06-m06');
    const slot=station ? 'atc-save-free-welcome' : 'atc-save-free';
    if (seed && !localStorage.getItem(slot)) {
      localStorage.setItem(slot,JSON.stringify({v:3,money:2891,played:147,savedAt:10,
        look:'1-m06-m06',freeCharacter:{name:'Zkušební řidič',realistic:true},
        pos:{...stop,h:0},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
        welcome:!station ? {v:1,phase:'explore',elapsed:0} : {v:1,phase:'life',revision:'fixture',kuba:{outcome:'delivered'},next:{passed:true}}}));
    }
    localStorage.setItem(mobile ? 'atc-settings-mobile' : 'atc-settings', JSON.stringify({
      preset:'low', graphicsApi:'webgpu', resScale:.75, mouseLook:false, season:'summer',
      weather:'clear', showFps:!mobile, volume:0, v:2,
    }));
    window.checkGPU = () => {
      const canvas = document.querySelector('#atc-webgpu');
      const device = canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi !== 'webgpu' || !(device instanceof GPUDevice) || __atc.net ||
          !canvas?.width || !canvas.height || !canvas.clientWidth)
        throw Error('No active WebGPU surface');
    };
  }, {mobile:touch,seed:!race||station,stop,station});
  await page.goto(url+'hra?devmode'+(race && !station?'#dubina':''),{waitUntil:'domcontentloaded',timeout:85000});
  if (release) assert.equal(await page.locator('meta[name=atc-release]').getAttribute('content'),release);
  if (race) await raceTest();
  else await welcomeTest();
  assert.deepEqual(errors, []);
  console.log(prefix, 'OK');
} catch (error) {
  if (error.name !== 'TimeoutError') console.error(await page?.evaluate(() => ({
    api: window.__atc?.graphicsApi, mode: window.__atc?.game.mode,
    boot: document.getElementById('enter-label')?.textContent,
    action: document.getElementById('action-hint')?.textContent,
    ignition: window.__atc?.game.car?.ignition, speed: window.__atc?.game.car?.speed,
    hint:document.querySelector('.car-camera-hint')?.textContent,
    phase: window.__atc?.career.welcome()?.phase, pos: window.__atc?.player?.pos,
    panel: document.body.dataset.panelOpen,
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
