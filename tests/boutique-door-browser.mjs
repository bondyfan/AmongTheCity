// One local game page, compare both renderers via F8. Local saves only. Use atc-heavy.
import { createServer } from 'vite';
import { join } from 'node:path';
import assert from 'node:assert/strict';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const [, , first = 'webgl', mode = 'visit'] = process.argv;
let api = first;
const out = process.env.CAPTURE_DIR;
const server = await createServer({
  server: { host: '127.0.0.1', port: 5576, hmr: false, watch: null },
  logLevel: 'error',
});
const errors = [];
let browser, page;
const wait = (fn, arg, timeout = 70000) => page.waitForFunction(fn, arg, { timeout });
const press = key => page.keyboard.press(key);
const shot = async name => {
  if (out) await page.screenshot({path:join(out, [mode, api, name].join('-') + '.jpg'), quality:92});
};
const state = async name => {
  const snapshot = await page.evaluate(() => {
    const {player, camera, renderer, graphicsApi} = __atc;
    return {
      api: graphicsApi, time:__atc.tod, money: __atc.wallet.money(), phase: document.querySelector('.atc-boutique')?.dataset.phase,
      canvases: [...document.querySelectorAll('#game canvas')].map(c => c.id || 'gl'),
      panel: document.body.dataset.panelOpen, attached: renderer.domElement.parentElement?.id,
      action: document.querySelector('.bt-action')?.innerText, ready: __atc.career.canDress(),
      pose: [player.pos.x, player.y, player.pos.z, player.heading],
      eye: camera.position.toArray(), fov: camera.fov,
    };
  });
  console.log(name, JSON.stringify(snapshot));
  return snapshot;
};

