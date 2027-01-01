// One local WebGPU game. Drive the navigation clock along the actual course
// inside the active wager without accelerating physics or the rival's clock.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { FINISH } from '../server-city/races/course.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors = [];
let server, browser, page;
try {
  server = await createServer({
    server: { host:'127.0.0.1', port:5677, hmr:false, watch:null },
    logLevel:'error', plugins:[{name:'observe-organizer-gps', transform(code, id) {
      if (id.endsWith('/js/main.js')) return code +
        '\nwindow.gpsTest = {step:updateNavigation, get race(){return raceSession}, get bet(){return raceChoice?.organizerBet}};';
    }}],
  });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block', viewport:{width:1280,height:720}});
  const button = name => page.getByRole('button',{name,exact:true});
  const wait = fn => page.waitForFunction(fn, null, {timeout:120000});
  const api = async () => assert.ok(await page.evaluate(() => __atc.graphicsApi === 'webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device));
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/GPUValidationError/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*', ws => ws.close());
  await page.route('**/*', route => {
    const req = route.request(), u = req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(host => {
    localStorage.setItem('atc-save-free-welcome', JSON.stringify({
      v:3, money:231, savedAt:10, played:147, look:'1-m06-m06',
      freeCharacter:{name:'Zkušební jezdec',realistic:true}, pos:{x:host.x,z:host.z-2.1,h:Math.PI},
      car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:'station',revision:'fixture',kuba:{outcome:'delivered',paid:true},next:{}},
    }));
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',v:2}));
  }, STATION_HOST);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:90000});
  const profile=page.locator('.fp-profile[aria-label="Zkušební jezdec"]');
  if (await profile.isVisible()) await profile.click();
  await button('Pokračovat, kde jsem skončil').click();
  await wait(() => window.__atc?.graphicsApi === 'webgpu' && __atc.game.mode === 'play' &&
    __atc.career.welcomeReady() && !document.getElementById('enter-overlay'));
  await api();
  console.log('WebGPU device confirmed');
  await button('Oslovit').click();
  await page.locator('.db-bet .db-primary').click();
  await wait(() => gpsTest.race?.prepared && __atc.navigation?.route && !__atc.navigation.partial);
  await api();
  assert.ok(await page.evaluate(() => gpsTest.bet.mission && gpsTest.bet.stake === 231));
  await page.evaluate(() => __atc.worldMap.cancelWaypoint());
  await wait(() => __atc.worldMap.waypoint && !gpsTest.race.locked);
  await api();
  const result = await page.evaluate(async finish => {
    const { pointAt } = await import('/js/routeahead.js');
    const { ROUTE } = await import('/js/mapstyle.js');
    const { player, game, worldMap:map, minimap:mm, navigation:nav } = __atc;
    const hud = document.getElementById('nav-hud');
    const chart = document.createElement('canvas');
    chart.width = 286;
    chart.height = 180;
    const ctx = chart.getContext('2d'), stroke = ctx.stroke.bind(ctx);
    let lines = 0;
    ctx.stroke = () => { if (ctx.strokeStyle === ROUTE.fill) lines++; stroke(); };
    const car = game.car, pose = { x:car.x,z:car.z,heading:car.heading,speed:car.speed };
    const route = nav.route, cum = nav.routeCum, length = cum.at(-1), p = {};
    const target = pin => pin?.x === finish.x && pin.z === finish.z;
    const step = (x,z,heading) => {
      Object.assign(player.pos,{x,z});
      Object.assign(car,{x,z,heading,speed:25});
      gpsTest.step(.04);
      if (!target(map.waypoint) || mm.waypoint !== map.waypoint || !target(nav.destination) ||
          hud.classList.contains('hidden') || !hud.querySelector('.nv-dist').textContent ||
          !nav.route || nav.partial || !(nav.remainingM > 0) || !Number.isFinite(nav.etaS))
        throw Error('Navigation interrupted at '+[x,z]);
    };
    let samples = 0, hint = 0, charts = 0;
    try {
      for (let s = 0; s < length - finish.radius; s++) {
        hint = pointAt(route, cum, s, p, hint);
        if (s === 900) map.setWaypoint(null);
        if (s === 2200) map.setWaypoint(-2229.6,1569.6);
        step(p.x,p.z,Math.atan2(-p.dx,-p.dz));
        if (nav.route !== route) throw Error('Unexpected replan at '+s);
        if (s % 100 === 0) { mm.drawDashboard(chart,car); charts++; }
        samples++;
      }
      // Lose the router state independently of the flag, then leave the course.
      nav.clear();
      step(pose.x,pose.z,pose.heading);
      const restored = nav.route;
      for (let x = 293; x <= 420; x++) step(x,-219.6-(x-292.7)*23/51,Math.atan2(-51,23));
      const end = nav.route.at(-1);
      return { samples, length, charts, lines, reconnected:nav.route !== restored && nav.offRoute < 5,
        finishGap:Math.hypot(end[0]-finish.x,end[1]-finish.z) };
    } finally {
      Object.assign(car,pose);
      Object.assign(player.pos,{x:pose.x,z:pose.z});
    }
  }, FINISH);
  console.log(result);
  assert.ok(result.samples > 4400 && result.charts === result.lines && result.reconnected && result.finishGap < 1);
  await page.keyboard.press('e');
  await button('Vzdát závod').click();
  await wait(() => gpsTest.race.finished && !__atc.navigation.destination && !__atc.minimap.waypoint);
  await api();
  assert.deepEqual(errors, []);
  console.log('PASS organizer navigation');
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
