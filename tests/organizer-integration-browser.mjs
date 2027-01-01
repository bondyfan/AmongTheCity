// One offline WebGPU page. Real station, start, standings, receipt and reload.
// The finish fixtures place cars near the gate, not a timed drive of the route.
// CASE=fast also checks the GPS under the map and crosses at highway speed.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { START, FINISH } from '../server-city/races/course.js';
import { STATION_HOST as host } from '../js/welcome/station-meet.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Use atc-heavy');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const mode=process.env.CASE || 'mission';
const ordinary=['free','rematch','reload'].includes(mode);
const mission=!['free','reload'].includes(mode);
const slot='atc-save-free'+(ordinary ? '' : '-welcome');
const dir=process.env.CAPTURE_DIR;
let server,browser,page;
const errors=[],requests=[];
const button=name=>page.getByRole('button',{name,exact:true});
const wait=(fn,arg,timeout=30000)=>page.waitForFunction(fn,arg,{timeout});
const api=async()=>{
  assert.equal(await page.evaluate(()=>__atc.graphicsApi==='webgpu' &&
    !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device),true);
};
async function shot(name) {
  await api();
  if (dir) await page.screenshot({path:join(dir,mode+'-'+name+'.jpg'),quality:90});
}
async function ready() {
  await wait(()=>{
    if (document.querySelector('#enter-overlay.load-error')) throw Error(document.querySelector('#enter-label').textContent);
    return window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' &&
      __atc.career.welcomeReady() && !document.getElementById('enter-overlay');
  },null,180000);
  await api();
}
async function snapshot() {
  await api();
  await wait(()=>__atc.career.debug.garage.car?.owned);
  return page.evaluate(()=>{
    const {career,player,tod,game,wallet,peds,traffic,settings}=__atc;
    const {kind,color,fuel,damage}=career.debug.garage.snapshot();
    const {climate,cityReveal,sound}=probe();
    return {api:__atc.graphicsApi,phase:career.kubaCampaign()?.phase,won:career.kubaCampaign()?.next.won,
      local:!!career.welcome(),pos:player.pos,look:career.debug.state.look,car:{kind,color,fuel,damage},
      character:career.debug.state.freeCharacter?.name,
      walking:!game.car && !player.inCar,bag:__atc.world.stores.bag.count(),money:wallet.money(),
      season:settings.season,weather:settings.weather,snow:climate.snow,tod,peds:peds.max,
      traffic:traffic.cars.size,audio:sound?.ctx.state,output:sound?.worldOutput.gain.value,
      reveal:!!cityReveal,menu:window.sawMenu,lens:window.sawLens,covered:window.covered,
      arc:window.cityArc,
      pending:sessionStorage.getItem('atc-dubina-reveal'),ticket:history.state?.welcomeRace};
  });
}
const receipt=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('atc-welcome-race'))?.result);
const saved=()=>page.evaluate(slot=>JSON.parse(localStorage.getItem(slot)),slot);