try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome', headless:true, args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport:{width:1200,height:740}, serviceWorkers:'block'});
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack?.slice(0,600)); });
  page.on('console', m => {
    if (/Prodejna |WebGPU:|WebGL: INVALID|Error: |NotFoundError|Invalid ShaderModule|WGSL/.test(m.text())) {
      console.error(m.text().slice(0,600));
      if (m.type() === 'error') errors.push(m.text().slice(0,300));
    }
  });
  await page.route('**/*', route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.addInitScript(api => {
    localStorage.setItem('atc-settings',JSON.stringify({preset:'low',mouseLook:false,graphicsApi:api,
      season:'summer',weather:'clear',volume:0,v:2}));
    localStorage.setItem('atc-look','1-m06-m06');
  },api);
  await page.goto(url+'?devmode',{waitUntil:'domcontentloaded',timeout:90000});
  await page.locator('.atc-mode.free').click({timeout:90000});
  await page.locator('.atc-cities input').check();
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await wait(api => window.__atc?.game.mode==='play' && __atc.graphicsApi===api && __atc.player._cit?.human,api,180000);
  console.log('Playing',api);
  console.log(await page.evaluate(async () => {
    const { player, world } = __atc;
    const time = await import('/js/worldclock.js');
    time.setSoloTime(.54);
    const {clothingPlaces,doorAt} = await import('/js/stores/clothing.js');
    const shop = clothingPlaces().find(p => p.x === 1645.4 && p.z === 880);
    await world.city.ensureTiles(shop.x,shop.z);
    world.terrain.ensure?.(shop.x,shop.z);
    const door = doorAt(world.city,shop);
    Object.assign(player.pos, {x:door.x+1.35*Math.sin(door.yaw), z:door.z+1.35*Math.cos(door.yaw)});
    player.heading=door.yaw;
    player.y=world.walkY(player.pos.x,player.pos.z);
    window.testDoor = door;
    return {shop,door};
  }));
  await wait(()=>document.querySelector('.atc-tailor')?.offsetWidth>0,null,60000);
  await page.evaluate(()=>{
    const {input,player,world,cam}=__atc;
    player.y=world.walkY(player.pos.x,player.pos.z);
    const delta=cam().camYaw-testDoor.yaw;
    input.dragX = Math.atan2(Math.sin(delta),Math.cos(delta))/.004;
  });
  await page.waitForTimeout(1400);
  await visit(0);
  if (mode === 'visit') {
    api = first === 'webgl' ? 'webgpu' : 'webgl';
    await press('F8');
    await wait(expected=>__atc.graphicsApi===expected,api,60000);
    await page.waitForTimeout(900);
    await visit(1);
  }
  async function visit(piece) {
    await page.evaluate(()=>{
      const {world,camera,renderer,player,scene} = __atc;
      const canvases = [...document.querySelectorAll('#game canvas')];
      const check = window.doorCheck = {lost:0, detached:0, maxStep:0, maxCamera:0, frames:0};
      const prev = player.mesh.position.clone(), eye = camera.position.clone();
      const observer = new MutationObserver(list=>{
        for (const m of list) for (const c of m.removedNodes) if (canvases.includes(c)) check.detached++;
      });
      observer.observe(document.querySelector('#game'),{childList:true});
      function read() {
        if (__atc.world!==world || __atc.camera!==camera || __atc.scene!==scene || __atc.renderer!==renderer ||
            canvases.some(c=>!c.isConnected || c.parentElement.id!=='game')) check.lost++;
        check.maxStep=Math.max(check.maxStep,prev.distanceTo(player.mesh.position));
        check.maxCamera=Math.max(check.maxCamera,eye.distanceTo(camera.position));
        check.frames++;
        prev.copy(player.mesh.position);
        eye.copy(camera.position);
        if (!check.done) requestAnimationFrame(read);
        else observer.disconnect();
      }
      read();
    });
    const before = await state('before');
    await shot('01-street');
    const phase = name=>wait(n=>document.querySelector('.atc-boutique')?.dataset.phase===n,name);
    const outside = async label=>{
      await wait(()=>!document.querySelector('.atc-boutique'));
      const after = await state(label);
      assert.equal(after.api,api);
      assert.equal(after.attached,'game');
      assert.deepEqual(after.canvases,before.canvases);
      assert.ok(!after.panel);
      assert.ok(after.time>before.time);
      assert.ok(Math.hypot(...after.pose.slice(0,3).map((v,i)=>v-before.pose[i]))<.12);
    };
    await press('e');
    if (mode!=='before') {
      await phase('enter');
      await shot('02-crossing');
    }
    await phase('walk');
    const inside = await state('inside');
    await shot('03-inside');
    if (mode==='before') {
      if (!inside.action?.includes('ven')) {
        await page.keyboard.down('s');
        await wait(()=>document.querySelector('.bt-action')?.textContent.includes('ven'));
        await page.keyboard.up('s');
      }
      await press('e');
      await page.waitForTimeout(600);
      const after = await state('second E');
      if (!after.action?.includes('ven') && after.phase==='walk') {
        await page.locator('.bt-exit').click();
      }
      await wait(()=>!document.querySelector('.atc-boutique[open]'));
      await page.waitForTimeout(1500);
      await state('after');
      await shot('05-return');
      console.log('Errors',errors);
    } else {
      assert.equal(inside.api,api);
      assert.ok(inside.action.includes('ven'));
      assert.ok(Math.hypot(inside.pose[0]-before.pose[0],inside.pose[2]-before.pose[2])>3);
      await press('e');
      await phase('exit');
      await wait(()=>Math.hypot(__atc.player.pos.x-testDoor.x,__atc.player.pos.z-testDoor.z)<.65);
      await shot('04-leaving');
      await outside('after');
      await shot('05-return');
      await press('e');
      await phase('approach');
      await press('e');
      await outside('quick E twice');
      await press('e');
      await phase('walk');
      await page.keyboard.down('w');
      await wait(()=>document.querySelector('.bt-action')?.textContent.includes('Dojít'));
      await page.keyboard.up('w');
      await press('e');
      await wait(()=>document.querySelector('.bt-action')?.textContent.includes('Zkusit'));
      await press('e');
      await phase('pose');
      await page.locator('.bt-card .fit-piece').nth(piece).click();
      await phase('change');
      await phase('pose');
      await shot('06-try');
      await page.locator('.bt-card .fit-buy').click();
      await wait(()=>document.querySelector('.bt-card .fit-status')?.textContent.includes('uloženo'));
      const save = await page.evaluate(()=>__atc.career.debug.snapshot());
      console.log('purchase',save.money,save.wardrobe.paid,save.pos);
      assert.equal(save.money, before.money - [149,219][piece]);
      assert.ok(save.wardrobe.paid.worn & (1 << piece));
      assert.ok(save.wardrobe.paid.owned & (1 << piece));
      assert.ok(Math.hypot(save.pos.x-before.pose[0],save.pos.z-before.pose[2])<.1);
      await press('Escape');
      await phase('walk');
      await press('Escape');
      await outside('after fitting');
      await shot('07-fitted');
      const check = await page.evaluate(()=>{doorCheck.done=true;return doorCheck;});
      console.log('continuity',check);
      assert.equal(check.detached+check.lost,0);
      assert.ok(check.maxStep<.35 && check.maxCamera<.95);
      await press('c');
      await wait(()=>__atc.cam().armFoot);
      await page.waitForTimeout(700);
      await press('e');
      await phase('walk');
      await page.keyboard.down('s');
      await wait(()=>Math.hypot(__atc.player.pos.x-testDoor.x,__atc.player.pos.z-testDoor.z)<1.1);
      await page.keyboard.up('s');
      await press('e');
      await outside('after first person exit');
      await wait(()=>__atc.cam().armFoot);
      await shot('09-eyes');
      await press('c');
      await wait(()=>!__atc.cam().armFoot);
      const key = piece ? 's' : 'a';
      await page.keyboard.down(key);
      await wait(p=>Math.hypot(__atc.player.pos.x-p[0],__atc.player.pos.z-p[2])>.48,before.pose);
      await page.keyboard.up(key);
      await wait(()=>__atc.player.speed===0);
      const walking = await state('walking again');
      await shot('08-control');
      const front = await page.evaluate(()=>window.testDoor);
      assert.ok((walking.eye[0]-front.x)*Math.sin(front.yaw)+(walking.eye[2]-front.z)*Math.cos(front.yaw)>0,
        'the follow camera stayed on the street side of the display');
      assert.deepEqual(errors,[]);
    }
  }
} catch (error) {
  await state('failure').catch(()=>{});
  await shot('error').catch(()=>{});
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close();
  await server.close();
}
