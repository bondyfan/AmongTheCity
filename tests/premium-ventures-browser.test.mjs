// Run only via atc-heavy with ATC_VENTURES_BROWSER=1. The fixture supplies
// a solo arrival and a local test response, never a request to an account.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('WebGPU city, Labe pier, actual phone, slow pickup and safe unloading after expiry', {
  skip: process.env.ATC_VENTURES_BROWSER !== '1',
}, async t => {
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const { createServer } = await import('vite');
  const cacheDir = await mkdtemp(join(tmpdir(), 'atc-ventures-'));
  let page, browser, server, active = false;
  const errors = [];
  t.after(async () => {
    await page?.close().catch(()=>{});
    await browser?.close().catch(()=>{});
    await server?.close();
    await rm(cacheDir, { recursive:true, force:true });
  });
  server = await createServer({ cacheDir, server: { host:'127.0.0.1', port:55368, hmr:false, watch:null },
    logLevel:'error' });
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio'] });
  page = await browser.newPage({ serviceWorkers:'block', viewport:{ width:1120, height:680 }, hasTouch:true });
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (/\[ventures\]|GPUValidation|WebGPU:|Invalid ShaderModule/i.test(m.text())) errors.push(m.text().slice(0,200));
  });
  await page.routeWebSocket(u=>u.host!==new URL(url).host,ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u===url+'account/premium/status') return route.fulfill({ json:{
      uid:'port-fixture', mode:'test', active, serverTime:Date.now(), expiresAt:Date.now()+180000, plan:'monthly',
    } });
    if (u.startsWith(url+'account/')) return route.fulfill({ json:{} });
    if (u.includes('/dubina-v1/')) return route.fulfill({ json:{top:[],best:null} });
    return u.startsWith(url) && ['GET','HEAD'].includes(req.method()) ? route.continue() : route.abort();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({preset:'medium',graphicsApi:'webgpu',v:2,
      season:'summer',weather:'clear',volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:{x:968,z:-1108,heading:1},carry:{devPlace:'Pardubice, Labe',live:{name:'Host',choice:{
        mode:'single',freeroam:true,realistic:true,start:null}}}}));
    window.gpuOK=()=>{
      const el=document.getElementById('atc-webgpu');
      if (window.__atc?.graphicsApi!=='webgpu' || !el?.getClientRects().length) return false;
      const ctx=el.getContext('webgpu'), device=ctx?.getConfiguration()?.device;
      return ctx instanceof GPUCanvasContext && device instanceof GPUDevice && !device.adapterInfo.isFallbackAdapter;
    };
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  try {
    await page.waitForFunction(()=>window.__atc?.game.mode==='play' && gpuOK(),null,{timeout:160000});
    console.log('Active graphics',await page.evaluate(()=>__atc.graphicsApi));
    await page.waitForFunction(()=>gpuOK() && __atc.scene.getObjectByName('Labská kavárna') != null,null,{timeout:45000});
    const bind=()=>page.evaluate(async()=>{
      const access=await import('/js/premium/access.js');
      await access.bindPremiumAccount('port-fixture',true);
      return access.hasPremium();
    });
    assert.equal(await bind(),false);
    const open=async()=>{
      await page.keyboard.press('p');
      await page.locator('[data-app=ventures]').click();
      await page.locator('.pv-sign').waitFor();
    };
    const close=async()=>{
      await page.keyboard.press('Escape');
      await page.locator('.pv-sign').waitFor({state:'hidden'});
    };
    await open();
    await page.getByText('Běžné plavby jsou zdarma.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Navigovat k molu'}).click();
    assert.equal(await page.evaluate(()=>__atc.worldMap.waypoint.x),973);
    active=true;
    assert.equal(await bind(),true);
    const stand=async(x,z)=>page.evaluate(async ([x,z])=>{
      const {stand}=await import('/js/boating/swimmer.js');
      const {world, player}=__atc, y=world.piers.floor(x,z);
      if (!gpuOK() || !Number.isFinite(y)) throw Error('Pier not ready');
      stand(player,x,z,y);
    },[x,z]);
    await stand(965.1,-1115.3);
    await open();
    const click=name=>page.locator('.pv-port').getByRole('button',{name}).click();
    await click(/Zařídit stánek/);
    await page.getByLabel('Název podniku').fill('U Modré vlny');
    await click('Borůvka');
    await click(/Koupit stánek/);
    await click(/Koupit člun/);
    await page.getByText('Vydra čeká u mola.').waitFor();
    if (process.env.CAPTURE_DIR?.startsWith('/Volumes/FRANK APFS/')) {
      await page.screenshot({path:join(process.env.CAPTURE_DIR,'phone.jpg'),quality:90});
      await close();
      await page.evaluate(async () => {
        const { WorldRenderer } = await import('/js/webgpu/renderer.js');
        const { camera,scene } = __atc;
        const anchor = scene.getObjectByName('Labská kavárna').position;
        const draw=WorldRenderer.prototype.render;
        window.restoreView=()=>{ WorldRenderer.prototype.render=draw; };
        window.viewFrames=0;
        WorldRenderer.prototype.render=function(frame) {
          camera.position.set(anchor.x-.65,anchor.y+2.35,anchor.z-5);
          camera.lookAt(anchor.x,anchor.y+1.25,anchor.z);
          camera.updateMatrixWorld(true);
          window.viewFrames++;
          return draw.call(this,frame);
        };
      });
      await page.waitForFunction(()=>gpuOK() && viewFrames>8);
      await page.screenshot({path:join(process.env.CAPTURE_DIR,'stand.jpg'),quality:90});
      await page.evaluate(()=>restoreView());
      await open();
    }
    for (const drink of ['Espresso','Cappuccino','Latte']) await click(drink);
    await click('Vyčistit kávovar');
    await click(/Objednat 3 porce/);
    await close();
    await page.waitForFunction(()=>gpuOK() && __atc.scene.getObjectByName('Zásobovací bóje') != null);
    const state=await page.evaluate(()=>({
      venture:__atc.career.ventureState(), money:__atc.career.debug.store.peek().state.money,
      own:__atc.waterPlay.boats.filter(b=>b.canBoard).length,
    }));
    assert.equal(state.money,425);
    assert.equal(state.venture.name,'U Modré vlny');
    assert.equal(state.venture.paint,2);
    assert.equal(state.own,1);
    assert.equal(state.venture.ordered,true);
    const [x,z]=await page.evaluate(()=>{
      const b=__atc.waterPlay.boats.find(o=>o.canBoard);
      window.homeSlip={x:b.x-.26,z:b.z-.23};
      return [b.x+2.55*Math.cos(b.heading),b.z-2.55*Math.sin(b.heading)];
    });
    await stand(x,z);
    await page.keyboard.press('e');
    await page.waitForFunction(()=>gpuOK() && __atc.waterPlay.ride?.canBoard && !__atc.waterPlay.ride.board);
    await page.keyboard.down('w');
    await page.waitForFunction(()=>gpuOK() && __atc.waterPlay.ride?.speed>2.6);
    await page.keyboard.up('w');
    active=false;
    assert.equal(await bind(),false);
    assert.ok(await page.evaluate(()=>gpuOK() && !!__atc.waterPlay.ride));
    // Override stick input only. WaterPlay retains normal frame timing,
    // currents, the blocking hull tests, animation, physics and exit checks.
    await page.evaluate(()=>{
      const water=__atc.waterPlay, step=water.step;
      const point=__atc.scene.getObjectByName('Zásobovací bóje').position.clone();
      const brake=new Set(['Space']), empty=new Set();
      window.route={leg:'out',point};
      water.step=function(dt,input,...args) {
        const b=this.ride;
        if (!b) return step.call(this,dt,input,...args);
        const {x,z}=route.leg==='out' ? point : homeSlip;
        const gap=Math.hypot(b.x-x,b.z-z);
        const a=Math.atan2(b.x-x,b.z-z)-b.heading;
        const error=Math.atan2(Math.sin(a),Math.cos(a));
        const target=Math.min(gap*.79, Math.abs(error)>.53 ? 3.2 : 8);
        const stop=gap<.65;
        const keys=stop||b.speed>target+.16?brake:empty;
        const moveX=stop ? 0 : -Math.max(-1,Math.min(1,3.8*(error-.34*b.yaw)));
        const moveZ=stop ? 0 : -Math.min(1,Math.max(0,(target-b.speed)+.12));
        step.call(this,dt,{keys,moveX,moveZ},...args);
        Object.assign(route,{gap,x:b.x,z:b.z,v:b.speed,h:b.heading,blocked:b.blocked});
        if (route.leg==='out' && !__atc.scene.getObjectByName('Zásobovací bóje') && gap<7)
          route.leg='back';
        if (route.leg==='back' && x===homeSlip.x && stop && Math.abs(b.speed)<1.25) {
          this.step=step;
          this.use();
          route.leg='landed';
        }
      };
    });
    await page.waitForFunction(()=>gpuOK() && route.leg==='landed',null,{timeout:95000});
    assert.ok(await page.evaluate(()=>!__atc.waterPlay.active && __atc.player.grounded));
    await open();
    await click('Vyložit zásoby');
    await page.waitForFunction(()=>gpuOK() && __atc.career.ventureState().stock===3 &&
      !__atc.waterPlay.boats.some(b=>b.canBoard));
    assert.equal(await page.evaluate(()=>__atc.career.debug.store.peek().state.money),425);
    console.log('Return on WebGPU',await page.evaluate(()=>route));
    assert.deepEqual(errors,[]);
  } catch (error) {
    console.error(await page.evaluate(()=>({ api:window.__atc?.graphicsApi, mode:window.__atc?.game?.mode,
      display:document.querySelector('.atc-phone.atc-pn')?.innerText.slice(-500),
      pos:window.__atc?.player?.pos, route:window.route, text:document.body.innerText.slice(0,160) })).catch(()=>{}),errors.slice(0,4));
    throw error;
  }
});