async function offer(amount) {
  await button('Oslovit').click();
  await page.locator('.db-bet:visible').waitFor();
  if (!mission) {
    const field=page.locator('.db-bet-input');
    await field.fill('0');
    assert.ok(await page.locator('.db-bet .db-primary').isDisabled());
    await field.fill(String(amount));
  }
}
async function grid(label) {
  await wait(()=>!probe().raceArrival && probe().raceSession?.prepared);
  await api();
  const grid=await page.evaluate(()=>{
    const {raceSession:r,raceChoice,climate}=probe();
    const car=__atc.game.car, rival=r.rivalCar;
    return {tod:__atc.tod,solar:climate.solar,night:__atc.sky.nightK,
      x:car.x,z:car.z,kind:car.kind,speed:car.speed,rival:rival.kind,locked:r.locked,
      visible:rival.mesh.visible && !!rival.mesh.parent,otherSpeed:rival.speed,money:__atc.wallet.money(),
      actors:__atc.traffic.actors?.includes(rival),bet:raceChoice.organizerBet,traffic:__atc.traffic.cars.size};
  });
  console.log('Grid',grid);
  assert.ok(grid.locked && grid.visible && grid.actors && grid.kind!==grid.rival);
  assert.equal(grid.speed,0);
  assert.equal(grid.otherSpeed,0);
  assert.equal(grid.x,START.x);
  assert.equal(grid.bet.mission,mission);
  if (mission) {
    assert.equal(grid.tod,(await saved()).tod);
    assert.ok(grid.solar.sd<0 && grid.night>.5,'the winter evening must survive the race transition');
  }
  assert.equal(grid.money,(await saved()).money);
  await wait(()=>document.querySelector('.db-count')?.dataset.cue==='3',null,50000);
  await shot(label+'-grid');
  if (mode==='cancel') {
    await page.keyboard.press('e');
    return button('Zpět k nádraží').click();
  }
  await page.keyboard.down('w');
  await wait(()=>probe().raceSession?.locked===false,null,60000);
  await wait(()=>probe().raceSession.rivalCar.speed>1 && __atc.game.car.speed>1);
  await page.keyboard.up('w');
  await shot(label+'-drive');
  console.log('Moving',await page.evaluate(()=>[__atc.game.car.speed,probe().raceSession.rivalCar.speed]));
}
async function npcFirst() {
  if (process.env.FULL_NPC) {
    // Accelerate the common traffic clock with the player stopped at the station.
    const result=await page.evaluate(async finish=>{
      const {raceSession:r}=probe();
      const progress=[];
      for (let n=0;n<10000 && !r.finished;n++) {
        r.updateTraffic(.05);
        r.update();
        if (!(n%500)) {
          progress.push(Math.round(Math.hypot(r.rivalCar.x-finish.x,r.rivalCar.z-finish.z)));
          await new Promise(resolve=>requestAnimationFrame(resolve));
        }
      }
      return {progress,finished:r.finished};
    },FINISH);
    console.log('Accelerated NPC',result);
    assert.ok(result.finished);
  } else {
    await page.evaluate(f=>{
      const {rivalCar:c}=probe().raceSession;
      c.x=f.x;
      c.z=f.z;
    },FINISH);
  }
  if (mission) {
    await button('Opakovat misi').waitFor({timeout:180000});
    await ready();
    assert.equal(await receipt(),undefined);
    assert.match(await page.locator('.kb-failure').innerText(),/Pořadatel dojel první/);
    assert.ok(await page.evaluate(()=>!__atc.player.inCar && !__atc.game.car && !probe().raceSession));
  } else await page.locator('.db-receipt[data-outcome=loss]:visible').waitFor();
  await shot('loss');
  console.log('NPC first',await receipt());
}
async function checkRaceMap() {
  await api();
  await wait(()=>__atc.navigation?.route?.length>1 && !__atc.navigation.partial);
  const read=()=>page.evaluate(()=>{
    const {worldMap,navigation}=__atc;
    const {x,z}=probe().raceSession.rivalCar;
    return {pin:worldMap.waypoint,destination:navigation.destination,points:navigation.route?.length,
      metres:navigation.remainingM,x,z};
  });
  const before=await read();
  console.log('GPS on departure',before);
  await page.keyboard.press('m');
  await wait(()=>__atc.worldMap.open);
  await page.evaluate(()=>__atc.worldMap.cancelWaypoint());
  await wait(({x,z})=>{
    const rival=probe().raceSession.rivalCar;
    return __atc.worldMap.waypoint && Math.hypot(rival.x-x,rival.z-z)>1;
  },before);
  const during=await read();
  await page.keyboard.press('m');
  await wait(()=>!__atc.worldMap.open);
  const after=await read();
  for (const sample of [before,during,after]) {
    for (const point of [sample.pin,sample.destination]) {
      assert.equal(point?.x,FINISH.x);
      assert.equal(point?.z,FINISH.z);
    }
    assert.ok(sample.points>1 && sample.metres>500);
  }
  console.log('GPS during and after M',during,after);
}
async function playerFirst() {
  if (mode==='fast') await checkRaceMap();
  await page.evaluate(f=>{
    const {game,world}=__atc;
    const h=-.83, x=f.x+Math.sin(h)*16,z=f.z+Math.cos(h)*16;
    world.terrain.ensure(x,z);
    Object.assign(game.car,{x,z,y:world.walkY(x,z),heading:h,speed:0});
  },FINISH);
  await wait(f=>__atc.world.terrain.ready(f.x,f.z) && __atc.scene.getObjectByName('dubina-finish')?.visible,FINISH);
  await page.waitForTimeout(1400);
  await shot('finish');
  if (mode==='fast') await page.evaluate(()=>{
    const {game,vitals}=__atc;
    // Prime the previous sample for this fixture. The engine runs the
    // entire crossing and handover without any further intervention.
    vitals.update(0,{onFoot:true});
    game.car.speed=38;
    vitals.update(0,{car:game.car});
    window.approachHP=vitals.hp();
    window.raceDeaths=[];
    vitals.onDown(reason=>window.raceDeaths.push(reason));
  });
  await page.keyboard.down('w');
  await wait(()=>!!document.querySelector('.db-ceremony, .db-receipt[data-outcome=win]'));
  await page.keyboard.up('w');
  await page.waitForTimeout(2700);
  await shot('ceremony');
  await page.waitForTimeout(2700);
  await shot('handover');
  await button('Pokračovat ve městě').waitFor({timeout:40000});
  await shot('win');
  if (mission) assert.equal(await page.evaluate(()=>__atc.tod),(await saved()).tod);
  if (mode==='fast') {
    const outcome=await page.evaluate(()=>({
      deaths:window.raceDeaths,hp:__atc.vitals.hp(),before:window.approachHP,down:__atc.vitals.down(),
    }));
    console.log('High-speed finish',outcome);
    assert.deepEqual(outcome.deaths,[]);
    assert.equal(outcome.hp,outcome.before);
    assert.equal(outcome.down,false);
  }
  console.log('Player first',await receipt());
  assert.equal((await receipt()).outcome,'win');
  await button('Pokračovat ve městě').click();
}

