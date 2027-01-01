// One isolated guest and one WebGPU page per invocation under atc-heavy.
// Run once normally and once with --touch. No live accounts or services.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { PAVEMENT } from '../js/welcome/kuba/route.js';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const touch = process.argv.includes('--touch'), dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const key = k => page.keyboard.press(k);
const wait = (fn,timeout=20000) => page.waitForFunction(fn,null,{timeout});
const hit = item => touch ? item.tap() : item.click();
const button = name => page.getByRole('button',{name,exact:true});
const ring = () => page.locator('.atc-phone-back.atc-open .atc-phone .kb-banner');
const line = () => page.locator('.atc-phone-back.atc-open .kb-line');
const control = code => page.locator('.touch-controls [data-control="'+code+'"]');
const closed = () => wait(()=>!__atc.phone.isOpen && !document.body.dataset.phoneCall &&
  !window.rings && !document.body.dataset.panelOpen && !document.querySelector('.kb-banner,.kb-line') &&
  !__atc.player._cit?.state?.phoneGrip && !__atc.scene.getObjectByName('Mobil v ruce'));
async function shot(name) {
  await page.evaluate(()=>checkGPU());
  if (touch) assert.deepEqual(await page.evaluate(()=>{
    const phone=document.querySelector('.atc-open .atc-phone').getBoundingClientRect();
    return [...document.querySelectorAll('#status-hud, #speedo, #fuel, .touch-pad, [data-control="Space"]')]
      .filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width && r.right>phone.left && r.left<phone.right && r.bottom>phone.top;
      }).map(el=>el.id || el.className);
  }),[],name+' obscures HUD');
  if (dir) await page.screenshot({path:dir+'/'+(touch?'touch-':'desktop-')+name+'.jpg',quality:92});
}
async function checkGrip() {
  // The detailed idle pose can move just the rendered hand, leaving the
  // socket (and a test that checks only its parent) in the right place.
  const error = await page.evaluate(()=>{
    const {player,scene,phone}=__atc;
    const cit=player._cit, {cluster,handR}=cit.parts;
    const glass=scene.getObjectByName('Displej mobilu');
    if (!glass?.visible || glass.parent.parent!==handR || glass.material.map.image!==phone.display)
      throw Error('Missing local phone glass');
    const i=cit.state.phoneGrip.tip;
    const bones=cluster.hgMotion?.bones ?? cluster.skeleton.boneMatrices;
    const wrist=player.mesh.position.clone().fromArray(cit.avatar.rig.worldP,i*3)
      .applyMatrix4(cluster.matrix.clone().fromArray(bones,i*16)).applyMatrix4(cluster.matrixWorld);
    return wrist.distanceTo(handR.getWorldPosition(player.mesh.position.clone()));
  });
  assert.ok(error<.01,'Visible wrist drifted '+error+' m from the phone socket');
}
async function choices(n=2) {
  assert.deepEqual(await page.locator('.atc-phone .kb-action').evaluateAll(nodes=>nodes.map(b=>{
    const {x,y,width,height} = b.getBoundingClientRect();
    return height>=44 && document.elementFromPoint(x+width/2,y+height/2)===b;
  })),Array(n).fill(true));
}
async function invite() {
  // Advance only the disposable invitation timer. The real campaign
  // creates the call and takes all answers from the live input handlers.
  await page.evaluate(()=>{
    checkGPU();
    const s = __atc.career.kubaCampaign();
    delete s.kuba.called;
    delete s.kuba.outcome;
    s.elapsed = 119.9;
  });
  await ring().waitFor();
  await wait(()=>__atc.phone.screen.ringing && __atc.career.kubaCampaign().elapsed>=120.35);
  await choices();
}
async function gestures() {
  const box=await ring().boundingBox(), x=box.x+36, y=box.y+55;
  if (touch) {
    const cdp=await page.context().newCDPSession(page);
    for (const [type,touchPoints] of [['touchStart',[{x,y}]],['touchMove',[{x:12,y}]],['touchEnd',[]]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await cdp.detach();
  } else {
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(12,y);
    await page.mouse.up();
  }
  assert.ok(await ring().isVisible(),'drag out keeps ringing');
  if (touch) await page.touchscreen.tap(8,12);
  else await page.mouse.click(8,12);
  await closed();
}
async function holdPad() {
  const box=await page.locator('.touch-pad').boundingBox();
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+.8*box.width,y:box.y+.5*box.height}]});
  return cdp;
}
async function driver() {
  await page.evaluate(()=>{
    const {player,world,career}=__atc;
    const c=career.debug.garage.car;
    c.unlocked = true;
    const x=c.x-1.6*Math.cos(c.heading), z=c.z+1.6*Math.sin(c.heading);
    Object.assign(player.pos,{x,z});
    player.y=world.walkY(x,z);
  });
  await page.waitForTimeout(500);
  await invite();
  await key('e');
  if (touch) assert.equal(await control('KeyE').isVisible(),false);
  await page.waitForTimeout(250);
  assert.ok(await page.evaluate(()=>!__atc.player.boarding && !__atc.game.car && !__atc.input.keys.has('KeyE')));
  await key('Escape');
  await closed();
  if (touch) await control('KeyE').tap(); else await key('e');
  await wait(()=>__atc.game.car && !__atc.player.doorAnim && __atc.player.driverAction && !__atc.player.driverAction.phone);
  if (!await page.evaluate(()=>__atc.cam().fpView)) {
    if (touch) await control('KeyC').tap(); else await key('c');
  }
  await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
  let cdp;
  if (touch) cdp=await holdPad();
  else await page.keyboard.down('d');
  await invite();
  await wait(()=>__atc.game.car.steer>.08 && !__atc.game.car._hbPrev);
  await shot('car');
  assert.ok(await page.evaluate(()=>__atc.phone.dock===__atc.game.car && __atc.input.moveX>.5 &&
    __atc.phone.display && !__atc.scene.getObjectByName('Mobil v ruce')));
  if (touch) {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const b=await control('Space').boundingBox();
    assert.ok(b);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width/2,y:b.y+b.height/2}]});
    await wait(()=>__atc.input.keys.has('Space') && __atc.game.car._hbPrev);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await cdp.detach();
    await hit(button('Přijmout'));
  } else {
    await key('e');
    await key('p');
    assert.equal(await page.evaluate(()=>__atc.input.moveX),1);
    await page.keyboard.up('d');
    await page.keyboard.down('Space');
    await wait(()=>__atc.input.keys.has('Space') && __atc.game.car._hbPrev);
    await page.keyboard.up('Space');
  }
  await line().waitFor();
  await choices();
  await wait(()=>!__atc.game.car._hbPrev && Math.abs(__atc.game.car.steer)<.02);
  await key('e');
  assert.ok(await page.evaluate(()=>__atc.input.moveX===0 && !__atc.input.keys.has('Space') &&
    __atc.game.car===__atc.player.inCar && !__atc.player.exiting && !__atc.input.keys.has('KeyE')));
  if (touch) await hit(button('Přijedu')); else await key('1');
  await closed();
  await wait(()=>__atc.career.kubaCampaign().kuba.enRoute && voices.includes('accepted'));
  assert.deepEqual(await page.evaluate(()=>__atc.worldMap.waypoint),PAVEMENT);
  assert.ok(await page.evaluate(()=>__atc.career.kubaCampaign().phase==='explore' && __atc.game.car &&
    !__atc.player.exiting && !__atc.footCombat.stats.shots && !__atc.footCombat.stats.blows));
  if (touch) await control('KeyE').tap(); else await key('e');
  await wait(()=>!__atc.game.car && !__atc.player.exiting);
  console.log('PASS mounted phone, steering, brake, seat, accepted navigation only, exit after call');
}

