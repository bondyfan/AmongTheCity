// Opt in under atc-heavy with ATC_TRANSIT_BROWSER=1. One local WebGPU game,
// a disposable profile, local account responses and the existing shared clock seam.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const guest=process.env.ATC_TRANSIT_GUEST==='1';
const direct=process.env.ATC_TRANSIT_DOOR==='1';
const dir=process.env.CAPTURE_DIR;
test('WebGPU gameplay: MHD launcher, line 16, boarding, alighting and '+(guest?'guest controls':'Premium'), {
  skip:process.env.ATC_TRANSIT_BROWSER!=='1',
},async t=>{
  assert.ok(process.env.ATC_HEAVY_SLOT,'Run via atc-heavy');
  const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer }=await import('vite');
  const cacheDir=await mkdtemp(join(tmpdir(),'atc-transit-'));
  let browser,server,page,verified=false,completed=false;
  t.after(async()=>{
    try {
      if (verified && !completed) console.log('State',await page.evaluate(()=>{
        checkGPU();
        const {phone,player,career,traffic}=__atc, car=traffic._pool.get(window.busKey)?.car;
        return {ready:career.dressingReady(),phase:career.kubaCampaign()?.phase,position:player.pos,
          panel:document.body.dataset.panelOpen,phone:phone.isOpen && phone.screen?.title,
          text:phone.panel.card.innerText.slice(0,600),apps:[...document.querySelectorAll('[data-app]')].map(e=>e.dataset.app),
          ride:player.transitRide?.key,bus:car && [car.x,car.z,car.speed,car.ai.atStop,car.ai.standT]};
      }).catch(e=>e.message));
      if (verified && dir) {
        await mkdir(dir,{recursive:true});
        const data=await page.evaluate(()=>{checkGPU();return window.tripCheck}).catch(()=>null);
        if (data) {
          const {shots,...info}=data;
          console.log('Door check',info);
          for(const [label,src] of Object.entries(shots))
            await writeFile(join(dir,label+'.jpg'),Buffer.from(src.split(',')[1],'base64'));
        }
      }
    } finally {
      await page?.close().catch(()=>{});
      await browser?.close().catch(()=>{});
      await server?.close();
      await rm(cacheDir,{recursive:true,force:true});
    }
  });
  server=await createServer({cacheDir,server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0], errors=[];
  let active=false;
  const uid='transit-test', state={v:3,money:2500,played:130,savedAt:10,look:'1-m06-m06',
    freeCharacter:{name:'MHD',realistic:true},pos:{x:980,z:-631,h:1.55},
    welcome:{v:1,phase:'life',kuba:{outcome:'delivered',paid:true},next:{completed:true,won:true,prizePaid:true}}};
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1080,height:670},hasTouch:true});
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,320));});
  page.on('console',m=>{
    if (/\[premium\]|WebGPU:|GPUValidation/.test(m.text()) || m.type()==='error' && !m.text().includes('Failed to load resource'))
      console.log(m.text().slice(0,800));
    if (/GPUValidation|WebGPU:|\[premium\].*transit/.test(m.text())) errors.push(m.text().slice(0,300));
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u===url+'gpu-probe') return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
    if (!guest && u===url+'account/profile') return r.fulfill({json:{uid,email:'fixture@example.invalid',
      premiumBilling:'test',saves:{'atc-save-free':{revision:crypto.randomUUID(),state}}}});
    if (u===url+'account/premium/status') return r.fulfill({json:{
      uid,mode:'test',active,plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+600000,
    }});
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || r.request().method()!=='GET' || /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(save=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:true,chatVoice:false}));
    if (save) {
      localStorage.setItem('atc-look-free',save.look);
      localStorage.setItem('atc-save-free',JSON.stringify(save));
    }
    window.checkGPU=()=>{
      const canvas=document.querySelector('#atc-webgpu');
      const device=canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !canvas?.clientWidth || !canvas.height ||
        !(device instanceof GPUDevice) || __atc.net) throw Error('Expected offline WebGPU');
      return {api:__atc.graphicsApi,vendor:device.adapterInfo.vendor};
    };
  },guest?state:null);
  await page.goto(url+'gpu-probe');
  assert.ok(await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter()),'No WebGPU adapter');
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:80000});
  await page.locator('.fp-go:enabled').first().click({timeout:65000});
  await page.waitForFunction(()=>window.__atc?.graphicsApi==='webgpu' &&
    !document.getElementById('enter-overlay') && __atc.game.mode==='play',null,{timeout:210000});
  console.log(await page.evaluate(()=>checkGPU()));
  verified=true;
  if(await page.evaluate(()=>__atc.career.welcome()?.phase==='film' || !!document.querySelector('.welcome-film'))){
    await page.locator('.welcome-film').waitFor();
    await page.keyboard.press('Escape');
  }
  await page.waitForFunction(()=>!document.querySelector('.welcome-film') && __atc.career.dressingReady() &&
    __atc.player.grounded && !__atc.input.suspended() && !document.body.dataset.panelOpen &&
    __atc.peds?.busPassengers?.buses.real.lines.some(l=>l.id===3839845) && __atc.world.terrain.ready(974,-637),
    null,{timeout:60000});
  const app=page.locator('[data-app=transit]');
  const open=async()=>{
    await page.keyboard.press('p');
    await page.locator('.ph-desktop').waitFor();
    await app.tap();
    await page.locator('.mt-app').waitFor();
  };
  const button=name=>page.getByRole('button',{name});
  const line16=page.locator('.mt-line').filter({hasText:'Dříteč'}).filter({has:page.locator('.mt-number',{hasText:/^16$/})});
  if (!direct) {
    await open();
    await page.locator('.mt-search input').fill('zimni stadion');
    await page.keyboard.press('Enter');
    await line16.first().tap();
    const detail=await page.locator('.mt-app').innerText();
    assert.match(detail,/Masarykovo náměstí/);
    assert.match(detail,/stanoviště 1/);
    assert.match(detail,/Zimní stadion/);
    assert.match(detail,/Uložit spoj · Premium/);
    assert.equal(await page.locator('.mt-app').evaluate(e=>e.scrollWidth>e.clientWidth+1),false);
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>__atc.phone.isOpen),false);
    console.log('Free phone and line detail OK');
  }
  await page.evaluate(async capture=>{
    checkGPU();
    const {player,world,traffic,peds}=__atc;
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {cachedSound}=await import('/js/audio.js');
    const {readVertex,solesFor}=await import('/js/characters/sole.js');
    const probe=window.tripCheck={shots:{},cues:[],crossings:{},deck:{},bad:0};
    const startSound=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args) {
      for (const name of ['bus_open','bus_close'])
        if (this.buffer && this.buffer===cachedSound(name)) probe.cues.push(name);
      return startSound.apply(this,args);
    };
    const gpu=document.querySelector('#atc-webgpu').getContext('webgpu').getConfiguration().device;
    const render=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      const result=render.call(this,frame);
      if (this.device!==gpu) return result;
      const r=player.transitRide, w=r?.walk;
      if (!r || r.key!==window.busKey) return result;
      const car=r.vehicle, entry=this.draws.seats.crew.active.get(car.mesh.userData.carState.body);
      let label;
      if (w) {
        const phase=w.exit?'exit':'board';
        const dx=w.x-w.edge;
        if (w.part===1 && Math.abs(dx)<.17) {
          if (!entry?.shown || !entry.doors?.group.visible || !r.service.open ||
              entry.doors.leaves.some(l=>Math.abs(l.m.rotation.y)<1.50)) probe.bad++;
          probe.crossings[phase]=w.name;
          label=phase;
        } else if (w.part===1 && dx>.39) label=phase+'-outside';
        else if (w.part===1 && dx<-.53) {
          label=phase+'-inside';
          // A street foot lock used to pull the shoes through the floor
          // even when the actor's root already stood at the correct height.
          const {avatar,parts}=player._cit, mesh=parts.cluster;
          if (avatar && mesh.skeleton) {
            const point=mesh.position.clone();
            const feet=solesFor(avatar).flat().map(i=>
              readVertex(avatar.geometry.attributes,mesh.skeleton.boneMatrices,i,point)
                .applyMatrix4(mesh.matrixWorld).y-player.y);
            probe.deck[phase]=Math.min(probe.deck[phase] ?? Infinity,...feet);
          }
        }
        else if (car.ai.standT<.46) label='opening';
      } else if (car.speed>2) label='ride';
      if (capture && label && !probe.shots[label]) probe.shots[label]=this.canvas.toDataURL('image/jpeg',.95);
      return result;
    };
    const buses=peds.busPassengers.buses, real=buses.real;
    const line=real.lines.find(l=>l.id===3839845), k=34926;
    window.move=(x,z)=>{
      Object.assign(player.pos,{x,z});
      Object.assign(player,{y:world.walkY(x,z),speed:0,vy:0,landT:-1,grounded:true});
    };
    move(1140,-393);
    const start=real.depart(line,k)+line.N[3]+.05, base=performance.now();
    window.busKey='bus:'+line.id+':'+k;
    buses.clock=traffic.clock=()=>start+(performance.now()-base)/1000;
  },!!dir);
  await page.waitForFunction(()=>{checkGPU();return !!__atc.traffic._pool.get(busKey)?.car},null,{timeout:30000});
  await page.evaluate(()=>{checkGPU();move(976,-636);});
  if (direct) {
    await page.waitForFunction(()=>__atc.traffic._pool.get(busKey)?.car?.ai.atStop>=0,null,{timeout:30000});
    await page.evaluate(async()=>{
      checkGPU();
      const {door}=await import('/js/transit/platform.js');
      const car=__atc.traffic._pool.get(busKey).car;
      const q=door(car,'rear',1.45);
      move(q.x,q.z);
      tripCheck.atDoor=[car.ai.atStop,car.ai.standT,car.y,__atc.player.y];
      const el=document.getElementById('action-hint');
      const hints=tripCheck.hints=[];
      new MutationObserver(()=>{
        if (el.textContent && hints.length<12 && hints.at(-1)!==el.textContent) hints.push(el.textContent);
      }).observe(el,{childList:true,subtree:true});
    });
    await page.waitForFunction(()=>/nastoupit .*Linka 16/i.test(document.getElementById('action-hint').textContent),
      null,{timeout:8000});
    await page.keyboard.press('e');
    await page.evaluate(()=>{
      tripCheck.hint=document.getElementById('action-hint').textContent;
      tripCheck.car=!!__atc.player.boarding;
    });
  } else {
    await open();
    await button(/Nastoupit · Autobus 16 → Zimní stadion/).first().click({timeout:30000});
  }
  await page.waitForFunction(()=>__atc.player.transitRide?.key===busKey);
  await page.waitForFunction(()=>__atc.player.transitRide?.vehicle.speed>1,null,{timeout:45000});
  assert.equal(await page.evaluate(()=>__atc.player.inCar || __atc.game.car || null),null);
  console.log('Riding scheduled bus 16');
  if (guest) {
    await open();
    await button(/Vystoupit na příští zastávce/).waitFor();
    await page.locator('.mt-stop').nth(1).tap();
    await page.waitForFunction(()=>__atc.player.transitRide?.target===5);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>__atc.player.transitRide?.target===4);
    console.log('Guest changed destination and requested an earlier exit with E');
  }
  await page.waitForFunction(()=>!__atc.player.transitRide,null,{timeout:120000});
  assert.ok(await page.evaluate(()=>{
    checkGPU();
    const p=__atc.player.pos;
    return Math.hypot(p.x-915.9,p.z+921.7)<16;
  }),'Expected to alight at Zimní stadion');
  console.log('Free arrival OK');
  const {bad,crossings,cues,deck}=await page.evaluate(()=>{
    checkGPU();
    const {bad,crossings,cues,deck}=tripCheck;
    return {bad,crossings,cues,deck};
  });
  assert.ok(crossings.board && crossings.exit);
  if (direct) assert.equal(crossings.board,'rear');
  assert.equal(bad,0);
  assert.ok(deck.board>-.09 && deck.exit>-.09,JSON.stringify(deck));
  assert.ok(cues.includes('bus_open') && cues.includes('bus_close'));
  if (guest) {
    assert.deepEqual(errors,[]);
    completed=true;
    return;
  }
  active=true;
  await page.evaluate(async()=>{
    const access=await import('/js/premium/access.js');
    await access.refreshPremium();
    if (!access.hasPremium()) throw Error('Expected local test entitlement');
  });
  await open();
  await page.locator('.mt-search input').fill('16');
  await page.keyboard.press('Enter');
  await line16.first().tap();
  await button(/Uložit spoj/).click();
  await button(/Odebrat z oblíbených/).waitFor();
  await button(/Navigovat k cíli/).click();
  const goal=await page.evaluate(()=>__atc.worldMap.waypoint);
  assert.ok(Number.isFinite(goal?.x) && Number.isFinite(goal?.z));
  await open();
  await button(/Bez čekání do cíle/).click();
  await page.waitForFunction(({x,z})=>Math.hypot(__atc.player.pos.x-x,__atc.player.pos.z-z)<11,
    goal,{timeout:70000});
  console.log('Favourite, map and quick journey OK',await page.evaluate(()=>checkGPU()));
  assert.deepEqual(errors,[]);
  completed=true;
});
