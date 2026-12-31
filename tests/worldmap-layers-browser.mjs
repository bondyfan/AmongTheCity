// One temporary Chrome session with a local guest and blocked remote services.
// ATC_HEAVY_SLOT is provided by atc-heavy. Pass an output directory for captures.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { HALL } from '../js/anti-strike/hall-site.js';
import { checkDetail } from './worldmap-detail-browser.mjs';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const out = process.argv[2];
const touch = process.env.TOUCH === '1';
const detail = process.env.MAP_DETAIL === '1';
if (out) mkdirSync(out,{recursive:true});
const errors = [], requests = [];
let server, browser, page;
const wait = (fn,arg,timeout=45000) => page.waitForFunction(fn,arg,{timeout});
const canvas = '#atc-map .atc-map-body canvas';
const legend = '#map-land-legend';
const click = selector => page.locator('#atc-map '+selector).click();
const layer = id => click('[data-layer="'+id+'"]');
const ready = () => wait(() => {
  const m = __atc.worldMap;
  return m.open && m.bs && m._zr >= 0 && !m._rt && !m.detailTiles.pending && ![...m.atlas.entries.values()].some(e=>e.abort) &&
    m.stat.textContent && !m._justOpened;
});
const gpu = () => page.evaluate(() => {
  const cv = document.getElementById('atc-webgpu');
  if (__atc.graphicsApi !== 'webgpu' || !cv?.isConnected || !(window.deviceNow instanceof GPUDevice) ||
    cv.getContext('webgpu').getConfiguration().device !== deviceNow || !window.paints) throw Error('WebGPU inactive');
  const {vendor,architecture} = deviceNow.adapterInfo;
  return [__atc.graphicsApi,vendor,architecture,window.paints];
});
async function shot(name) {
  await ready();
  const api = await gpu();
  console.log(name,api,await page.evaluate(() => {
    const m = __atc.worldMap;
    return {view:[m.cv.width,m.cv.height,m._dpr],status:m.stat.innerText,shapes:m.land.shapes.length,
      atms:m.land.pins.length,cache:m.atlas.entries.size};
  }));
  if (out) await page.screenshot({path:join(out,name+'.jpg'),quality:92,scale:'css'});
}
async function setView(x,z,span) {
  await page.evaluate(([x,z,span])=>{
    const m = __atc.worldMap;
    m._inspect();
    m.cx=x; m.cz=z; m.zoom=m.cv.width/(span*m.k0); m._schedule(0);
  },[x,z,span]);
  await ready();
}
const position = () => page.evaluate(()=>{
  const m = __atc.worldMap;
  return {x:m.cx,z:m.cz,zoom:m.zoom,wp:m.waypoint};
});
try {
  server = await createServer({server:{host:'127.0.0.1',port:54864,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({serviceWorkers:'block',hasTouch:touch,isMobile:touch,
    viewport:touch ? {width:844,height:390} : {width:1180,height:720},deviceScaleFactor:touch ? 3 : 2});
  page.setDefaultTimeout(45000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.stack?.slice(0,480));});
  page.on('console',m=>{ if (/GPUValidation|WebGPU:|Invalid ShaderModule/i.test(m.text())) console.log(m.text().slice(0,300)); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u = r.request().url();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    if (!u.startsWith(url) || u.startsWith(url+'local-assets/') || r.request().method()!=='GET') return r.abort();
    if (u.includes('/map-land/')) requests.push(u);
    return r.continue();
  });
  await page.addInitScript(detail=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      resScale:.7,volume:0,season:'summer',weather:'clear',mouseLook:false,chatter:false,chatVoice:false}));
    sessionStorage.setItem('atc-region-arrival',JSON.stringify({v:1,t:Date.now(),to:'cz',from:'cz',
      pose:detail ? {x:25,z:-122,heading:0} : {x:2380,z:5150,heading:0},carry:{devPlace:detail?'Pardubice':'Mikulovice',live:{name:'Host',choice:{
        mode:'single',freeroam:true,realistic:true,start:null}}}}));
    const proto = GPUCanvasContext.prototype, config = proto.configure, get = proto.getCurrentTexture;
    window.paints=0;
    proto.configure = function(opts) {
      config.call(this,opts);
      if (this.canvas.id==='atc-webgpu') window.deviceNow=opts.device;
    };
    proto.getCurrentTexture = function(...args) {
      if (this.canvas.id==='atc-webgpu') window.paints++;
      return get.apply(this,args);
    };
  },detail);
  await page.goto(url+'?devmode&loanCar=off',{waitUntil:'domcontentloaded'});
  await wait(()=>window.__atc?.game.mode==='play' && __atc.graphicsApi==='webgpu' && window.paints>3 &&
    __atc.world.ready(__atc.player.pos) && !document.getElementById('enter-overlay'),null,240000);
  console.log('device',await gpu());
  assert.equal(requests.length,0);
  await page.evaluate(()=>{
    const m=__atc.worldMap;
    window.samples={};
    for (const [obj,method] of [[m,'_draw'],[m,'_render'],[m.land,'paint']]) {
      const base = obj[method], times = samples[method]=[];
      obj[method]=function(...args) {
        const t=performance.now();
        const value=base.apply(this,args);
        times.push(performance.now()-t);
        return value;
      };
    }
  });
  await page.keyboard.press('m');
  await wait(()=>__atc.worldMap.open && __atc.worldMap.ov);
  if (detail) {
    await checkDetail({page,wait,shot,setView,ready,touch});
  } else if (touch) {
    await ready();
    assert.ok(await page.evaluate(()=>document.documentElement.classList.contains('mobile')));
    const r=await page.locator(canvas).boundingBox();
    const cx=Math.round(r.x+r.width/2),cy=Math.round(r.y+r.height/2);
    const cdp=await page.context().newCDPSession(page);
    const gesture=(type,dist)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:dist ?
      [{id:1,x:cx-dist,y:cy},{id:2,x:cx+dist,y:cy}] : []});
    const before=await position();
    await gesture('touchStart',40);
    await gesture('touchMove',80);
    await gesture('touchEnd',0);
    await ready();
    const after=await position();
    assert.ok(after.zoom>before.zoom*1.8 && !after.wp);
    assert.equal(await page.evaluate(()=>visualViewport.scale),1);
    const scale=await page.evaluate(()=>__atc.worldMap.k0*__atc.worldMap.zoom);
    await page.locator('.map-layers-toggle').tap();
    await ready();
    assert.ok(Math.abs(await page.evaluate(()=>__atc.worldMap.k0*__atc.worldMap.zoom)-scale)<1e-6);
    await page.locator('.map-land-group label').tap();
    await ready();
    assert.ok(await page.evaluate(()=>!__atc.worldMap.layers.landscape && !__atc.worldMap.land.shapes.length));
    await page.locator('.map-land-info').tap();
    assert.ok(await page.locator(legend+' select').isDisabled());
    await page.locator(legend+' .map-crops li:last-child').scrollIntoViewIfNeeded();
    assert.ok(await page.evaluate(()=>document.querySelector('.map-legend-body').scrollTop>0));
    await page.touchscreen.tap(6,6);
    assert.ok(!await page.locator(legend).isVisible());
    assert.ok(await page.evaluate(()=>__atc.worldMap.open && !__atc.worldMap.layers.landscape));
    await page.locator('.map-scale[data-factor="2"]').tap();
    await page.locator('.map-scale[data-factor="0.5"]').tap();
    await wait(()=>!document.querySelector('.atc-toast'));
    await shot('mobil');
    assert.ok(Math.abs(await page.evaluate(()=>__atc.worldMap.k0*__atc.worldMap.zoom)-scale)<1e-6);
    await page.locator('[data-layer="landscape"]').tap();
    await page.locator('.map-land-info').tap();
    await shot('legenda-mobil');
    assert.equal(await page.locator('.map-legend-body').evaluate(el=>el.scrollTop),0);
    await page.locator(legend+' button').tap();
    await page.locator('.map-layers-toggle').tap();
    await setView(4580,4600,1550);
    await shot('sady');
    assert.ok(await page.evaluate(()=>__atc.worldMap.land.shapes.some(s=>s.style==='orchard')));
    await page.locator('.atc-map-close').tap();
    await wait(()=>!__atc.worldMap.open);
  } else {
    await wait(()=>__atc.worldMap.land.shapes.some(s=>s.style==='wheat'));
    await wait(()=>!document.querySelector('.atc-toast'));
    await shot('mapa');
    const start = await position();
    await click('[aria-label="Přiblížit"]');
    await click('[aria-label="Přiblížit"]');
    assert.equal((await position()).zoom,start.zoom*4);
    await click('[aria-label="Oddálit"]');
    assert.equal((await position()).zoom,start.zoom*2);
    await ready();
    const crop = await page.evaluate(()=>{
      const m = __atc.worldMap, r=m.cv.getBoundingClientRect();
      for (const item of m.land.labels) {
        if (item.style!=='wheat') continue;
        const x=r.width/2+(item.at.x-m.cx)*m.k0*m.zoom/m._dpr;
        const y=r.height/2+(item.at.z-m.cz)*m.k0*m.zoom/m._dpr;
        if (x>30 && y>30 && x<r.width-30 && y<r.height-30) return [r.left+x,r.top+y];
      }
    });
    assert.ok(crop);
    await page.mouse.move(...crop);
    await wait(()=>__atc.worldMap.detail.textContent.includes('Pšenice'));
    await shot('plodiny');
    const beforeLegend = await position();
    await click('.map-land-info');
    await shot('legenda');
    assert.equal(await page.locator(legend+' canvas').count(),17);
    await page.keyboard.press('Equal');
    const body=await page.locator('.map-legend-body').boundingBox();
    await page.mouse.move(body.x+42,body.y+20);
    await page.mouse.down(); await page.mouse.move(50,40,{steps:4}); await page.mouse.up();
    assert.ok(await page.locator(legend).isVisible());
    await page.mouse.move(50,40); await page.mouse.down();
    await page.mouse.move(body.x+42,body.y+20); await page.mouse.up();
    assert.ok(await page.locator(legend).isVisible());
    await page.evaluate(()=>{
      const d=__atc.worldMap.legend;
      for (const [type,pointerId] of [['pointerdown',11],['pointerup',12],['pointercancel',11],['pointerup',11]])
        d.dispatchEvent(new PointerEvent(type,{pointerId,bubbles:true,clientX:2,clientY:2}));
    });
    assert.ok(await page.locator(legend).isVisible());
    await page.mouse.click(2,2);
    assert.ok(!await page.locator(legend).isVisible());
    assert.ok(await page.evaluate(()=>__atc.worldMap.open && __atc.worldMap.layers.landscape));
    assert.deepEqual(await position(),beforeLegend);
    await click('.map-land-info');
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(()=>__atc.worldMap.open && !__atc.worldMap.legend.open &&
      document.activeElement.matches('.map-land-info')));
    const choose = async key => {
      await click('.map-land-info');
      await page.selectOption(legend+' select',key);
      await click(legend+' button');
    };
    await choose('wheat');
    await ready();
    assert.ok((await page.locator('.map-land-label').innerText()).includes('Pšenice'));
    assert.ok(await page.evaluate(()=>__atc.worldMap.land.shapes.some(s=>s.style==='wheat') &&
      __atc.worldMap.land.shapes.every(s=>s.a.t || s.style==='wheat')));
    await choose('maize');
    await ready();
    assert.ok(await page.evaluate(()=>__atc.worldMap.land.shapes.every(s=>s.a.t || s.style==='maize')));
    await choose('all');
    await layer('landscape');
    await ready();
    assert.ok(await page.evaluate(()=>!__atc.worldMap.land.shapes.length && !__atc.worldMap.land.labels.length));
    await layer('landscape');
    await ready();
    console.log('legend verified',await page.evaluate(()=>[__atc.worldMap.layers.landscape,
      __atc.worldMap.crop,__atc.worldMap.legend.querySelectorAll('canvas').length]));
    const rect=await page.locator(canvas).boundingBox();
    const mx=Math.round(rect.x+rect.width*.65),my=Math.round(rect.y+rect.height*.42);
    await page.mouse.move(mx,my);
    await page.mouse.down(); await page.mouse.move(mx+89,my-35,{steps:4}); await page.mouse.up();
    const pan=await position();
    assert.ok(pan.x<start.x && pan.z>start.z && !pan.wp);
    const check=await page.evaluate(([clientX,clientY])=>{
      const m=__atc.worldMap, input=__atc.input;
      const before=[devicePixelRatio,visualViewport.scale,__atc.cam().camDist,input.wheelSteps];
      const pt=()=>[m.cx+(m._evX({clientX})-m.cv.width/2)/(m.k0*m.zoom),
        m.cz+(m._evY({clientY})-m.cv.height/2)/(m.k0*m.zoom)];
      const p0=pt(), z0=m.zoom;
      const prevented = [false,true].map(ctrlKey=> !m.cv.dispatchEvent(new WheelEvent('wheel',
        {clientX,clientY,deltaY:-20,ctrlKey,cancelable:true,bubbles:true})));
      const wheel=m.zoom/z0;
      for (const [type,scale] of [['gesturestart',1],['gesturechange',1.25],['gesturechange',1.5],['gestureend',1.5]]) {
        const ev = new MouseEvent(type,{bubbles:true,cancelable:true,clientX,clientY});
        Object.defineProperty(ev,'scale',{value:scale});
        prevented.push(!m.cv.dispatchEvent(ev));
      }
      const p1=pt();
      return {before,after:[devicePixelRatio,visualViewport.scale,__atc.cam().camDist,input.wheelSteps],
        wheel,gesture:m.zoom/z0/wheel,drift:Math.hypot(p0[0]-p1[0],p0[1]-p1[1]),prevented};
    },[mx,my]);
    console.log('gestures',check);
    assert.deepEqual(check.before,check.after);
    assert.ok(check.wheel>1 && Math.abs(check.gesture-1.5)<1e-6 && check.drift<1e-6 && check.prevented.every(Boolean));
    await page.mouse.click(mx,my);
    assert.ok((await position()).wp);
    await page.mouse.click(mx,my,{button:'right'});
    assert.equal((await position()).wp,null);
    await setView(2300,5100,180);
    await click('[aria-label="Přiblížit"]');
    assert.ok(await page.locator('.map-scale[data-factor="2"]').isDisabled());
    await setView(-6700,-7200,5200);
    await shot('voda');
    const hasWater = ()=>['pond','wetland','meadow'].every(key=>__atc.worldMap.land.shapes.some(s=>s.style===key));
    assert.ok(await page.evaluate(hasWater));
    await layer('landscape'); await ready();
    assert.equal(await page.evaluate(()=>__atc.worldMap.land.shapes.length),0);
    await layer('landscape'); await ready();
    assert.ok(await page.evaluate(hasWater));
    await setView(900,0,3200);
    await wait(()=>__atc.worldMap.land.pins.length>0);
    await shot('bankomaty');
    await layer('landscape'); await ready();
    assert.ok(await page.evaluate(()=>__atc.worldMap.land.pins.length && !__atc.worldMap.land.shapes.length));
    await layer('landscape'); await ready();
    await layer('atm'); await ready();
    assert.equal(await page.evaluate(()=>__atc.worldMap.land.pins.length),0);
    await layer('atm');
    await setView(-48000,-6500,500000);
    if (await page.locator('.map-scale[data-factor="0.5"]').isEnabled()) await click('[aria-label="Oddálit"]');
    assert.ok(await page.locator('.map-scale[data-factor="0.5"]').isDisabled());
    await setView(-48000,-6500,116000);
    await wait(()=>!!__atc.worldMap.hallPin);
    await shot('praha');
    const label=await page.evaluate(()=>{
      const m=__atc.worldMap, p=m.hallPin, r=m.cv.getBoundingClientRect();
      return [r.left+(p.l+p.w/2)/m._dpr,r.top+(p.top+p.h/2)/m._dpr];
    });
    await layer('arena'); await ready();
    assert.ok(await page.locator('.atc-map-arena').isDisabled());
    await page.mouse.click(...label);
    assert.notDeepEqual((await position()).wp,HALL.door);
    await page.mouse.click(...label,{button:'right'});
    await layer('arena'); await ready();
    await page.mouse.click(...label);
    assert.deepEqual((await position()).wp,HALL.door);
    await wait(h=>__atc.navigation?.destination?.x===h.x && __atc.navigation.destination.z===h.z &&
      __atc.navigation.route?.length>1,HALL.door);
    console.log('route',await page.evaluate(()=>[__atc.navigation.destination,__atc.navigation.route.length,__atc.navigation.partial]));
    await click('.atc-map-arena');
    await wait(h => {
      const n = __atc.navigation, end = n.route?.at(-1);
      return end && !n.partial && Math.hypot(end[0] - h.x, end[1] - h.z) < 200;
    }, HALL.door);
    console.log('regional route',await page.evaluate(()=>{
      const n = __atc.navigation;
      return {points:n.route.length, end:n.route.at(-1), partial:n.partial};
    }));
    await shot('anti-strike');
    const cacheBefore = requests.length;
    await page.keyboard.press('Escape');
    await wait(()=>!__atc.worldMap.open);
    await page.keyboard.press('m'); await ready();
    assert.equal(requests.length,cacheBefore);
    assert.deepEqual((await position()).wp,HALL.door);
    await setView(HALL.door.x,HALL.door.z,4100);
    await shot('polabska');
    assert.ok(await page.evaluate(()=>__atc.worldMap.land.shapes.length>5 &&
      __atc.worldMap.detailTiles.packs.length>0 && !__atc.worldMap.detailTiles.failed));
    await page.mouse.move(mx,my); await page.mouse.down(); await page.mouse.move(2,2); await page.mouse.up();
    assert.ok(await page.evaluate(()=>__atc.worldMap.open));
    await page.evaluate(()=>{
      const r=__atc.worldMap.root;
      for (const [type,pointerId] of [['pointerdown',41],['pointerup',42],['pointercancel',41],['pointerup',41]])
        r.dispatchEvent(new PointerEvent(type,{pointerId,bubbles:true,clientX:2,clientY:2}));
    });
    assert.ok(await page.evaluate(()=>__atc.worldMap.open));
    await page.mouse.click(2,2);
    await wait(()=>!__atc.worldMap.open);
    await page.keyboard.press('m'); await ready();
    await page.setViewportSize({width:844,height:390});
    await wait(()=>__atc.worldMap.cv.width<1700);
    await ready();
    await shot('male-okno');
    await page.setViewportSize({width:390,height:736});
    await wait(()=>__atc.worldMap.cv.width<800);
    await ready();
    await shot('na-vysku');
    await click('.map-land-info');
    await shot('legenda-na-vysku');
    assert.ok(await page.evaluate(()=>document.querySelector('.map-legend-body').scrollWidth <=
      document.querySelector('.map-legend-body').clientWidth));
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(()=>[...document.querySelectorAll('#atc-map button')].every(b=>{
      const r=b.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
    })));
    await page.keyboard.press('m');
    await wait(()=>!__atc.worldMap.open);
  }
  console.log('map timing in ms',await page.evaluate(()=>Object.fromEntries(Object.entries(samples).map(([k,arr])=>{
    arr.sort((a,b)=>a-b);
    return [k,[arr.length,arr[Math.floor(arr.length*.5)],arr[Math.floor(arr.length*.95)]]];
  }))));
  console.log('requests',requests.length,'errors',errors);
  assert.deepEqual(errors,[]);
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
