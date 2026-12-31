// One disposable, offline Pardubice game. No test accounts or leaderboard.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { START, FINISH } from '../server-city/races/course.js';
import { PAVEMENT } from '../js/welcome/kuba/route.js';
import { STATION_DROPOFF as stop, STATION_HOST as host } from '../js/welcome/station-meet.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const race = process.env.RACE;
const touch = !!process.env.TOUCH;
const drive = !!process.env.CAR;
const friends = !!process.env.FRIENDS;
const top=Array.from({length:20},(_,i)=>({id:crypto.randomUUID(),name:'Test '+(i+1),ms:99000+i*500}));
const requested = process.env.PHASE || 'explore';
const outcome = process.env.OUTCOME ?? (['station','life'].includes(requested) ? 'delivered' : undefined);
const phase = ['missed','declined'].includes(outcome) ? 'explore' : requested;
let scenario = 'board';
let server, browser, page;
const errors = [];
const shot = async name => {
  assert.equal(await page.evaluate(()=>window.__atc?.graphicsApi),'webgpu');
  if (dir) await page.screenshot({path:join(dir,name+'.jpg'),quality:92});
};
try {
  if (dir) await mkdir(dir,{recursive:true});
  const ready = phase => page.waitForFunction(phase => window.__atc?.game.mode==='play' &&
    !document.getElementById('enter-overlay') && __atc.career.welcome()?.phase===phase &&
    __atc.graphicsApi==='webgpu' && document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device &&
    __atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,phase,{timeout:285000});
  const verify = async (phase, money = 2891) => {
    await ready(phase);
    const data = await page.evaluate(()=>{
      const {career,wallet,player}=__atc;
      const {kind,color,fuel,damage}=career.debug.garage.snapshot();
      return {kind,color,fuel,damage,money:wallet.money(),pos:player.pos,api:__atc.graphicsApi};
    });
    const {pos,api,...saved}=data;
    assert.equal(api,'webgpu');
    console.log(phase,data);
    assert.deepEqual(saved,{kind:'fabia',color:0xab7635,fuel:drive?saved.fuel:19,damage:.13,money});
    assert.ok(saved.fuel>18.8 && saved.fuel<=19);
  };
  server = await createServer({server:{host:'127.0.0.1',port:5482,hmr:false,watch:null},logLevel:'error',
    plugins:[{name:'observe-next',transform(code,id) {
      if (id.endsWith('/js/main.js')) return code+'\nwindow.currentRace=()=>raceSession;';
      if (id.endsWith('/js/welcome/flow.js')) return code.replace('startRace(choice) {',
        'startRace(choice) { window.starts.push([state.phase,choice.name,choice.musicMode,choice.soundtrack===null,choice.personal instanceof Promise]); if(window.refuse)return false;');
      // Delay only the new module for an unobstructed baseline in the same game.
      if (!race && id.endsWith('/js/welcome/next/index.js')) return code.replace('export function mount(ctx)', 'function run(ctx)')+
        '\nexport function mount(ctx){let m;window.meetOn=()=>{m=run(ctx)};return {update:t=>m?.update(t),afterCamera:t=>m?.afterCamera(t),use:()=>m?.use(),dispose:()=>m?.dispose()}}';
    }}]});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch ? {width:844,height:390} : {width:1280,height:720}});
  page.on('pageerror', e => { errors.push(e.message); console.error((e.stack||e.message).slice(0,400)); });
  page.on('response', r=>{
    if (r.url().startsWith(url) && r.request().resourceType()==='script' && r.status()>=400)
      console.error('Module',r.status(),new URL(r.url()).pathname);
  });
  page.on('requestfailed', r=>{
    if (r.url().startsWith(url) && r.resourceType()==='script') console.warn('Module',new URL(r.url()).pathname,r.failure());
  });
  page.on('console',m=>{ if(/\[welcome\]|\[phase\]|WebGPU:|GPUValidationError/.test(m.text())) console.log(m.text().slice(0,320)); });
  await page.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (u.includes('/local-assets/') || u.includes('/assets/loading/')) return route.abort();
    if (u.includes('/dubina-v1/')) {
      const replay=friends && u.endsWith('/replay');
      if ((!u.endsWith('/board') && !replay) || scenario==='offline') return route.abort();
      const best=friends ? {...top[2],rank:3} : null;
      let json=scenario==='legacy' ? {top,best:null} : scenario==='empty' ?
        {top:[],best:null,finisherCount:0} : {top,best,finisherCount:25};
      if (replay && route.request().method()==='POST') {
        const row=top.find(r=>r.id===route.request().postDataJSON().id);
        json={...row,trace:Array.from({length:101},(_,i)=>[row.ms*i/100,
          Math.round(START.x*10+(FINISH.x-START.x)*i/10),Math.round(START.z*10+(FINISH.z-START.z)*i/10),2210,0])};
      }
      return route.fulfill({json,headers:{'Access-Control-Allow-Origin':'*',
        'Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'POST, OPTIONS'}});
    }
    return u.startsWith(url) ? route.continue() : route.abort();
  });
  await page.addInitScript(({host,stop,phase,outcome,drive})=>{
    const timer=setInterval(()=>{
      const a=window.__atc;
      console.log('[phase]',Math.round(performance.now()/1000),document.getElementById('enter-label')?.textContent,
        a?.graphicsApi,a?.game.mode,a?.career?.welcome()?.phase,window.framesDrawn);
      if (a?.game.mode==='play' && a?.graphicsApi==='webgpu') clearInterval(timer);
    },12000);
    window.starts=[];
    window.framesDrawn=0;
    const get=GPUCanvasContext.prototype.getCurrentTexture;
    GPUCanvasContext.prototype.getCurrentTexture=function(...args) {
      if (this.canvas.id==='atc-webgpu') window.framesDrawn++;
      return get.apply(this,args);
    };
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared','1');
    const bay={x:stop.x-12,z:stop.z-.26,h:-Math.PI/2-.022};
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2891,played:147,savedAt:10,
      pos:drive ? {...bay,z:bay.z-1.8} : {x:stop.x-4,z:stop.z,h:Math.atan2(stop.x-4-host.x,stop.z-host.z)},
      car:{kind:'fabia',color:0xab7635,...(drive ? bay : {x:35,z:-114,h:0}),fuel:19,damage:.13},
      welcome:{v:1,phase,revision:'fixture',kuba:{outcome},next:phase==='life'?{completed:true}:{}}}));
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,JSON.stringify({preset:'low',mouseLook:false,graphicsApi:'webgpu',
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  },{host,stop,phase,outcome,drive});
  await page.goto(url+'?devmode'+(friends?'#dubina/'+top[0].id:''),{waitUntil:'domcontentloaded',timeout:85000});
  if (friends) {
    await page.getByText('Závodit proti Test 1',{exact:true}).waitFor({timeout:115000});
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.db-entry:visible').count(),0);
    console.log('Direct challenge opened and dismissed');
  }
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil'}).click();
  console.log('Welcome selected');
  await verify(phase);
  const checkMap=async()=>{
    await page.waitForFunction(()=>__atc.worldMap.markers.filter(m=>m.label?.startsWith('Na Dubinu!')).length===1);
    await page.evaluate(async host=>{
      const start=performance.now();
      while (performance.now()-start<1800) {
        await new Promise(requestAnimationFrame);
        for(const map of [__atc.worldMap,__atc.minimap]) {
          const marks=map.markers.filter(m=>m.label?.startsWith('Na Dubinu!'));
          if (marks.length!==1 || marks[0].x!==host.x || marks[0].z!==host.z) throw Error('Station marker lost');
        }
      }
    },host);
    const kinds=await page.evaluate(()=>[...new Set(__atc.worldMap.markers.map(m=>m.kind))]);
    console.log('map',kinds);
    for(const k of ['club','airport','story','arena']) assert.ok(kinds.includes(k));
  };
  async function driveUp() {
    await page.keyboard.press('e');
    await page.waitForFunction(()=>__atc.game.car?.owned && !__atc.player.doorAnim,null,{timeout:13000});
    if (await page.evaluate(()=>__atc.game.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
    await page.waitForFunction(()=>__atc.game.car.ignition==='running');
    await shot('aisle');
    await page.keyboard.down('w');
    try { await page.waitForFunction(p=>__atc.game.car.x>p.x-8,stop,{timeout:10000}); }
    finally { await page.keyboard.up('w'); }
    await page.waitForFunction(p=>__atc.game.car.x>p.x-3.1,stop,{timeout:10000});
    await page.keyboard.down('Space');
    await page.waitForFunction(()=>Math.abs(__atc.game.car.speed)<.15);
    await page.keyboard.up('Space');
    await page.waitForTimeout(700);
    const result=await page.evaluate(({host,stop})=>{
      const {x,z,heading:h}=__atc.game.car;
      const rect=document.querySelector('.wn-organizer').getBoundingClientRect();
      return {x,z,h,stopDistance:Math.hypot(x-stop.x,z-stop.z),
        right:(host.x-x)*Math.cos(h)-(host.z-z)*Math.sin(h),
        labelX:(rect.x+rect.width/2)/innerWidth,panel:!!document.body.dataset.panelOpen};
    },{host,stop});
    console.log('arrival',result);
    await shot('arrival');
    assert.ok(result.stopDistance<3.8 && result.right>2 && result.labelX>.5 && result.labelX<1 && !result.panel);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting);
    // Walk round the front bumper via the normal analogue control.
    await page.evaluate(async ({host,bay})=>{
      const {player,input:{touch}}=__atc;
      const limit=performance.now()+11000;
      try {
        for(const target of [{x:bay.x+3.45,z:player.pos.z},host]) {
          while(performance.now()<limit) {
            const dx=target.x-player.pos.x,dz=target.z-player.pos.z,d=Math.hypot(dx,dz);
            if (d<(target===host?1.65:.4)) break;
            const h=__atc.cam().camYaw, c=Math.cos(h), s=Math.sin(h);
            Object.assign(touch,{active:true,mx:(dx*c-dz*s)/d,mz:(dx*s+dz*c)/d});
            await new Promise(requestAnimationFrame);
          }
        }
      } finally { touch.active=false; }
    },{host,bay:result});
  }
  const approach=async()=>{
    await page.waitForFunction(()=>!!__atc.scene.getObjectByName('dubina-organizer'));
    if (drive) await driveUp();
    else await page.keyboard.down('w');
    try { await page.getByText('Oslovit',{exact:true}).waitFor({timeout:8500}); }
    finally { await page.keyboard.up('w'); }
    await page.waitForTimeout(330);
    console.log('approach',await page.evaluate(()=>[__atc.player.pos,document.querySelector('.wn-strip').textContent]));
    await shot('host');
  };
  const ask=async()=>{
    if(touch) await page.getByText('Oslovit',{exact:true}).tap();
    else await page.keyboard.press('e');
    await page.locator('.db-card').waitFor({timeout:6500});
    assert.match(await page.locator('.db-challenge').textContent(),/Poraz mě/);
    await page.getByText('Časovka, žebříček a přátelé',{exact:true}).click();
    assert.equal(await page.locator('.atc-pn-back.atc-open').count(),1);
    await page.waitForFunction(()=>!document.querySelector('.db-finishers').textContent.startsWith('Načítám'));
    console.log(scenario,await page.locator('.db-finishers').textContent());
  };
  if (!race) {
    await page.waitForFunction(()=>window.meetOn,null,{timeout:45000});
    await page.evaluate(async ({host,stop})=>{
      const clock = await import('/js/worldclock.js');
      clock.overrideTod(.55); clock.overrideSky(.55);
      const {camera,world}=__atc;
      const base=world.walkY(stop.x,stop.z);
      const update=camera.updateMatrixWorld;
      camera.updateMatrixWorld=function(...args) {
        if(window.view) {
          const [x,y,z,tx,ty,tz]=view;
          this.position.set(x,base+y,z);
          this.lookAt(tx,base+ty,tz);
        }
        return update.apply(this,args);
      };
      window.view=[stop.x-2,2.65,stop.z-3.8,host.x,1.2,host.z+1.6];
    },{host,stop});
    for (const label of ['before','after']) {
      if (label==='after') await page.evaluate(()=>window.meetOn());
      await page.waitForTimeout(3200);
      const fps=await page.evaluate(async ()=>{
        const start=performance.now(), n=window.framesDrawn;
        await new Promise(resolve=>setTimeout(resolve,3000));
        return {api:__atc.graphicsApi,frames:window.framesDrawn-n,fps:(window.framesDrawn-n)*1000/(performance.now()-start),
          camera:__atc.camera.position.toArray(),dimensions:[document.querySelector('#atc-webgpu').width,document.querySelector('#atc-webgpu').height]};
      });
      console.log(label,fps);
      await shot(label);
    }
    const bank=await page.evaluate(()=>[__atc.scene.getObjectByName('welcome-dubina')?.children.length,
      __atc.parked.filter(c=>[0x00a494,0xe6482e].includes(c.color)).map(c=>c.kind)]);
    console.log('meet',bank);
    console.log('station cars',await page.evaluate(p=>__atc.parked.filter(c=>Math.hypot(c.x-p.x,c.z-p.z)<20)
      .map(c=>[c.kind,c.x,c.z,c.parkIdx,c._lot]),stop));
    assert.deepEqual(bank,[8,['bmw','golf4']]);
    await checkMap();
    await page.evaluate(()=>{window.view=null;});
    await page.keyboard.press('m');
    await page.waitForFunction(()=>__atc.worldMap.open);
    await page.waitForTimeout(1000);
    await shot('map');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!__atc.worldMap.open);
    await verify(phase);
    await approach();
    await ask();
    assert.match(await page.locator('.db-finishers').textContent(),/30 dní · 25/);
    assert.equal(await page.locator('.db-row').count(),20);
    await page.waitForTimeout(500);
    await shot('offer');
    const box=await page.locator('.db-card').boundingBox();
    await page.mouse.move(box.x+22,box.y+22);
    await page.mouse.down();
    await page.mouse.move(30,40);
    await page.mouse.up();
    assert.ok(await page.locator('.db-card').isVisible());
    await page.evaluate(()=>{
      const bg=document.querySelector('.db-card').parentNode;
      for (const type of ['pointerdown','pointercancel','pointerup','click'])
        bg.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:6,clientX:25,clientY:20}));
    });
    assert.ok(await page.locator('.db-card').isVisible());
    await page.keyboard.press('Escape');
    scenario='legacy';
    await ask();
    assert.match(await page.locator('.db-finishers').textContent(),/není dostupný/);
    await page.mouse.click(30,40);
    scenario='empty';
    await ask();
    assert.match(await page.locator('.db-finishers').textContent(),/30 dní · 0/);
    await page.keyboard.press('Escape');
    scenario='offline';
    await ask();
    assert.match(await page.locator('.db-finishers').textContent(),/není dostupný/);
    await page.locator('.db-music').getByText('Autorádio',{exact:true}).click();
    await page.locator('.db-input').fill('Petr');
    await page.evaluate(()=>window.refuse=true);
    await page.locator('.db-primary').click();
    assert.equal(await page.locator('.db-input').inputValue(),'Petr');
    assert.deepEqual(await page.evaluate(()=>window.starts),[[phase,'Petr','radio',true,true]]);
    await shot('offline-refusal');
    await page.keyboard.press('Escape');
    await verify(phase);
    await page.keyboard.down('s');
    try { await page.getByText('Oslovit',{exact:true}).waitFor({state:'hidden',timeout:5000}); }
    finally { await page.keyboard.up('s'); }
  } else {
    await checkMap();
    await approach();
    if (!friends) scenario='offline';
    await ask();
    if (friends) {
      await page.getByRole('button',{name:'Vyzvat hráče Test 1',exact:true}).click();
      await page.getByText('Závodit proti Test 1',{exact:true}).waitFor();
      await page.locator('.db-personal').filter({hasText:'pojede s tebou'}).waitFor();
    }
    await page.locator('.db-music').waitFor();
    await page.locator('.db-music').getByText('Autorádio',{exact:true}).click();
    await page.locator('.db-input').fill('Petr');
    await shot('radio');
    const start=page.getByText(friends?'Závodit proti Test 1':'Start závodu',{exact:true});
    if (touch) await start.tap(); else await start.click();
    await page.waitForFunction(()=>window.currentRace?.() && !currentRace().locked,null,{timeout:65000});
    const handoff=await page.evaluate(()=>({starts:window.starts,api:__atc.graphicsApi,car:__atc.game.car?.kind}));
    console.log('handoff',handoff);
    assert.deepEqual(handoff,{starts:[[phase,'Petr','radio',true,true]],api:'webgpu',car:'octavia'});
    if (friends) {
      const ghosts=await page.evaluate(()=>currentRace().mapGhosts.map(g=>g.run.id));
      assert.deepEqual(ghosts,[top[0].id,top[2].id]);
      console.log('Ghosts',ghosts.length);
    }
    await shot('race');
    assert.equal(await page.locator('.wn-strip').count(),0);
    await page.keyboard.press('e');
    await page.getByText('Zpět k nádraží',{exact:true}).waitFor();
    await shot('early');
    if (race==='early') {
      await page.getByText('Zpět k nádraží',{exact:true}).click();
      await verify(phase);
      await checkMap();
      await page.getByText('Oslovit',{exact:true}).waitFor();
      await shot('returned');
    } else {
      await page.getByText('Pokračovat',{exact:true}).click();
      // Exercise the real recorder and validator offline with synthetic poses.
      await page.evaluate(f=>{
        const session=currentRace(),car=__atc.game.car;
        const {x,z}=car;
        for(let i=1;i<=480 && !session.locked;i++) {
          Object.assign(car,{x:x+(f.x-x)*i/480,z:z+(f.z-z)*i/480,speed:0});
          session.updateTraffic(.2);
          session.update();
        }
      },FINISH);
      await page.getByText('Pokračovat ve městě',{exact:true}).waitFor();
      assert.equal(await page.locator('.db-mission-result').count(),0);
      await shot('finish');
      await page.getByText('Pokračovat ve městě',{exact:true}).click();
      await verify(phase,2891);
      const pos=await page.evaluate(()=>__atc.player.pos);
      assert.ok(Math.hypot(pos.x-FINISH.x,pos.z-FINISH.z)<10);
      await checkMap();
      await shot('city');
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('atc-welcome-race')),null);
    }
  }
  assert.equal(await page.evaluate(()=>__atc.career.welcome().kuba.outcome),outcome);
  if (race==='finish' && ['missed','declined'].includes(outcome)) {
    await page.keyboard.press('p');
    await page.locator('.ph-app').filter({hasText:'Zprávy'}).click();
    await page.getByRole('button',{name:'Navigovat ke Kubovi'}).click();
    assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),PAVEMENT);
    assert.equal(await page.evaluate(()=>__atc.career.welcome().phase),'explore');
    assert.equal(await page.locator('.kb-trip').count(),0);
    await shot('retry');
    assert.equal(await page.evaluate(()=>__atc.wallet.money()),2891);
    console.log('retry',await page.evaluate(()=>__atc.career.welcome().kuba));
  }
  if (!race && phase==='life' && outcome==='delivered') {
    await page.getByText('Tipy na cestu',{exact:true}).click({timeout:30000});
    await shot('life-pass');
    await page.locator('.wn-place').filter({hasText:'Palác Pardubice'}).click();
    await page.waitForFunction(()=>__atc.worldMap.waypoint?.x>950 && __atc.worldMap.waypoint?.x<964);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('atc-save-free-welcome')).welcome.next.offered),true);
    console.log('navigation',await page.evaluate(()=>__atc.worldMap.waypoint));
  }
  assert.deepEqual(errors,[]);
} catch (error) {
  if (page && !String(error).includes('285000ms')) {
    console.log(await page.evaluate(()=>[window.__atc?.graphicsApi,window.__atc?.player?.pos,window.__atc?.cam(),window.starts,document.body.innerText.slice(-450)]).catch(()=>{}));
    await shot('failed').catch(()=>{});
  }
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
