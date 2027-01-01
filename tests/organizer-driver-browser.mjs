// One WebGPU page, isolated guest save and only local reads. Observe the
// race through its public car bodies. No position or input overrides.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { START, FINISH } from '../server-city/races/course.js';
import { STATION_HOST as host } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const errors=[];
let server,browser,page;
try {
  server=await createServer({server:{host:'127.0.0.1',port:5672,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'observe-driver',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.raceForTest=()=>raceSession;';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  const button=name=>page.getByRole('button',{name,exact:true});
  const wait=(fn,timeout=90000)=>page.waitForFunction(fn,null,{timeout});
  async function checkApi() {
    assert.ok(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
      !!document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device));
  }
  async function shot(label) {
    await checkApi();
    if (process.env.CAPTURE_DIR) await page.screenshot({
      path:join(process.env.CAPTURE_DIR,label+'.jpg'),quality:90,timeout:10000});
  }
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  page.on('console',m=>{if (/GPUValidationError|TypeError|\[welcome\]|\[Dubina\]/.test(m.text())) console.log(m.text().slice(0,320));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const r=route.request(),u=r.url();
    if (u.includes('/dubina-v1/')) errors.push('Leaderboard request');
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(r.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(host=>{
    if (sessionStorage.getItem('driver-seeded')) return;
    sessionStorage.setItem('driver-seeded','1');
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:231,savedAt:10,played:147,look:'1-m06-m06',
      freeCharacter:{name:'Zkušební jezdec',realistic:true},
      pos:{x:host.x,z:host.z-2.1,h:Math.PI},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:'station',revision:'fixture',kuba:{outcome:'delivered',paid:true},next:{}}}));
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:.3,v:2}));
  },host);
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await button('Hrát zdarma').click({timeout:80000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:90000});
  await button('Pokračovat, kde jsem skončil').click();
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && __atc.game.mode==='play' &&
    __atc.career.welcomeReady() && !document.getElementById('enter-overlay'),240000);
  await checkApi();
  console.log('WebGPU device confirmed');
  await button('Oslovit').click();
  await page.locator('.db-bet .db-primary').click();
  await wait(()=>raceForTest()?.prepared && document.querySelector('.db-count')?.dataset.cue==='3');
  await shot('organizer-grid');
  const grid=await page.evaluate(()=>{
    const c=raceForTest().rivalCar;
    return {api:__atc.graphicsApi,kind:c.kind,x:c.x,z:c.z,speed:c.speed,
      actor:__atc.traffic.actors.includes(c),visible:c.mesh.visible && !!c.mesh.parent,
      wheels:c.wheels.length,driver:c.mesh.userData.carState.tint.dKey};
  });
  console.log('Grid',grid);
  assert.equal(grid.kind,'bmw');
  assert.ok(grid.actor && grid.visible && grid.wheels===4 && grid.driver?.startsWith('m10+'));
  assert.equal(grid.speed,0);
  assert.ok(Math.abs((grid.x-START.x)*Math.sin(START.heading)+(grid.z-START.z)*Math.cos(START.heading))<.001);
  await page.keyboard.down('w');
  await wait(()=>raceForTest().rivalCar.speed>4);
  await shot('organizer-launch');
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  await wait(()=>raceForTest().rivalCar.x>__atc.game.car.x+6);
  await shot('organizer-ahead');
  await wait(()=>raceForTest().rivalCar.x>71);
  await shot('organizer-merge');
  await wait(()=>raceForTest().rivalCar.x>140);
  await checkApi();
  const street=await page.evaluate(()=>{
    const c=raceForTest().rivalCar;
    return {api:__atc.graphicsApi,x:c.x,z:c.z,speed:c.speed,rotation:c.wheels[0].rotation.x,
      steer:c.wheels[0].rotation.y,roll:c._roll,traffic:__atc.traffic.cars.size};
  });
  console.log('Street',street);
  assert.ok(street.traffic && street.speed>0 && street.rotation && street.steer && street.roll);
  if (process.env.FULL_NPC) {
    // Accelerated offscreen check using the shared traffic/driver clock.
    const result=await page.evaluate(async finish=>{
      const race=raceForTest(), c=race.rivalCar;
      let metres=0, step=0;
      for (let i=0;i<8000 && !race.finished;i++) {
        const {x,z}=c;
        race.updateTraffic(.05);
        const d=Math.hypot(c.x-x,c.z-z);
        metres+=d;
        step=Math.max(step,d);
        if (!(i%128)) await new Promise(resolve=>requestAnimationFrame(resolve));
      }
      const result=JSON.parse(sessionStorage.getItem('atc-welcome-race'))?.result;
      return {metres,step,done:race.finished,gate:Math.hypot(c.x-finish.x,c.z-finish.z),
        damage:c.damage ?? 0,outcome:result?.outcome};
    },FINISH);
    await checkApi();
    console.log('Accelerated offscreen',result);
    assert.ok(result.metres>4100 && result.step<4 && result.done && result.gate<=FINISH.radius);
    assert.equal(result.outcome,'loss');
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(await page?.evaluate(()=>document.body.innerText.slice(-500)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