try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',isMobile:touch,hasTouch:touch,
    viewport:touch ? {width:844,height:390} : {width:1280,height:720}});
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message);});
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError|Invalid ShaderModule/.test(m.text())) errors.push(m.text()); });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (!u.startsWith(url) || !['HEAD','GET'].includes(r.request().method())) return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(mobile=>{
    localStorage.setItem(mobile?'atc-settings-mobile':'atc-settings',JSON.stringify({
      preset:mobile?'auto':'high',
      graphicsApi:'webgpu',season:'summer',weather:'clear',volume:.45,chatVoice:true,v:2}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:70,savedAt:10,
      freeCharacter:{name:'Zkušební řidič',realistic:true},pos:{x:25,z:-122,h:1},look:'1-m01-m01',
      car:{kind:'fabia',color:0xab7635,x:35,z:-114,h:0,fuel:19,damage:.13},
      welcome:{v:1,phase:'explore',elapsed:70}}));
    window.checkGPU=()=>{
      const canvas=document.getElementById('atc-webgpu');
      const device=canvas?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || !canvas.clientWidth ||
        device.adapterInfo.isFallbackAdapter!==false || !device.adapterInfo.vendor || __atc.net)
        throw Error('Active hardware WebGPU required');
      return [__atc.graphicsApi,device.adapterInfo.vendor,device.adapterInfo.architecture,__atc.settings.preset];
    };
  },touch);
  await page.goto(url+'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').waitFor({timeout:95000});
  await hit(page.locator('.atc-welcome:enabled'));
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:85000});
  await hit(page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}));
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcomeReady(),210000);
  console.log('GPU',await page.evaluate(()=>checkGPU()));
  await page.evaluate(async()=>{
    const {cachedSound}=await import('/js/audio.js');
    const start=AudioBufferSourceNode.prototype.start;
    window.voices=[];
    window.rings=0;
    AudioBufferSourceNode.prototype.start=function(...args) {
      start.apply(this,args);
      if (this.loop && this.buffer && this.buffer===cachedSound('story/phone-ring')) {
        rings++;
        this.addEventListener('ended',()=>rings--,{once:true});
      }
      for (const id of ['call','callback','declined','accepted'])
        if (this.buffer && this.buffer===cachedSound('dubina/mise/'+id)) voices.push(id);
    };
  });
  await wait(()=>__atc.career.debug.garage.car?.owned && __atc.career.kubaCampaign());
  await page.evaluate(()=>__atc.footCombat.arms.refillSlot(1));
  await key('2');
  await wait(()=>__atc.footCombat.armed);
  if (touch) await page.locator('.touch-controls[data-mode="armed"]').waitFor();
  const pad=touch && await holdPad();
  await invite();
  await wait(()=>__atc.scene.getObjectByName('Displej mobilu')?.visible && !__atc.footCombat.armed);
  assert.match(await ring().innerText(),/Příchozí hovor[\s\S]*Kuba/);
  await wait(()=>rings===1);
  if (pad) {
    assert.ok(await page.evaluate(()=>__atc.input.moveX>.5));
    await pad.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await pad.detach();
    assert.equal(await page.evaluate(()=>__atc.input.moveX),0);
    console.log('PASS held pad across weapon stow');
  }
  await page.waitForTimeout(700);
  await shot('ring');
  await checkGrip();
  if (touch) await hit(button('Odmítnout')); else await key('x');
  await closed();
  await invite();
  await gestures();
  await invite();
  await key('Escape');
  await closed();
  await invite();
  await wait(()=>__atc.career.kubaCampaign().kuba.outcome==='missed',35000);
  await closed();
  assert.deepEqual(await page.evaluate(()=>voices),[]);
  await key('p');
  await hit(button('Zprávy'));
  await button('Navigovat ke Kubovi').waitFor();
  await key('Escape');
  console.log('PASS handheld, decline, drag/outside, Escape, 12 s timeout, messages');
  if (!touch) {
    await page.mouse.click(640,360);
    await wait(()=>!!document.pointerLockElement,5000);
  }
  await invite();
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false);
  if (touch) await hit(button('Přijmout')); else {
    await page.keyboard.down('Enter');
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    await key('e');
    await key('m');
  }
  await line().waitFor();
  await wait(()=>!rings && voices.includes('call') && document.querySelector('.kb-speaker')?.textContent==='Kuba');
  await choices();
  await shot('offer');
  await checkGrip();
  if (touch) await hit(button('Teď ne')); else await key('2');
  await closed();
  await wait(()=>voices.includes('declined'));
  if (!touch) {
    await wait(()=>!!document.pointerLockElement,5000);
    await page.evaluate(()=>document.exitPointerLock());
    await key('c');
    await wait(()=>__atc.cam().armFoot);
    console.log('PASS mouse look restored');
  }
  await wait(()=>!document.querySelector('.kb-subtitle, .atc-toast'));
  await invite();
  if (touch) await hit(button('Přijmout'));
  else {
    await wait(()=>__atc.scene.getObjectByName('Displej mobilu')?.visible);
    await page.waitForTimeout(600);
    await shot('first-person');
    const b = await button('Přijmout').boundingBox();
    await page.mouse.dblclick(b.x+b.width/2,b.y+b.height-12);
  }
  await line().waitFor();
  await key('Escape');
  await closed();
  if (!touch) {
    await key('c');
    await wait(()=>!__atc.cam().armFoot);
  }
  assert.ok(await page.evaluate(()=>!__atc.footCombat.stats.shots && !__atc.footCombat.stats.blows &&
    !__atc.worldMap.open && !__atc.game.car && !__atc.player.boarding && !__atc.input.attackHeld));
  console.log('PASS pickup, existing voice and subtitles, refuse ride, hang up, no combat or boarding');
  await page.evaluate(()=>__atc.wanted.add('rvacka'));
  await invite();
  const count=await page.evaluate(()=>voices.length);
  if (touch) await hit(button('Přijmout')); else await key('Enter');
  await page.locator('.kb-postponed').waitFor();
  await choices(1);
  assert.match(await line().innerText(),/hledá policie.*Zavolám/);
  await page.waitForTimeout(700);
  await shot('wanted');
  if (touch) {
    await page.setViewportSize({width:568,height:320});
    await page.waitForTimeout(300);
    await choices(1);
    await shot('compact');
    await page.setViewportSize({width:844,height:390});
  }
  if (touch) await hit(button('Zavěsit')); else await key('x');
  await closed();
  assert.ok(await page.evaluate(n=>voices.length===n && __atc.wanted.stars() &&
    __atc.career.kubaCampaign().kuba.awaitClean && !__atc.career.kubaCampaign().kuba.enRoute,count));
  await page.evaluate(()=>__atc.wanted.clear());
  await ring().waitFor();
  await hit(button('Odmítnout'));
  await closed();
  console.log('PASS pursuit apology, no ordinary intro, no mission, automatic call after clearance');
  await page.evaluate(()=>{__atc.career.kubaCampaign().kuba.paid=true;});
  await invite();
  await hit(button('Přijmout'));
  await wait(()=>voices.includes('callback'));
  assert.doesNotMatch(await line().innerText(),/Kč|pade/);
  await page.evaluate(()=>__atc.wanted.add('rvacka'));
  await key('1');
  await page.locator('.kb-postponed').waitFor();
  await closed();
  assert.equal(await page.evaluate(()=>!!__atc.career.kubaCampaign().kuba.enRoute),false);
  await page.evaluate(()=>{__atc.career.kubaCampaign().kuba.paid=false;__atc.wanted.clear();});
  await ring().waitFor();
  await key('Escape');
  await closed();
  console.log('PASS paid callback, new pursuit during offer, automatic hangup and redial');
  await driver();
  assert.deepEqual(errors,[]);
  console.log('PASS',touch?'touch':'desktop',await page.evaluate(()=>checkGPU()));
} catch (error) {
  console.error('Failure',errors.slice(0,3),await page?.evaluate(()=>({
    api:window.__atc?.graphicsApi, boot:document.querySelector('#enter-label')?.textContent,
    screen:document.querySelector('.atc-open')?.innerText?.slice(0,180),voices:window.voices,
    kuba:window.__atc?.career?.kubaCampaign()?.kuba, car:window.__atc?.game.car?.kind,
    garage:window.__atc?.career?.debug?.garage?.car?.kind,
  })).catch(()=>{}));
  throw error;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}