async function scenario() {
  await ready();
  const before=await snapshot();
  console.log('Before',before);
  assert.equal(before.local,!ordinary);
  assert.equal(before.character,'Zkušební jezdec');
  assert.equal(before.money,2891);
  if (mission) {
    await page.keyboard.press('p');
    await button('Kampaně').click();
    const story=await page.locator('.ph-missions').filter({hasText:'První jízda'}).innerText();
    assert.match(story,/dřív než on/);
    assert.doesNotMatch(story,/3:30|5\s?000/);
    await shot('phone');
    await page.keyboard.press('Escape');
  }
  await offer(420);
  await shot('offer');
  await button('Odmítnout').click();
  assert.equal((await saved()).money,2891);
  assert.equal(await receipt(),undefined);
  await offer(420);
  let old=await page.evaluate(()=>performance.timeOrigin);
  await page.locator('.db-bet .db-primary').click();
  if (mode!=='failure') await grid('first');
  let expected=2891;
  const win=!['failure','cancel','reload','free','loss'].includes(mode);
  if (mode==='loss') {
    await npcFirst();
    expected=0;
    await page.keyboard.press('Escape');
    await page.locator('.kb-failure').waitFor({state:'detached'});
  }
  if (mode==='reload') {
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('.atc-welcome:enabled').waitFor();
    assert.equal((await saved()).money,2471);
    console.log('Reload forfeited once.');
    return;
  }
  if (mode==='rematch' || mode==='free') {
    await npcFirst();
    expected=mission ? 0 : expected-420;
    assert.equal((await saved()).money,expected);
    if (mission) {
      const restored = await snapshot();
      assert.deepEqual(restored.car,before.car);
      assert.ok(Math.hypot(restored.pos.x-before.pos.x,restored.pos.z-before.pos.z)<.5);
      old=await page.evaluate(()=>performance.timeOrigin);
      await button('Opakovat misi').click();
      assert.equal(await page.evaluate(()=>probe().raceChoice?.organizerBet.stake),0);
    } else {
      await button('Nová sázka').click();
      assert.equal((await receipt()).outcome,'loss');
      await page.locator('.db-receipt input').fill('37');
      await page.locator('.db-receipt .db-primary').click();
    }
    await grid('second');
    if (!mission) {
      await page.keyboard.press('e');
      await button('Vzdát závod').click();
      await button('Odejít ze závodu').waitFor();
      expected-=37;
      assert.equal((await receipt()).delta,-37);
      await button('Odejít ze závodu').click();
    }
  }
  if (win) {
    await playerFirst();
    expected*=2;
  }
  await checkReturn(before,old,win,expected);
  if (mode==='free') {
    const station=await page.evaluate(()=>performance.timeOrigin);
    await offer(291);
    await page.locator('.db-bet .db-primary').click();
    await grid('third');
    await playerFirst();
    await checkReturn(before,station,true,expected+291);
  }
}
async function checkReturn(before,old,win,expected) {
  await wait(origin=>performance.timeOrigin!==origin,old,50000);
  const balance=(await saved()).money;
  assert.equal(balance,expected);
  console.log('Balance at navigation',balance);
  await ready();
  if (win) {
    await wait(()=>window.sawLens);
    await wait(()=>Number(document.querySelector('.db-lens')?.style.opacity || 0)<.1);
    await shot('return');
    await wait(()=>!probe().cityReveal && !document.querySelector('.db-lens'));
  }
  await page.waitForTimeout(600);
  const after=await snapshot();
  console.log('After',after);
  await shot(win ? 'city' : 'station');
  assert.equal(after.menu,false);
  assert.equal(after.lens,win);
  assert.equal(after.covered,win);
  if (win) assert.ok(after.arc.frames>0 && after.arc.high>after.arc.low+1);
  assert.equal(after.pending,null);
  assert.equal(after.ticket,undefined);
  assert.equal(after.money,expected);
  assert.equal(after.phase,win?'life':before.phase);
  if (win) assert.equal(after.won,true);
  for (const key of ['local','character','look','car','bag','season','weather','peds','walking']) assert.deepEqual(after[key],before[key],key);
  assert.ok(after.snow>0 && after.peds>0 && after.traffic>0);
  assert.ok(after.tod>.65 && after.tod<.85);
  const target=win?FINISH:host;
  assert.ok(Math.hypot(after.pos.x-target.x,after.pos.z-target.z)<10);
  assert.equal(await page.evaluate(()=>__atc.input.suspended?.() || false),false);
  await page.keyboard.press('p');
  await button('Kampaně').click();
  if (win) await button('Navigovat k Paláci · opakovat odvoz').waitFor();
  await page.keyboard.press('Escape');
  if (!win) {
    await offer(1);
    await button('Odmítnout').click();
  }
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'read-race-state',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.probe=()=>({raceChoice,raceSession,raceArrival,cityReveal,climate,sound:audioGraph(true)});';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:720}});
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,460));});
  page.on('console',m=>{
    if (/TypeError:|ReferenceError:|GPUValidationError/.test(m.text())) {
      if (!errors.length) console.error(m.text().slice(0,390));
      errors.push(m.text().slice(0,180));
      if (errors.length===3) page.close().catch(()=>{});
    } else if (/\[phase\]|\[welcome\]|\[Dubina\]/.test(m.text())) console.log(m.text().slice(0,390));
  });
  page.on('response',r=>{
    if (r.request().resourceType()==='script' && r.status()>=400) console.warn('Module',new URL(r.url()).pathname);
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(),u=req.url();
    if (u.includes('/dubina-v1/')) requests.push([req.method(),u.split('/').pop()]);
    if (mode==='failure' && u.includes('/organizer-run.js')) return route.abort();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || u.includes('/local-assets/') || !['HEAD','GET'].includes(req.method())) return route.abort();
    return route.continue();
  });
  await page.addInitScript(({slot,mission,host})=>{
    const timer=setInterval(()=>{
      const a=window.__atc;
      console.log('[phase]',Math.round(performance.now()/1000),document.getElementById('enter-label')?.textContent,
        a?.graphicsApi,a?.game.mode,a?.career?.kubaCampaign()?.phase);
      if (a?.game.mode==='play' && a?.graphicsApi==='webgpu') clearInterval(timer);
    },12000);
    window.sawMenu=window.sawLens=window.covered=false;
    window.cityArc={frames:0,high:null,low:null};
    function cameraFrame(){
      const a=window.__atc;
      if (!document.querySelector('.db-lens')) return;
      if (a?.graphicsApi==='webgpu' && window.probe?.().cityReveal) {
        const arc=window.cityArc, y=a.camera.position.y;
        arc.frames++;
        arc.low=Math.min(arc.low ?? y,y);
        arc.high=Math.max(arc.high ?? y,y);
      }
      requestAnimationFrame(cameraFrame);
    }
    new MutationObserver(()=>{
      window.sawMenu ||= !!document.getElementById('atc-menu');
      if (!window.sawLens && document.querySelector('.db-lens')) {
        window.sawLens=true;
        requestAnimationFrame(cameraFrame);
      }
      window.covered ||= document.documentElement?.classList.contains('db-returning') || false;
    }).observe(document,{subtree:true,childList:true});
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded','1');
    localStorage.setItem(slot,JSON.stringify({v:3,money:2891,played:147,savedAt:10,tod:.72,look:'1-m06-m06',
      freeCharacter:{name:'Zkušební jezdec',realistic:true},
      pos:{x:host.x,z:host.z-2.1,h:Math.PI},car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:mission?'station':'life',revision:'fixture',kuba:{outcome:'delivered',paid:true},
        next:mission?{}:{completed:true,won:true,offered:true}}}));
    localStorage.setItem(slot==='atc-save-free'?'atc-bag-free':slot+'-bag','{"voda":2}');
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'winter',weather:'snow',volume:.3,v:2}));
  },{slot,mission,host});
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  console.log('Selected scenario',mode);
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:60000});
  const profile=page.locator('.fp-profile[aria-label="Zkušební jezdec"]');
  if (await profile.isVisible()) await profile.click();
  await button('Pokračovat, kde jsem skončil').click();
  await scenario();
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS',mode,'No leaderboard requests');
} catch (error) {
  await shot('debug').catch(()=>{});
  console.error('Failure',mode,await page?.evaluate(()=>document.body.innerText.slice(-650)).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
