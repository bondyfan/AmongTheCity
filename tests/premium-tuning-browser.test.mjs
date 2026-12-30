// ATC_TUNING_BROWSER=1, PLAYWRIGHT_MODULE and optional CAPTURE_DIR.
// One isolated local page, one live vehicle. No account or payment requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';

test('WebGPU tuning in the actual game phone and garage with test entitlement', {
  skip:process.env.ATC_TUNING_BROWSER!=='1',timeout:150000,
}, async()=>{
  assert.ok(process.env.ATC_HEAVY_SLOT,'Run with atc-heavy');
  const { chromium }=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
  let server,browser,page,paid=true;
  const dir=process.env.CAPTURE_DIR;
  const errors=[];
  try {
    if (dir) await mkdir(dir,{recursive:true});
    server=await createServer({
      configFile:false,publicDir:false,logLevel:'error',optimizeDeps:{noDiscovery:true},
      resolve:{alias:{three:resolve('libs/three.module.js')}},
      plugins:[{name:'tuning-fixture',configureServer(vite){
        vite.middlewares.use('/tuning-preview',(_request,response)=>{
          response.setHeader('content-type','text/html');
          response.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/style.css"><body><canvas id="world"></canvas></body>');
        });
      }}],
      server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
    });
    await server.listen();
    const base=server.resolvedUrls.local[0];
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
    page=await browser.newPage({viewport:{width:1250,height:760},serviceWorkers:'block',hasTouch:true});
    page.setDefaultTimeout(11000);
    page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
    page.on('console',m=>{
      if(/GPUValidationError|TypeError|ReferenceError/.test(m.text())) errors.push(m.text());
      if(['warning','error'].includes(m.type()) || m.text().startsWith('World active API')) console.log(m.text().slice(0,1200));
    });
    await page.route('**/*',route=>{
      const url=route.request().url();
      if (url.startsWith(base+'assets/sounds/eng_') && /eng_(diesel|petrol|six)_low\.mp3$/.test(url))
        return route.fulfill({path:join('public','assets','sounds',url.split('/').pop())});
      if(url===base+'account/premium/status') return route.fulfill({json:{
        uid:'test-tuning',mode:'test',active:paid,serverTime:Date.now(),expiresAt:Date.now()+600000,plan:'monthly',
      }});
      return url.startsWith(base) && route.request().method()==='GET' ? route.continue() : route.abort();
    });
    await page.routeWebSocket(/^wss?:\/\/(?!127\.0\.0\.1:)/,ws=>ws.close());
    await page.goto(base+'tuning-preview');
    const api=await page.evaluate(async()=>{
      await import('/js/premium/pricing/keys.js');
      const T=await import('/libs/three.module.js');
      const {matchFrame,matchGPU}=await import('/js/anti-strike/match-gpu.js');
      const { Vehicles }=await import('/js/vehicles.js');
      const { Garage }=await import('/js/garage.js');
      const {makePhone}=await import('/js/phone.js');
      const {makePhoneHome}=await import('/js/phone-home.js');
      const access=await import('/js/premium/access.js');
      const offers=await import('/js/premium/offers/session.js');
      const {install}=await import('/js/premium/tuning/install.js');
      const {garageActions}=await import('/js/premium/garages/api.js');
      const fleet=await import('/js/premium/fleet/model.js');
      const {readAppearance,normalizeAppearance}=await import('/js/premium/tuning/model.js');
      const {initAudio,cachedSound,audioGraph}=await import('/js/audio.js');
      window.addEventListener('pointerdown',initAudio,{once:true});
      const abort=new AbortController();
      const scene=new T.Scene(), camera=new T.PerspectiveCamera(29,2,.08,100);
      camera.position.set(-4,1.9,5);
      camera.lookAt(0,.68,0);
      const sun=new T.DirectionalLight(0xfff1de,2.1), hemi=new T.HemisphereLight(0xcce6ff,0xaab3bf,1.4);
      sun.position.set(-7,8,7);
      scene.add(sun,hemi);
      const frame=matchFrame(scene,camera,{sun,hemi});
      frame.renderer.domElement={width:880,height:440};
      const canvas=document.getElementById('world');
      const backend=matchGPU(canvas,frame,abort.signal);
      backend.onError=e=>{throw Error(e.message);};
      const game={},vehicles=new Vehicles(scene);
      const garage=new Garage({vehicles,parked:[],game});
      const data={id:'one',kind:'octavia',color:0x273b96,look:0,x:0,z:0,h:0,y:0,parkIdx:null,damage:0,fuel:12,seed:1};
      garage.restore(data,true,{v:1,stored:[{...data,id:'two',kind:'roadster'}]});
      function draw() {
        frame.renderer.info.render.frame++;
        frame.scene.updateMatrixWorld(true);
        frame.camera.updateMatrixWorld();
        backend.render();
      }
      await backend.prepare(draw);
      function check(c) {
        const gpu=c.getContext('webgpu');
        const dev=gpu?.getConfiguration()?.device;
        if(!gpu || !(dev instanceof GPUDevice) || (c===canvas && (dev!==backend.device || !backend.frames)))
          throw Error('Inactive GPU');
        return 'webgpu';
      }
      const api=check(canvas);
      console.log('World active API',api,backend.label);
      const phone=makePhone(), phoneHome=makePhoneHome({phone,campaign:()=>null,balance:()=>0});
      const ctx={signal:abort.signal,phone,phoneHome,game,profileKey:()=> 'fixture:pardubice',
        graphicsApi:api, isBusy:()=>false,career:{debug:{garage},ownedVehicle:()=>garage.car},
        hint:message=>console.log(message)};
      await access.bindPremiumAccount('test-tuning',true);
      if(!access.hasPremium()) throw Error('Missing fixture');
      const unbind=fleet.bindFleet(ctx), offer=offers.bindWorld(ctx), tuning=install(ctx);
      const read=()=>readAppearance(ctx.profileKey(),fleet.listCars()[0]);
      const car=garage.car;
      const original=car.mesh.userData.registration;
      async function guestDisplay() {
        check(canvas);
        const {makeShow}=await import('/js/premium/garages/show.js');
        const {publicCars,guestRows}=await import('/js/premium/garages/model.js');
        const rows=fleet.listCars().map(c=>({...c,appearance:readAppearance(ctx.profileKey(),c)}));
        const snapshot=publicCars(rows,normalizeAppearance);
        const show=makeShow(guestRows(snapshot,normalizeAppearance));
        try {
          show.addOne();
          show.addOne();
          frame.scene=show.scene;
          frame.camera=show.camera;
          frame.camera.fov=34;
          frame.camera.aspect=2;
          frame.camera.updateProjectionMatrix();
          const box=show.boxes[0];
          frame.camera.position.set(box.x+4.4,1.52,box.z+3.35);
          frame.camera.lookAt(box.x,.69,box.z);
          const frames=backend.frames;
          draw();
          await backend.device.queue.onSubmittedWorkDone();
          if (backend.frames===frames) throw Error('Missing garage frame');
          return show.boxes.map(b=>[b.plate,b.row.id===undefined,b.mesh.userData.carState.body.carFinish.pitch]);
        } finally {
          frame.scene=scene;
          frame.camera=camera;
          show.dispose();
        }
      }
      window.sample={check,read,draw,access,original,car,garage,scene,backend,audioGraph,cachedSound,
        guestDisplay,
        open:()=>phone.show(phoneHome), bench:()=>garageActions().find(a=>a.id==='tuning').open({canUse:()=>true}),
        stop() {
          abort.abort(); tuning.dispose(); unbind(); offer.dispose(); phone.close(); backend.dispose();
          return audioGraph(true)?.ctx.close();
        }};
      phone.show(phoneHome);
      return api;
    });
    assert.equal(api,'webgpu');
    const button=name=>page.getByRole('button',{name,exact:true});
    const editor=page.locator('.atc-tuning');
    const check=async()=>{
      await page.waitForSelector('.tn-stage canvas[data-api=webgpu]');
      assert.equal(await page.evaluate(()=>sample.check(document.querySelector('.tn-stage canvas'))),'webgpu');
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
      assert.ok(await editor.evaluate(e=>e.querySelector('.atc-pn').scrollWidth<=e.querySelector('.atc-pn').clientWidth+1));
    };
    async function capture(name) {
      await check();
      if (dir) await editor.screenshot({path:join(dir,name+'.png')});
    }
    await button('Tuning').click();
    await capture('stock');
    const plate=page.locator('.tn-plate input');
    await plate.fill('ABC');
    assert.equal(await page.locator('.tn-save').isDisabled(),true);
    await plate.fill('ATC 12345');
    await capture('plate');
    await button('Rubín').click();
    for(const [label,value] of [['Disky','bronze6'],['Polep','ice'],['Ztmavení skel','smoke'],['Čalounění','tan']])
      await page.getByLabel(label,{exact:true}).selectOption(value);
    await capture('seat');
    await page.getByLabel('Zvuk motoru').selectOption('bass');
    await page.waitForFunction(()=>['diesel','petrol','six'].some(k=>sample.cachedSound('eng_'+k+'_low') instanceof AudioBuffer));
    await button('Přehrát ukázku').click();
    assert.match(await page.locator('.tn-footer span').innerText(),/Výkon auta/);
    await button('Celek').click();
    await capture('style');
    await page.getByLabel('Upravované auto').selectOption('two');
    assert.equal(await plate.inputValue(),'');
    await plate.fill('DDD 77777');
    await page.getByLabel('Čalounění').selectOption('wine');
    await capture('roadster-seat');
    await page.getByLabel('Ztmavení skel').selectOption('night');
    await page.getByLabel('Polep').selectOption('rally');
    await capture('roadster');
    await button('Přehrát ukázku').click();
    await page.getByLabel('Upravované auto').selectOption('one');
    assert.equal(await plate.inputValue(),'ATC 12345');
    await button('Uložit na auto').click();
    await page.waitForFunction(()=>sample.car.mesh.userData.carState.body.carFinish?.pitch===.93);
    assert.match(await page.locator('.tn-footer span').innerText(),/Rozpracované/);
    await page.getByLabel('Upravované auto').selectOption('two');
    assert.equal(await plate.inputValue(),'DDD 77777');
    await button('Uložit na auto').click();
    await editor.waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>sample.read()),{plate:'ATC12345',paint:'#b51735',rims:'bronze6',wrap:'ice',
      tint:'smoke',seat:'tan',sound:'bass'});
    assert.ok(await page.evaluate(async()=>{
      sample.check(document.querySelector('#world'));
      sample.draw();
      await sample.backend.device.queue.onSubmittedWorkDone();
      return sample.original===sample.car.mesh.userData.registration && sample.car.color===0x273b96;
    }));
    if(dir) await page.locator('#world').screenshot({path:join(dir,'world.png')});
    assert.deepEqual(await page.evaluate(()=>sample.guestDisplay()),[['ATC12345',true,1],['DDD77777',true,1]]);
    if(dir) await page.locator('#world').screenshot({path:join(dir,'garage.png')});
    await page.setViewportSize({width:390,height:844});
    await page.evaluate(()=>sample.bench());
    await capture('mobile');
    await button('SPZ').tap();
    await capture('mobile-plate');
    await page.setViewportSize({width:820,height:390});
    await button('Celek').tap();
    await capture('landscape');
    await page.setViewportSize({width:568,height:320});
    await capture('compact');
    await page.setViewportSize({width:320,height:568});
    await capture('small');
    await page.keyboard.press('Escape');
    await editor.waitFor({state:'detached'});
    paid=false;
    await page.setViewportSize({width:1120,height:740});
    await page.evaluate(async()=>{ await sample.access.refreshPremium(); sample.garage.accessChanged(); sample.open(); });
    await button('Tuning').click();
    await check();
    assert.equal(await plate.inputValue(),'ATC12345');
    await plate.fill('CZ1 23456');
    await button('Uložit s Premium').click();
    await page.waitForSelector('dialog.atc-offer[open]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.atc-offer[open]',{state:'detached'});
    assert.equal(await plate.inputValue(),'CZ1 23456');
    assert.equal(await page.evaluate(()=>sample.read().plate),'ATC12345');
    const box=await plate.boundingBox();
    await page.mouse.move(box.x+10,box.y+10);
    await page.mouse.down(); await page.mouse.move(2,2); await page.mouse.up();
    assert.equal(await editor.count(),1);
    await editor.evaluate(e=>{
      for (const [type,pointerId] of [['pointerdown',1],['pointercancel',1],['pointerup',1],['click',1],
        ['pointerdown',2],['pointerup',3],['click',3]])
        e.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId,clientX:2,clientY:2}));
    });
    assert.equal(await editor.count(),1);
    await page.mouse.click(2,2);
    assert.equal(await editor.count(),0);
    assert.ok(await page.evaluate(()=>sample.car.mesh.userData.carState.body.carFinish.pitch===.93));
    assert.deepEqual(errors,[]);
  } finally {
    await page?.evaluate(()=>window.sample?.stop()).catch(()=>{});
    await page?.close().catch(()=>{});
    await browser?.close();
    await server?.close();
  }
});
