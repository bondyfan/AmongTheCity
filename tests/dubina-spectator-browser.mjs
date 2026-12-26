// Run via atc-heavy. One local game page, with synthetic runs and no public
// network. Set PLAYWRIGHT_MODULE if playwright-core is outside the checkout.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { START, FINISH, formatTime, validTrace } from '../server-city/races/course.js';
import { sample } from '../js/race/timing.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run with atc-heavy');
const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out=process.env.CAPTURE_DIR;
const mobile=!!process.env.TOUCH;
const h=-.83;
function ghost(name,ms,bestMs,side) {
  const trace=[], id=crypto.randomUUID();
  const approach={x:FINISH.x+Math.sin(h)*26,z:FINISH.z+Math.cos(h)*26};
  const points=[
    [0,START.x,START.z,START.heading],[9000,80,-124+side,START.heading],
    [94000,approach.x,approach.z,h],[ms-200,FINISH.x+Math.sin(h)*8.4,FINISH.z+Math.cos(h)*8.4,h],
    [ms,FINISH.x+Math.sin(h)*7.9,FINISH.z+Math.cos(h)*7.9,h],
  ];
  for (let i=1;i<points.length;i++) {
    const [a,x,z,heading]=points[i-1], [b,u,v]=points[i];
    for (let t=a;t<b;t+=200) {
      const k=(t-a)/(b-a);
      trace.push(sample({x:x+k*(u-x),z:z+k*(v-z),y:221,heading},t));
    }
  }
  trace.push(sample({x:points.at(-1)[1],z:points.at(-1)[2],y:221,heading:h},ms));
  assert.ok(validTrace(trace));
  return {id,name,trace,ms,bestMs};
}
const rival=ghost('Bára',108000,89700,2), own=ghost('Petr',113000,113000,-2);
const submissions=[], errors=[];
let server,browser,page,release;
const capture=async name=>{
  if (out && await page.evaluate(()=>window.__atc?.graphicsApi==='webgpu'))
    await page.screenshot({path:out+'/'+(mobile?'touch-':'')+name+'.jpg',quality:90,timeout:12000});
};
try {
  // Expose the session to this test page only. No instrumentation in the game.
  server=await createServer({server:{host:'127.0.0.1',port:5428,strictPort:true,hmr:false,watch:null},
    logLevel:'error',plugins:[{name:'dubina-test',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.dubinaTest=()=>({session:raceSession,choice:raceChoice});';
    }}]});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio']});
  page=await browser.newPage({viewport:mobile?{width:844,height:390}:{width:1180,height:740},
    hasTouch:mobile,isMobile:mobile,serviceWorkers:'block'});
  page.setDefaultTimeout(25000);
  await page.routeWebSocket('**/*',()=>{});
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{ if (m.type()==='error' && !m.text().includes('Failed to load resource')) console.log(m.text().slice(0,260)); });
  await page.route('**/*',async route=>{
    const req=route.request(), u=req.url();
    if (/\/local-assets\/|\/assets\/loading\/|\/radio\/.*\.(mp3|ogg)/.test(u)) return route.abort();
    if (u.startsWith('https://among-the-city-races.digifycz.workers.dev/dubina-v1/')) {
      const payload=req.postDataJSON();
      const action=u.split('/').pop();
      let json;
      if (action==='board') json={top:[],best:{id:own.id,name:own.name,ms:own.ms,rank:1}};
      if (action==='replay') json=payload.id===rival.id?rival:own;
      if (action==='start') json={ticket:crypto.randomUUID()};
      if (action==='finish') {
        submissions.push(payload);
        console.log('Local finish',submissions.length,payload.trace.at(-1),validTrace(payload.trace));
        if (submissions.length===2) await new Promise(resolve=>{release=resolve;});
        json={runId:crypto.randomUUID(),top:[],best:null};
      }
      return route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*'}});
    }
    if (u.includes('/health') || u.includes('/account/')) return route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':'*'}});
    return u.startsWith(url) ? route.continue() : route.abort();
  });
  await page.addInitScript(()=>{
    for (const key of ['atc-settings','atc-settings-mobile']) {
      localStorage.setItem(key,JSON.stringify({preset:'low',volume:0,graphicsApi:'webgpu',v:2}));
    }
  });
  await page.goto(url+'?devmode&people=off#dubina/'+rival.id,{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.db-primary:enabled').waitFor({timeout:60000});
  await page.locator('.db-input').fill('Petr');
  await page.getByText('Autorádio',{exact:true}).click();
  await page.locator('.db-primary').click();
  await page.waitForFunction(()=>window.dubinaTest?.().session && window.__atc?.graphicsApi==='webgpu',null,{timeout:160000});
  console.log('Graphics API',await page.evaluate(()=>__atc.graphicsApi));
  const heights=await page.evaluate(async finish=>{
    const {world,game}=__atc;
    const y=world.surfaceY(finish.x,finish.z).y;
    const {choice}=dubinaTest();
    for (const run of [choice.rival,await choice.personal]) {
      for (const row of run.trace) {
        const k=Math.max(0,Math.min(1,(row[0]-9000)/85000));
        row[3]=Math.round(10*(game.car.y*(1-k)+y*k));
      }
    }
    return [game.car.y,y];
  },FINISH);
  console.log('Game ready',heights);
  const started=async()=>{
    const before=Date.now();
    await page.waitForFunction(()=>!dubinaTest().session.locked,null,{timeout:35000});
    console.log('Unlocked after',Date.now()-before,'ms');
  };
  await started();
  await page.waitForFunction(()=>document.querySelectorAll('.db-tag:not([hidden])').length===2);
  await page.waitForTimeout(1200);
  await capture('drive');
  const tags=await page.locator('.db-tag:visible').evaluateAll(nodes=>nodes.map(n=>[n.textContent,n.getBoundingClientRect().toJSON()]));
  console.log('Names',tags.map(t=>t[0]));
  assert.equal(tags.length,2);
  const [a,b]=tags.map(t=>t[1]);
  assert.ok(a.right<=b.left || b.right<=a.left || a.bottom<=b.top || b.bottom<=a.top);
  const hint=await page.evaluate(()=>document.querySelector('.car-camera-hint')?.getBoundingClientRect().toJSON());
  if (hint) for (const tag of [a,b]) assert.ok(tag.top>hint.bottom || tag.right<hint.left || tag.left>hint.right);
  await page.keyboard.press('e');
  await page.getByText('Skrýt mého ducha',{exact:true}).click();
  await page.waitForFunction(()=>dubinaTest().session.mapGhosts.length===1);
  await page.keyboard.press('e');
  await page.getByText('Zobrazit mého ducha',{exact:true}).click();
  await page.waitForFunction(()=>dubinaTest().session.mapGhosts.length===2);

  // Fast forward only the middle of the course with scripted player poses.
  // Leave the actual final drive, physics, gate and recording to the game.
  async function approach(target) {
    await page.evaluate(({finish,h,target})=>{
      const {game,traffic,world}=__atc, {session}=dubinaTest(), car=game.car;
      const elapsed=Math.round((traffic.now()-10170)*1000);
      const n=Math.floor((target-elapsed)/50);
      const x=car.x,z=car.z,y=car.y;
      const tx=finish.x+Math.sin(h)*13, tz=finish.z+Math.cos(h)*13;
      const ty=world.surfaceY(tx,tz).y;
      for (let i=1;i<=n;i++) {
        const k=i/n;
        Object.assign(car,{x:x+(tx-x)*k,z:z+(tz-z)*k,y:y+(ty-y)*k,heading:h,speed:0});
        session.updateTraffic(.05);
        session.update();
        if (session.locked) throw Error('Run ended before the gate');
      }
    },{finish:FINISH,h,target});
    await page.waitForTimeout(950);
    await page.evaluate(()=>{__atc.game.car.speed=8;});
    await page.locator('.db-watch:visible,.db-card:visible').waitFor();
    await page.waitForTimeout(180);
  }
  await approach(97000);
  const watch=page.locator('.db-watch');
  console.log('First finish',await watch.innerText());
  assert.equal(submissions.length,1);
  const first=submissions[0].trace.at(-1)[0];
  assert.ok(first>97000 && first<rival.ms);
  assert.match(await watch.innerText(),/Bára/);
  assert.match(await watch.innerText(),/1:29,70/);
  const checkView=()=>page.evaluate(()=>{
    const {game,scene,camera,player}=__atc, p=dubinaTest().session.spectatorFocus;
    const dist=Math.hypot(p.x-camera.position.x,p.z-camera.position.z);
    const gate=scene.getObjectByName('dubina-finish');
    const fans=scene.getObjectByName('dubina-fans');
    if (!fans?.visible || fans.position.distanceTo(gate.position)>1) throw Error('Missing finish crowd');
    const onTrack=['dubina-personal','dubina-replay'].some(id=>{
      const mesh=scene.getObjectByName(id);
      return mesh.visible && Math.hypot(mesh.position.x-p.x,mesh.position.z-p.z)<.001;
    });
    if (!gate.visible || !onTrack || Math.abs(dist-8.6)>.01 || p.x<3300) throw Error('Lost spectator focus');
    return [game.car.x,game.car.z,player.pos.x,player.pos.z,document.querySelector('.db-hud strong').textContent];
  });
  const frozen=await checkView();
  assert.equal(frozen[4],formatTime(first));
  assert.deepEqual(submissions[0].trace.at(-1).slice(1,3),frozen.slice(0,2).map(x=>Math.round(x*10)));
  await page.evaluate(()=>{
    for (let n=0;n<12;n++) window.dispatchEvent(new KeyboardEvent('keydown',{code:n%2?'ArrowLeft':'ArrowRight'}));
  });
  assert.match(await watch.innerText(),/Bára/);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  assert.match(await watch.innerText(),/Petr/);
  assert.ok((await watch.innerText()).includes(formatTime(own.ms)));
  assert.deepEqual(await checkView(),frozen);
  const swap=watch.locator('button').first();
  if (mobile) await swap.tap(); else await swap.click();
  assert.match(await watch.innerText(),/Bára/);
  await page.waitForTimeout(1700);
  await capture('watch');
  assert.deepEqual(await checkView(),frozen);
  await page.waitForFunction(()=>document.querySelector('.db-watch-info.is-own') && document.querySelector('.db-watch-controls button').hidden,null,{timeout:55000});
  assert.deepEqual(await checkView(),frozen);
  await capture('gold');
  await page.locator('.db-card:visible .db-share').waitFor({timeout:35000});
  assert.equal(await page.locator('.db-time').innerText(),formatTime(first));
  assert.equal(submissions.length,1);
  console.log('Automatic change and results',frozen);
  await page.getByText('Jet znovu',{exact:true}).click();
  await started();
  assert.ok((await page.locator('.db-personal:visible').innerText()).includes(formatTime(first)));
  await approach(101000);
  assert.equal(submissions.length,2);
  assert.equal(await watch.locator('button:visible').count(),2);
  if (mobile) await watch.getByText('Znovu · R').tap(); else await page.keyboard.press('r');
  release();
  await started();
  assert.equal(await watch.count(),0);
  assert.equal(await page.locator('.db-card:visible').count(),0);
  assert.ok(await page.evaluate(()=>__atc.game.car.x<20 && __atc.game.car.mesh.visible));
  console.log('Restart with pending upload passed');
  await approach(111000);
  assert.equal(await watch.count(),0);
  await page.locator('.db-card:visible .db-share').waitFor();
  assert.equal(submissions.length,3);
  assert.equal(new Set(submissions.map(s=>s.ticket)).size,3);
  assert.ok(submissions.every(s=>validTrace(s.trace)));
  assert.equal(await page.locator('.db-time').innerText(),formatTime(submissions[2].trace.at(-1)[0]));
  await capture('results');
  console.log('Direct results, distinct tickets and valid traces',submissions.length);
  await page.getByText('Jet znovu',{exact:true}).click();
  await started();
  await approach(95500);
  if (mobile) await watch.getByText('Výsledky · E').tap(); else await page.keyboard.press('e');
  await page.locator('.db-card:visible .db-share').waitFor();
  assert.equal(await watch.count(),0);
  assert.equal(submissions.length,4);
  assert.equal(new Set(submissions.map(s=>s.ticket)).size,4);
  assert.ok(submissions.every(s=>validTrace(s.trace)));
  assert.equal(await page.locator('.db-time').innerText(),formatTime(submissions[3].trace.at(-1)[0]));
  console.log('Early results passed');
  assert.deepEqual(errors,[]);
} catch (error) {
  console.error(error);
  if (page) {
    console.error((await page.locator('body').innerText({timeout:3000}).catch(()=>'')).slice(-500));
    await capture('error').catch(()=>{});
  }
  process.exitCode=1;
} finally {
  release?.();
  await browser?.close();
  await server?.close();
}
