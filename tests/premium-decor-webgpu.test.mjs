// ATC_DECOR_WEBGPU=1 PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs
// atc-heavy -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/premium-decor-webgpu.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';

test('WebGPU apartment, floor plan, pantry, photo, guest visit and teardown', {
  timeout:120000, skip:process.env.ATC_DECOR_WEBGPU!=='1',
},async t=>{
  assert.ok(process.env.ATC_HEAVY_SLOT);
  const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  let page;
  t.after(async()=>{
    await page?.evaluate(()=>window.shutdown?.()).catch(()=>{});
    await page?.close().catch(()=>{});
    await browser.close();
  });
  const errors=[];
  page=await browser.newPage({viewport:{width:1080,height:660},serviceWorkers:'block',hasTouch:true});
  page.setDefaultTimeout(10000);
  const origin='http://127.0.0.1:54802/';
  page.on('pageerror',e=>{errors.push(e.message);t.diagnostic(e.message);});
  page.on('console',m=>{
    if(/WebGPU:|GPUValidation|shader error|^\[decor\]/i.test(m.text())) errors.push(m.text().slice(0,200));
  });
  await page.route('**/*',route=>{
    const req=route.request(), url=req.url();
    if(!url.startsWith(origin)) return route.abort();
    if(url===origin) return route.fulfill({contentType:'text/html',body:
      '<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"three":"/libs/three.module.js"}}</script>'+
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/js/premium/decor/decor.css"><body></body>'});
    const path=new URL(url).pathname;
    if(path==='/account/premium/status') return route.fulfill({json:{
      mode:'test',uid:'fixture',active:true,plan:'monthly',serverTime:Date.now(),expiresAt:Date.now()+600000,
    }});
    if(req.method()!=='GET') return route.abort();
    if(/^\/(js|libs|css)\/[\w/.-]+\.(js|css)$/.test(path)) return route.fulfill({path:join(process.cwd(),path)});
    if(/^\/data\/[\w/.-]+\.(json|atc)$/.test(path)) return route.fulfill({path:join(process.cwd(),'public',path)});
    return route.abort();
  });
  await page.goto(origin);
  const info=await page.evaluate(async()=>{
    const {GraphicsApi}=await import('/js/graphics-api.js');
    const T=await import('three');
    const {makeSky,updateSky}=await import('/js/sky.js');
    const {climate}=await import('/js/climate.js');
    const {gradeFor}=await import('/js/postfx.js');
    const {updateRoom}=await import('/js/roomlight.js');
    const graphics=window.graphics=new GraphicsApi({setApi(){}},console.error);
    graphics.onStatus=()=>{};
    await graphics.select('webgpu');
    graphics.world(true);
    const gpu=graphics.backend;
    if(!gpu?.device) throw Error('Missing GPU');
    window.shutdown=()=>graphics.release();
    const scene=window.scene=new T.Scene(), sky=makeSky(scene);
    const camera=window.camera=new T.PerspectiveCamera(73,innerWidth/innerHeight,.04,1100);
    const domElement=document.createElement('canvas');
    domElement.hidden=true;
    domElement.width=innerWidth; domElement.height=innerHeight;
    document.body.append(domElement);
    const renderer={domElement,info:{render:{frame:0}},shadowMap:{},toneMappingExposure:.89};
    const settings={shadows:false,shadowRes:1024,preset:'medium',bloom:true,ao:true,rays:false};
    const lightPools={pools:{visible:false},beams:{visible:false}};
    window.check=()=>{
      const c=gpu.canvas.getContext('webgpu');
      if(graphics.active!=='webgpu' || !(gpu.device instanceof GPUDevice) || gpu.context!==c ||
        c.getConfiguration().device!==gpu.device || !gpu.canvas.isConnected) throw Error('Inactive WebGPU');
      return graphics.active;
    };
    window.render=async()=>{
      updateSky(sky,.64,camera,scene,204);
      if(window.visit) updateRoom(visit,sky);
      const frame={renderer,scene,camera,sky,climate,settings,lightPools,grade:gradeFor(sky.warm,sky.nightK),
        blur:0,vertical:1,flare:0};
      if(!graphics.render(frame)) throw Error('Frame failed');
      await gpu.device.queue.onSubmittedWorkDone();
      return check();
    };
    return [await render(),gpu.label];
  });
  assert.equal(info[0],'webgpu');
  t.diagnostic(info.join(' '));
  const setup=await page.evaluate(async()=>{
    check();
    const {loadCity,chunkKey}=await import('/js/geo.js');
    const {buildingPlan,planToWorld}=await import('/js/interiors.js');
    const {BuildingModel}=await import('/js/destructible.js');
    const {PanelHouse}=await import('/js/panel-house.js');
    const {PanelVisit}=await import('/js/panel-visit.js');
    const {catalog}=await import('/js/premium/homes/catalog.js');
    const {bindHomes}=await import('/js/premium/homes/model.js');
    const {install}=await import('/js/premium/decor/install.js');
    window.adapter=await import('/js/premium/decor/visits.js');
    const {Bag}=await import('/js/stores/cart.js');
    const access=window.access=await import('/js/premium/access.js');
    const home=window.home=catalog[0];
    const city=await loadCity('data/regions/cz/manifest.json');
    const hold=city.holdTiles(2300,-2200,1);
    await hold.ready;
    const f=city.buildings.find(b=>b._id===home.buildingId);
    const cell=city.chunkIndex.get(chunkKey(...f.o[0]));
    const p=buildingPlan(f,cell.roads,cell.buildings,204);
    p.facades=false;
    const m=window.m=new BuildingModel(scene,f,p,{}, {shellOnly:true});
    m.addShell();
    m.ensureInterior();
    const h=m.house=new PanelHouse(m,new Map());
    h.show(home.floor,true);
    const visit=window.visit=new PanelVisit(scene);
    visit.house=h;
    scene.userData.interiorVisit=visit;
    const unit=h.floor.units.find(a=>a.door.id===home.flat), d=unit.door;
    const point=(u,v)=>planToWorld(p.fr,d.u+u,d.v+unit.side*v,{});
    const player={pos:point(0,.61),y:h.floor.y};
    const aim=point(0,unit.depth*.82);
    camera.position.set(player.pos.x,player.y+1.6,player.pos.z);
    camera.lookAt(aim.x,player.y+1.05,aim.z);
    const interiors={visit,models:new Map([[p.id,m]]),modelAt:()=>m};
    const bag=new Bag(localStorage,'fixture-bag');
    bag.takeAll([{id:'voda',n:2}]);
    const controller=new AbortController();
    const ctx=window.ctx={account:()=>({uid:'fixture'}),profileKey:()=>'cz:relaxed:fixture',signal:controller.signal,
      regionId:()=>'cz',game:{mode:'play'},isBusy:()=>false,world:{interiors,stores:{bag}},player,scene,camera,
      get graphicsApi(){return check();},hint:console.info,input:{keys:new Set()}};
    const mod=install(ctx);
    const homes=bindHomes(ctx);
    window.shutdown=()=>{controller.abort();homes.dispose();visit.dispose();m.dispose();hold.release();graphics.release();};
    window.tick=()=>{
      check();
      visit.pos=player.pos;
      h.step(.03,player,[]);
      homes.step(.15);
      mod.step(.15);
    };
    window.cross=inside=>{player.pos=point(0,inside?.61:-.7);tick();};
    window.snap=()=>adapter.hostSnapshot(home);
    tick();
    if(m.homeDecor) throw Error('Free owner received editor');
    await access.bindPremiumAccount('fixture',true);
    tick();
    return {id:p.id,door:d.id};
  });
  t.diagnostic(JSON.stringify(setup));
  const launch=page.locator('.dc-launch');
  const panel=page.locator('.dc-back.atc-open');
  const button=name=>panel.getByRole('button',{name,exact:true});
  async function draw(name) {
    await page.evaluate(async()=>{tick();await render();});
    const out=process.env.ATC_DECOR_SHOTS;
    if(out && name) {
      await mkdir(out,{recursive:true});
      await page.screenshot({path:join(out,name+'.jpg'),quality:90});
    }
  }
  await launch.waitFor();
  await draw('studio');
  const original=await page.evaluate(()=>snap());
  assert.equal(original.items.length,6);
  await page.keyboard.press('Home');
  await panel.waitFor();
  await draw('floor');
  await button('Vzhled').tap();
  await button('Šalvěj').tap();
  await button('Ořech').tap();
  await button('Zhasnuto').tap();
  const lamps=()=>page.evaluate(()=>{
    const {unit}=m.homeDecor;
    return visit.house.lights.filter(({target:{d}})=>d.room && d.u>=unit.u0 && d.u<=unit.u1 &&
      d.v>=unit.v0 && d.v<=unit.v1).length;
  });
  assert.equal(await lamps(),0);
  await button('Čtení').tap();
  assert.ok(await lamps()>0);
  assert.deepEqual(await page.evaluate(()=>[snap().floor,snap().wall,m.homeDecor.brightness]),[1,1,2.1]);
  await button('Spíž').click();
  await button('Uložit 1 ks').click();
  assert.equal(await page.evaluate(()=>ctx.world.stores.bag.count()),1);
  await button('Vzít 1 ks').click();
  await button('Domov').click();
  await button('Stolek').click();
  await button('Do úschovy').click();
  assert.equal(await page.evaluate(()=>snap().items.length),5);
  await button('Nábytek').click();
  await button('Stolek').first().click();
  await page.keyboard.press('r');
  await page.keyboard.press('ArrowLeft');
  await draw('move');
  await button('Umístit').click();
  assert.equal(await page.evaluate(()=>snap().items.find(i=>i.type==='table').r),0);
  await page.evaluate(async()=>{
    const {saveShot}=await import('/js/premium/studio/album.js');
    const canvas=document.createElement('canvas');
    canvas.width=160;canvas.height=90;
    await render();
    canvas.getContext('2d').drawImage(graphics.backend.canvas,0,0,160,90);
    const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
    await saveShot(ctx,ctx.profileKey(),{file,poster:file,kind:'photo',width:160,height:90});
  });
  await button('Nábytek').click();
  await button('Fotka na stojanu').click();
  await panel.getByRole('button',{name:/^Fotka ·/}).click();
  await button('Umístit').click();
  await page.waitForFunction(()=>m.group.getObjectByName('domov').children.some(b=>b.material.map?.image instanceof Image));
  const saved=await page.evaluate(()=>snap());
  assert.ok(saved.items.some(a=>a.type==='portrait'));
  assert.ok(!JSON.stringify(saved).includes('photo'));
  await page.keyboard.press('Escape');
  await page.evaluate(()=>cross(false));
  assert.equal(await page.evaluate(()=>!!m.homeDecor),false);
  await page.evaluate(()=>cross(true));
  await launch.waitFor();
  assert.deepEqual(await page.evaluate(()=>snap()),saved);
  await page.waitForFunction(()=>m.group.getObjectByName('domov').children.some(b=>b.material.map?.image instanceof Image));
  assert.equal(await page.evaluate(()=>{
    const photo=m.group.getObjectByName('domov').children.find(b=>b.material.map?.image instanceof Image);
    const fromPhoto=camera.position.clone().sub(photo.position).normalize();
    return photo.getWorldDirection(fromPhoto.clone()).dot(fromPhoto)>.65;
  }),true);
  await draw('changed');
  await page.setViewportSize({width:390,height:780});
  await launch.tap();
  await draw('mobile');
  assert.equal(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth),true);
  const box=await panel.locator('.atc-pn-head').boundingBox();
  await page.mouse.move(box.x+22,box.y+10);
  await page.mouse.down();
  await page.mouse.move(8,8);
  await page.mouse.up();
  assert.equal(await panel.count(),1);
  await page.mouse.click(8,8);
  assert.equal(await panel.count(),0);
  await page.evaluate(()=>{
    window.closet=0;
    window.addEventListener('atc:closet',()=>{ if(!document.body.dataset.panelOpen) window.closet++; });
  });
  await launch.tap();
  await button('Převléct se').tap();
  assert.equal(await page.evaluate(()=>window.closet),1);
  await page.evaluate(async()=>{
    cross(false);
    const {readHome,CAP}=await import('/js/premium/decor/model.js');
    const store=readHome(ctx.profileKey(),home.id);
    const layout=store.get(home.floor), items=layout.items.slice();
    while(items.length<CAP) items.push({type:'plant',stored:true,r:0,u:-7,v:-3});
    if(!store.save(home.floor,{...layout,items})) throw Error('Fixture storage');
    cross(true);
  });
  await launch.tap();
  await button('Nábytek').tap();
  await button('Knihovna').tap();
  assert.equal(await button('Umístit').isDisabled(),true);
  await button('Zpět').tap();
  await button('Fíkus').first().tap();
  await button('Uvolnit místo').tap();
  await button('Vrátit do katalogu').tap();
  await button('Fíkus').last().tap();
  assert.equal(await button('Umístit').isEnabled(),true);
  await page.keyboard.press('Escape');
  assert.deepEqual(await page.evaluate(()=>snap()),saved);
  const guest=await page.evaluate(async snapshot=>{
    check();
    await access.bindPremiumAccount(null);
    tick();
    if(!m.homeDecor || snap()) throw Error('Wrong expiry transition');
    cross(false);
    const {bindVisits}=await import('/js/premium/visits/api.js');
    const {grantPass}=await import('/js/premium/visits/guest.js');
    const off=bindVisits({guest:{place:'home',home},current:()=>null});
    const release=grantPass(ctx.player,home);
    cross(true);
    const event=new AbortController();
    const ok=await adapter.enterGuest(snapshot,{home,signal:event.signal,onExit:()=>{}});
    tick();
    await render();
    const count=m.homeDecor?.solids.length;
    const locked=!document.querySelector('.dc-launch') && !snap();
    event.abort();
    release();
    off();
    return {ok,count,locked,restored:!m.homeDecor};
  },saved);
  assert.deepEqual(guest,{ok:true,count:7,locked:true,restored:true});
  assert.deepEqual(errors,[]);
});
