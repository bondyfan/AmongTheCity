// Run one anonymous, offline Welcome save via atc-heavy. The scenario starts
// before the call on Palackého or resumes a trip on the access road
// (RESUME=1). HANDOVER=1 uses short position fixtures for the drop-off,
// with real inputs to leave the car, reboard and start the train mission.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { STATION_DROPOFF as stop, STATION_HOST as host } from '../js/welcome/station-meet.js';
import { TURN, ENTRY, APPROACH, BEND, distance } from '../js/welcome/kuba/route.js';
import { lines } from '../js/welcome/kuba/dialogue.js';
import { invitation } from '../js/welcome/story/m2/invite.js';
if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const { CAPTURE_DIR:dir,TOUCH,CALLBACK,HANDOVER,QUIET_ROADS } = process.env;
const RESUME = HANDOVER || process.env.RESUME;
let server, browser, page;
const errors = [];
const gpu = () => page.evaluate(()=>window.__atc?.graphicsApi==='webgpu' &&
  !!document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device);
const shot = async name => {
  assert.ok(await gpu(),'WebGPU required for captures');
  if (dir) await page.screenshot({path:dir+'/'+name+'.jpg',quality:90});
};
async function log(label) {
  assert.ok(await gpu(),'WebGPU required');
  console.log(label,await page.evaluate(()=>{
    const a=window.__atc;
    if (!a?.career.welcome()) return document.body.innerText.slice(0,200);
    const {game:{car},player,career,scene,wallet,fps,navigation,worldMap}=a;
    const k=scene.getObjectByName('Kuba');
    const {phase,kuba,elapsed}=career.welcome();
    return {phase,kuba,time:+elapsed.toFixed(2),ready:career.welcomeReady(),player:player.pos,car:car && [car.x,car.z,car.heading,
      car.speed,car.ignition,car.damage,!!car.seats?.[1]],gps:worldMap?.waypoint,
      end:navigation?.route?.at(-1),Kuba:k?.position.toArray(),fps,money:wallet.money(),
      host:scene.getObjectByName('dubina-organizer')?.position.toArray(),wanted:a.wanted.stars(),voices:window.rideIds,
      hint:document.querySelector('.kb-trip')?.textContent};
  }));
}
const wait = (fn,timeout=30000)=>page.waitForFunction(fn,null,{timeout});
async function play() {
  await page.locator('.atc-welcome:enabled').click({timeout:60000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:65000});
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil'}).click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay') &&
    __atc.career.welcome()?.revision,150000);
  assert.ok(await gpu(),'This test needs an active WebGPU canvas');
  console.log('renderer',await page.evaluate(()=>__atc.graphicsApi));
  await wait(()=>__atc.career.welcomeReady() && __atc.career.debug.garage.car?.owned,60000);
}
const press = async selector => TOUCH ? page.locator(selector).tap() : page.locator(selector).click();
async function checkRadio(selector) {
  const clear=await page.locator(selector).evaluate(el=>{
    const r=document.querySelector('#radio:not(.hidden)')?.getBoundingClientRect();
    const box=el.getBoundingClientRect();
    return !r || box.top>=r.bottom || box.bottom<=r.top || box.right<=r.left || box.left>=r.right;
  });
  assert.ok(clear,selector+' overlaps the radio');
}
async function checkSubtitle() {
  const overlap=await page.locator('.kb-subtitle').evaluate(el=>{
    const b=el.getBoundingClientRect();
    const hits=[];
    for (const selector of ['.kb-trip','#speedo','#nav-hud','#radio','#car-damage']) {
      const item=document.querySelector(selector);
      if (!item || getComputedStyle(item).visibility==='hidden') continue;
      const r=item.getBoundingClientRect();
      if (r.width && r.height && b.top<r.bottom && b.bottom>r.top && b.right>r.left && b.left<r.right)
        hits.push([selector,r.toJSON(),b.toJSON()]);
    }
    return hits;
  });
  assert.deepEqual(overlap,[]);
}
try {
  if (dir) await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:5496,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:TOUCH ? {width:844,height:390} : {width:1160,height:680},
    hasTouch:!!TOUCH,isMobile:!!TOUCH});
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.stack?.slice(0,400));});
  page.on('console',m=>{ if (/\[welcome\]|GPUValidationError/.test(m.text())) { errors.push(m.text()); console.error(m.text().slice(0,360)); } });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if (u.includes('/local-assets/') || u.includes('/assets/loading/')) return r.abort();
    if (u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if (u.includes('/dubina-v1/')) return r.fulfill({json:{top:[],best:null}});
    return u.startsWith(url) ? r.continue() : r.abort();
  });
  await page.addInitScript(({resume,entry,quiet,handover})=>{
    if (sessionStorage.getItem('kb')) return;
    sessionStorage.setItem('kb','1');
    for (const key of ['atc-settings','atc-settings-mobile']) localStorage.setItem(key,
      JSON.stringify({...(handover ? {} : {preset:'low'}),mouseLook:false,graphicsApi:'webgpu',season:'summer',weather:'clear',volume:.5,chatVoice:true,v:2,
        ...(quiet ? {traffic:0,peds:0,police:0} : {})}));
    const welcome=resume ? {phase:'kuba',elapsed:240,kuba:{called:120,deadline:300,picked:true}} :
      {phase:'explore',elapsed:109};
    const pos=resume ? {x:entry.x+1.9,z:entry.z,h:Math.PI} : {x:893,z:-492.7,h:1.82};
    const car=resume ? {...entry,h:Math.PI} : {x:892.5,z:-494.5,h:1.82};
    localStorage.setItem('atc-save-free-welcome',JSON.stringify({v:3,money:2500,played:welcome.elapsed,savedAt:10,
      look:'1-m01-m01',freeCharacter:{name:'Petr Novák'},welcome:{v:1,revision:'kuba-test',...welcome},pos,
      car:{kind:'octavia',...car,color:0x2061aa,fuel:40}}));
  },{resume:!!RESUME,entry:ENTRY,quiet:!!QUIET_ROADS,handover:!!HANDOVER});
  await page.goto(url+(QUIET_ROADS?'?devmode':''),{waitUntil:'domcontentloaded',timeout:85000});
  await play();
  await page.evaluate(async ([ids,invitation])=>{
    // Record actual Web Audio starts. Preloading a file or displaying fallback
    // captions alone cannot satisfy the dialogue assertions.
    const {cachedSound}=await import('/js/audio.js');
    const start=AudioBufferSourceNode.prototype.start;
    window.rideIds=[];
    window.fanfares=0;
    AudioBufferSourceNode.prototype.start=function(...args) {
      start.apply(this,args);
      if (!this.buffer) return;
      if (this.buffer===cachedSound('mission-passed')) fanfares++;
      const id=ids.find(name=>cachedSound('dubina/mise/'+name)===this.buffer)
        ?? invitation.find(name=>cachedSound('dubina/m2/'+name)===this.buffer);
      if (id) rideIds.push(id);
    };
  },[Object.keys(lines),invitation]);
  await log('Start');
  await wait(()=>__atc.worldMap?.markers?.some(m=>m.label?.startsWith('Na Dubinu!')));
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car && !__atc.player.doorAnim,14000);
  if (HANDOVER && !TOUCH) {
    await page.locator('.car-camera-hint').waitFor();
    await shot('camera-tip');
    await page.keyboard.press('c');
    await wait(()=>__atc.cam().fpView && !document.querySelector('.car-camera-hint'));
    await page.keyboard.press('c');
    await wait(()=>!__atc.cam().fpView);
  }
  if (await page.evaluate(()=>__atc.game.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
  await wait(()=>__atc.game.car.ignition==='running',6000);
  await page.evaluate(()=>{
    window.fares=[];
    __atc.wallet.onChange((_,delta,label)=>{ if (label?.startsWith('Kuba')) fares.push(delta); });
  });
  await page.waitForTimeout(2100);
  await log('Before');
  await shot('before');
  if (HANDOVER) await handover();
  else {
    if (!RESUME) await takeCall();
    if (!TOUCH) await driveAndReload();
  }
  assert.deepEqual(errors,[]);
} catch (err) {
  await log('Failure').catch(()=>{});
  console.log('Nearby traffic',await page.evaluate(()=>{
    const c=window.__atc?.game.car;
    return c && [...__atc.traffic.cars].filter(t=>Math.hypot(t.x-c.x,t.z-c.z)<14)
      .map(({kind,x,z,speed})=>({kind,x,z,speed}));
  }).catch(()=>null));
  await shot('failure').catch(()=>{});
  throw err;
} finally {
  await page?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  await server?.close();
}

async function handover() {
  await wait(()=>__atc.game.car?.seats?.[1]?.inCar===__atc.game.car && !!__atc.game.car && !__atc.player.doorAnim && !__atc.game.car.seats[1].doorAnim,48000);
  const seat = await page.evaluate(()=>{
    window.car=__atc.game.car;
    window.b=car.seats[1];
    window.kuba=b.mesh;
    return {uid:b.uid,body:b._cit?.avatar?.id,sex:b._cit?.avatar?.meta?.sex,visible:b.mesh.visible,seat:b.seat};
  });
  console.log('Seat',seat);
  assert.equal(seat.sex,'m');
  assert.equal(seat.seat,1);
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  const out=await page.evaluate(()=>({seat:car.seats?.[1]===b,mesh:!!b.mesh.parent,visible:b.mesh.visible,phase:__atc.career.welcome().phase,outcome:__atc.career.welcome().kuba.outcome,hint:document.querySelector('.kb-trip')?.textContent}));
  console.log('Out',out);
  assert.ok(out.seat && out.mesh && out.visible && out.phase==='kuba');
  assert.match(out.hint,/Kuba čeká v autě.*s do konce/);
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car===car && !__atc.player.doorAnim && !document.querySelector('.kb-waiting'));
  assert.ok(await page.evaluate(()=>car.seats[1]===b && b.mesh===kuba));
  console.log('Reboard OK');
  for(const p of [{x:110,z:-96},{x:110,z:-77},stop]){
    await page.evaluate(p=>{
      Object.assign(car,{x:p.x,z:p.z,y:__atc.world.surfaceY(p.x,p.z).y,heading:-Math.PI/2,speed:0,yaw:0,_lat:0});
      Object.assign(__atc.player.pos,p);
      car.mesh.position.set(p.x,car.y,p.z);
      car.mesh.rotation.y=car.heading;
    },p);
    await page.waitForTimeout(380);
  }
  await wait(()=>document.querySelector('.kb-trip')?.textContent.includes('přeskočit'),25000);
  await page.keyboard.press('e');
  await wait(()=>__atc.career.welcome().kuba.outcome==='delivered',22000);
  const panel=page.locator('.wn-next:visible');
  await panel.waitFor();
  console.log('Arrival',await panel.innerText());
  const pass=page.locator('body > .mission-pass:visible');
  await pass.waitFor({timeout:4000});
  assert.equal(await pass.locator('.mp-title').textContent(),'Mise splněna');
  assert.match(await pass.locator('.mp-amount').textContent(),/^\+850\sKč$/);
  assert.match(await pass.locator('.mp-guide').textContent(),TOUCH ? /Mobil.*Kampaně/ : /P.*telefon.*Kampaně/);
  await page.waitForTimeout(960);
  await shot('passed');
  assert.equal(await page.evaluate(()=>fanfares),1);
  console.log('Victory',await pass.innerText());
  if (!TOUCH) {
    await page.keyboard.press('p');
    await page.getByRole('button',{name:'Kampaně',exact:true}).click();
    await page.locator('.atc-phone').getByRole('button',{name:'Navigovat ke Kubovi na hlavák',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await wait(()=>!__atc.phone.isOpen);
    await testMap();
  }
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  await page.waitForTimeout(6000);
  assert.ok(await page.evaluate(()=>__atc.scene.getObjectByName('Kuba')===kuba));
  await page.evaluate(()=>{
    const {x,z}=kuba.position;
    Object.assign(__atc.player.pos,{x:x+1.6,z});
    __atc.player.y=__atc.world.walkY(x+1.6,z);
  });
  await panel.getByRole('button',{name:'Začít'}).waitFor();
  if (TOUCH) await panel.getByRole('button',{name:'Začít'}).tap();
  else await page.keyboard.press('e');
  await wait(()=>document.querySelector('.kb-objective')?.textContent.includes('vchodu'),35000);
  const train=await page.evaluate(()=>[__atc.scene.getObjectByName('Kuba')===kuba,__atc.wallet.money(),document.querySelector('.kb-objective').textContent]);
  console.log('Train',train);
  assert.ok(train[0] && train[1]===3350);
}

async function testMap() {
  const opening=()=>wait(()=>__atc.phone.isOpen && document.querySelector('.ph-to-map') && !__atc.worldMap.open,2500);
  for (const key of ['Escape','m']) {
    await page.keyboard.press('m');
    await opening();
    await page.keyboard.press(key);
    await page.waitForTimeout(740);
    assert.ok(await page.evaluate(()=>!__atc.phone.isOpen && !__atc.worldMap.open && !document.body.dataset.panelOpen));
  }
  await page.keyboard.press('m');
  await opening();
  await shot('phone-map');
  await wait(()=>__atc.worldMap.open && !__atc.phone.isOpen);
  await page.keyboard.press('m');
  await wait(()=>!__atc.worldMap.open && !document.body.dataset.panelOpen);
  console.log('Map opens after phone, M and Escape cancel');
}

async function takeCall() {
  await page.locator('.kb-banner').waitFor();
  await log('Calling');
  await shot('calling');
  await checkRadio('.kb-banner');
  if (CALLBACK) {
    await wait(()=>__atc.career.welcome().kuba.outcome==='missed');
    assert.equal(await page.locator('.kb-banner').count(),0);
    if (TOUCH) await page.setViewportSize({width:390,height:844});
    await page.keyboard.press('p');
    await page.getByRole('button',{name:'Zprávy',exact:true}).click();
    await shot('callback');
    await page.getByRole('button',{name:'Navigovat ke Kubovi',exact:true}).click();
  } else {
    if (TOUCH) await press('.kb-banner .kb-yes');
    else await page.keyboard.press('p');
    await page.locator('.kb-line').waitFor();
    await page.waitForTimeout(380);
    await shot('offer');
    for (const selector of ['.kb-line .kb-yes','.kb-line .kb-no']) {
      assert.ok(await page.locator(selector).evaluate(el=>{
        const {x,y,width,height}=el.getBoundingClientRect();
        return height>=44 && document.elementFromPoint(x+width/2,y+height/2)===el;
      }));
    }
    await press('.kb-line .kb-yes');
  }
  if (TOUCH && CALLBACK) await page.setViewportSize({width:844,height:390});
  assert.equal(await page.evaluate(()=>__atc.career.welcome().phase),'explore');
  await page.keyboard.press('e');
  await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
  const door=await page.evaluate(()=>{
    const {player,world,worldMap}=__atc;
    const {x,z}=worldMap.waypoint;
    const original={x:player.pos.x,z:player.pos.z};
    Object.assign(player.pos,{x:x+1.6,z});
    player.y=world.walkY(x+1.6,z);
    return original;
  });
  await page.getByRole('button',{name:'Začít',exact:true}).click();
  await wait(()=>__atc.career.welcome().phase==='kuba');
  await page.evaluate(({x,z})=>{
    Object.assign(__atc.player.pos,{x,z});
    __atc.player.y=__atc.world.walkY(x,z);
  },door);
  await page.keyboard.press('e');
  await wait(()=>__atc.game.car && !__atc.player.doorAnim);
  if (await page.evaluate(()=>__atc.game.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
  await wait(()=>__atc.game.car.ignition==='running');
  await page.waitForTimeout(2100);
  await log('Accepted');
  assert.equal(await page.evaluate(()=>rideIds.includes('accepted')),!CALLBACK);
  await shot('accepted');
  await checkRadio('.kb-trip');
  if (!CALLBACK) await checkSubtitle();
  if (TOUCH) {
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(900);
    await shot('portrait');
    await checkRadio('.kb-trip');
  }
}

async function driveAndReload() {
  await page.keyboard.press('c');
  await page.keyboard.press('c');
  // Pure pursuit via the ordinary analogue controls. Do not write to the
  // player, car, quest state, wallet or the game's navigation.
  if (RESUME) await wait(()=>__atc.game.car?.seats?.[1]?.inCar,15000);
  await page.evaluate(async ({stop,TURN,ENTRY,BEND,resume})=>{
    const {CAR}=await import('/js/config.js');
    const {input,game,career}=__atc;
    const pickup=[[877.8,-490.6],[861,-484.5]];
    const roads=[[821,-469.6],[788,-457],[761,-446.4],[740,-438.3],[664,-400.6],[615,-376],
      [519,-327.8],[492,-314.3],[466,-300.8],[342,-245.7],[292,-223.5],[257,-208.2],
      [235,-199.2],[214,-190.8],[189,-183.8],[168,-178.4],[140,-173.9],[115,-173.1],
      [109,-173],[107.3,-168],[107.2,-153.5],[110.2,-141],[TURN.x,TURN.z],
      [ENTRY.x,ENTRY.z],[110.2,-100],[BEND.x,BEND.z],[110.6,-78],[111.6,-76.9],
      [116.1,-76],[stop.x,stop.z]];
    if (resume) roads.splice(0,roads.findIndex(([x,z])=>x===ENTRY.x && z===ENTRY.z));
    let i=0,ride=false;
    const clamp=n=>Math.min(1,Math.max(-1,n));
    function drive() {
      const w=career.welcome(), c=game.car, stick=input.touch;
      if (!c || w.kuba.outcome || w.phase!=='kuba') {stick.active=false;return;}
      if (!ride && w.kuba.picked) { ride=true; i=0; }
      const path=ride ? roads : pickup;
      const d=([x,z])=>Math.hypot(x-c.x,z-c.z);
      const left=d(path.at(-1)), v=Math.abs(c.speed);
      const look=Math.max(4,Math.min(16,v*.96));
      while (i+1<path.length && d(path[i])<look) i++;
      const [x,z]=path[i],gap=Math.max(1,d(path[i]));
      const across=(x-c.x)*Math.cos(c.heading)-(z-c.z)*Math.sin(c.heading);
      const lock=CAR.steerMax/(1+CAR.steerSpeedK*v*3.6);
      const angle=Math.atan(2*2.7*across/(gap*gap));
      const pace=!ride ? 7 : c.z>-94 ? 4.4 : c.z>-149 ? 6 : c.x>155 ? 13 : c.x>126 ? 9 : 4.7;
      let want=Math.min(pace,Math.sqrt(Math.max(0,(left-1.6)*6)));
      // Brake for the live queue at lights and pedestrian crossings.
      const cs=Math.cos(c.heading),sn=Math.sin(c.heading);
      for (const other of __atc.traffic.cars) {
        const dx=other.x-c.x,dz=other.z-c.z,forward=-dx*sn-dz*cs;
        if (forward<1 || forward>37 || Math.abs(dx*cs-dz*sn)>(c.wid+other.wid)/2+.15) continue;
        const room=forward-(c.len+other.len)/2-1.6;
        const lead=Math.max(0,other.speed*Math.cos(c.heading-other.heading));
        want=Math.min(want,Math.sqrt(Math.max(0,lead*lead+6*room)));
      }
      const brake=left<2.5 || want<.3 && v<1;
      stick.active=true;
      stick.mx=clamp(angle/lock*(1+v*v*.004));
      stick.mz=brake ? 0 : -clamp((want-v)*.55);
      if (brake) input.keys.add('Space'); else input.keys.delete('Space');
      requestAnimationFrame(drive);
    }
    drive();
  },{stop,TURN,ENTRY,BEND,resume:!!RESUME});
  if (!RESUME) {
    await wait(()=>__atc.game.car?.seats?.[1] || __atc.career.welcome().kuba.outcome,24000);
    await log('Boarding');
    await shot('boarding');
    await wait(()=>__atc.career.welcome().kuba.picked,13000);
  }
  await log('On board');
  await shot('seat');
  if (RESUME) {
    const [x,z]=await page.evaluate(()=>__atc.navigation.route.at(-1));
    assert.ok(distance({x,z},APPROACH)<1);
    assert.doesNotMatch(await page.locator('#toasts').innerText(),/po Palackého/);
  }
  if (!RESUME) {
    await wait(()=>__atc.game.car.x<450 || __atc.career.welcome().kuba.outcome,140000);
    await log('Palackého');
    await shot('street');
    await wait(()=>__atc.game.car.x<115 || __atc.career.welcome().kuba.outcome,140000);
    await log('Turn');
    await shot('turn');
  }
  await wait(()=>__atc.game.car?.z>-89 || __atc.career.welcome().kuba.outcome,50000);
  assert.equal(await page.evaluate(()=>__atc.career.welcome().phase),'kuba');
  await log('Aisle');
  await shot('aisle');
  assert.match(await page.locator('.kb-trip').innerText(),/doleva/);
  await wait(()=>document.querySelector('.kb-trip')?.textContent.includes('vpravo') ||
    __atc.career.welcome().kuba.outcome,16000);
  await log('Approach');
  await shot('approach');
  await wait(()=>__atc.game.car?.speed<.4 || __atc.career.welcome().kuba.outcome,15000);
  await shot('stopped');
  const approach = await page.evaluate(()=>({pin:__atc.worldMap.waypoint,end:__atc.navigation.route?.at(-1),
    host:__atc.scene.getObjectByName('dubina-organizer')?.position.toArray()}));
  await page.evaluate(()=>{
    const scene=__atc.scene, first=scene.getObjectByName('dubina-organizer');
    window.meet={gap:0,replaced:false};
    let last=performance.now();
    function observe() {
      const current=scene.getObjectByName('dubina-organizer'),now=performance.now();
      if (current) {
        if (first!==current) meet.replaced=true;
        last=now;
      } else meet.gap=Math.max(meet.gap,Math.round(now-last));
      if (scene.getObjectByName('Kuba')) requestAnimationFrame(observe);
    }
    observe();
  });
  await wait(()=>__atc.career.welcome().kuba.outcome,46000);
  await log('End');
  await shot('station');
  assert.equal(await page.evaluate(()=>__atc.career.welcome().kuba.outcome),'delivered');
  const atExit = await page.evaluate(()=>{
    const {game:{car},scene,career}=__atc, {kuba}=career.welcome();
    const {x,z}=scene.getObjectByName('Kuba').position;
    return {car:{x:car.x,z:car.z},x,z,paid:kuba.paid};
  });
  console.log('Exit',atExit);
  assert.ok(distance(atExit.car,stop)<=3.8 && atExit.paid);
  const checkHost=async()=>{
    await wait(()=>__atc.scene.getObjectByName('dubina-organizer') &&
      __atc.worldMap.markers.filter(m=>m.label?.startsWith('Na Dubinu!')).length===1,15000);
    console.log('organizer',await page.evaluate(()=>({api:__atc.graphicsApi,
      phase:__atc.career.welcome().phase,walking:!!__atc.scene.getObjectByName('Kuba')})));
  };
  await checkHost();
  await shot('passenger');
  await page.waitForFunction(host=>{
    const k=__atc.scene.getObjectByName('Kuba')?.position;
    return k && Math.hypot(k.x-host.x,k.z-host.z)<1.5;
  },host,{timeout:10000});
  await log('Walking');
  await shot('walking');
  const greeted=await page.evaluate(()=>{
    const {x,z}=__atc.scene.getObjectByName('Kuba').position;
    return {x,z,toast:document.getElementById('toasts')?.innerText,panel:!!document.body.dataset.panelOpen,meet:window.meet};
  });
  console.log('Greeting',greeted);
  assert.ok(distance(atExit,greeted)>1 && distance(greeted,host)>1);
  assert.match(greeted.toast,/850 Kč/);
  assert.doesNotMatch(greeted.toast,/pořádá závody na Dubinu/);
  assert.equal(await page.evaluate(()=>__atc.career.welcome().next.transfer),'train');
  const heard=await page.evaluate(()=>rideIds);
  console.log('Recorded speech',heard);
  const expected=RESUME ? ['reboard','left','park',...invitation] :
    [...(CALLBACK?[]:['accepted']),'pickup','map','turn','access','left','park',...invitation];
  assert.deepEqual(heard.filter(id=>expected.includes(id)),expected);
  assert.equal(heard.includes(RESUME?'pickup':'reboard'),false);
  assert.equal(greeted.panel,false);
  assert.deepEqual(approach.pin,stop);
  assert.ok(approach.end && distance({x:approach.end[0],z:approach.end[1]},stop)<1);
  assert.ok(approach.host && distance({x:approach.host[0],z:approach.host[2]},host)<1);
  await wait(()=>__atc.career.welcome().phase==='station',36000);
  const read=()=>page.evaluate(()=>[__atc.wallet.money(),__atc.career.welcome().kuba.outcome]);
  const end=await read();
  assert.deepEqual(await page.evaluate(()=>window.fares),[850]);
  await page.reload({waitUntil:'domcontentloaded'});
  await play();
  await log('Restored');
  await checkHost();
  assert.deepEqual(await read(),end);
}
