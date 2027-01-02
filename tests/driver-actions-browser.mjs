// One offline guest page. Run via atc-heavy with CAPTURE_DIR set.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
const dir=process.env.CAPTURE_DIR;
if (!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with CAPTURE_DIR');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let browser, server, page;
const log=[], errors=[];
const wait=(fn,arg,timeout=30000)=>page.waitForFunction(fn,arg,{timeout});
const key=k=>page.keyboard.press(k);
const click=()=>page.mouse.click(545,310);
const right={button:'right'};
const drag=(x,y)=>page.evaluate(([x,y])=>{check();__atc.input.dragX+=x;__atc.input.dragY+=y},[x,y]);
async function snap(name) {
  const state=await page.evaluate(()=>{
    const gpu=check();
    const {game,player,footCombat:foot,cam,camera}=__atc;
    const c=game.car, d=player.driverAction, root=c?.mesh.userData.cabin;
    const palm=root?.getObjectByName('Right hand');
    const wheel=root?.userData.steering;
    const rimError=side=>{
      const hand=root.getObjectByName(side<0?'Left hand':'Right hand');
      const point=hand.position.clone();
      gripFrame(wheel,side,point,hand.quaternion.clone());
      return hand.position.distanceTo(point);
    };
    const guns=new Set();
    (c?.mesh ?? player.mesh).traverseVisible(o=>{
      if(o.material?.userData?.heldWeapon && o.layers.test(camera.layers)) guns.add(o.parent);
    });
    return {gpu,kind:c?.kind,steer:c?.steer,speed:c?.speed,handbrake:c?._hbPrev,
      position:[c?.x,c?.z],yaw:c?.heading,view:cam(),arm:d?.raise,brake:d?.brake,
      leftError:wheel && rimError(-1),rightError:wheel && !d?.weight ? rimError(1) : undefined,
      lever:d?.parking.lever.rotation.x,hand:palm?.position.toArray(),contact:d?.parking.contact.toArray(),
      error:d && palm && d.brake>=1 ? palm.position.distanceTo(d.parking.contact) : undefined,
      gun:foot.arms.gun?.label,models:[...guns].map(g=>g.name),rounds:foot.arms.ammo?.rounds,
      reserve:foot.arms.ammo?.reserve,shots:foot.stats.shots,hit:foot.stats.last,health:__atc.vitals.hp(),
      panes:Object.entries(c?.panes??{}).map(([id,p])=>[id,p.hits.length]),driver:!!d};
  });
  log.push({name,...state});
  console.log(name,JSON.stringify(state));
  await writeFile(join(dir,'webgpu.json'),JSON.stringify(log,null,2));
  await page.screenshot({path:join(dir,name+'.jpg'),quality:90});
  return state;
}
try {
  await mkdir(dir,{recursive:true});
  server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({viewport:{width:1152,height:680},serviceWorkers:'block'});
  page.setDefaultTimeout(75000);
  page.on('pageerror',e=>{errors.push(e.message); console.error(e.message,e.stack?.slice(0,480))});
  page.on('response',r=>{
    if (r.url().startsWith(url) && r.status()>=400 && r.request().resourceType()==='script')
      console.error('Module failed',r.status(),new URL(r.url()).pathname);
  });
  page.on('console',m=>{
    if (/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL/.test(m.text())) {
      if(errors.length<4) console.error(m.text().slice(0,450));
      errors.push(m.text().slice(0,210));
    }
  });
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(u.startsWith(url+'local-assets/')) return r.abort();
    return u.startsWith(url) && r.request().method()==='GET' ? r.continue() : r.abort();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-car-camera-used','1'); // Start outside for the manual camera switch.
    localStorage.setItem('atc-settings',JSON.stringify({v:2,preset:'medium',graphicsApi:'webgpu',
      season:'summer',weather:'clear',resScale:1,mouseLook:false,volume:0,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:25,z:-122,h:Math.PI}}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-look','1-m06-m06');
    window.check=()=>{
      if (window.__atc?.graphicsApi!=='webgpu') throw Error('WebGPU inactive');
      const dev=document.querySelector('#atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (!(dev instanceof GPUDevice)) throw Error('GPU device missing');
      const {vendor,architecture,description}=dev.adapterInfo;
      return {api:__atc.graphicsApi,device:dev.constructor.name,vendor,architecture,description};
    };
  });
  await Promise.race([
    new Promise((_,reject)=>page.once('pageerror',reject)),
    page.goto(url+'?devmode',{waitUntil:'domcontentloaded'}).then(()=>
      page.locator('.atc-mode.free:enabled').click({timeout:135000})),
  ]);
  await page.locator('.atc-cities input').uncheck({timeout:12000});
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.55);clock.overrideSky(.55);
  });
  await page.getByRole('button',{name:'Pardubice',exact:true}).click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),null,180000);
  console.log('Active GPU',await page.evaluate(()=>check()));
  await page.evaluate(async()=>{window.gripFrame=(await import('/js/driver-pose/wheel.js')).gripFrame});
  await wait(()=>{
    check();
    window.loan=__atc.parked.find(c=>c.parkOrigin==='loan' && c.color===0x2061aa &&
      Math.hypot(c.x-__atc.player.pos.x,c.z-__atc.player.pos.z)<50);
    return !!window.loan;
  });
  await page.evaluate(()=>{
    const {player,world,footCombat,bikes}=__atc;
    for(const slot of [1,2]) if(!footCombat.arms.owns(slot)) footCombat.arms.refillSlot(slot);
    for(const side of [-1,1]) {
      const x=loan.x+side*1.6*Math.cos(loan.heading), z=loan.z-side*1.6*Math.sin(loan.heading);
      Object.assign(player.pos,{x,z});
      player.y=world.walkY(x,z);
      if(!bikes?.nearest()) return;
    }
  });
  await key('2');
  await wait(()=>__atc.footCombat.arms.slot===1);
  await key('e');
  await wait(()=>__atc.player.driverAction?.car===loan);
  await key('c');
  await wait(()=>__atc.cam().cabin);
  await page.mouse.move(545,310);
  await page.mouse.down(right);
  await wait(()=>__atc.player.driverAction.raise===1);
  await page.waitForTimeout(600);
  const aim=await snap('01-aim');
  assert.equal(aim.gun,'P12');
  assert.equal(aim.models.length,1);
  await page.keyboard.down('d');
  await wait(()=>Math.abs(loan.steer)>.08);
  await click();
  await wait(()=>__atc.footCombat.stats.shots===1);
  const hit=await snap('02-glass');
  await page.keyboard.up('d');
  assert.equal(hit.rounds,11);
  assert.equal(hit.hit.material,'glass');
  await key('c');
  await wait(()=>!__atc.cam().cabin);
  await page.waitForTimeout(500);
  await click();
  await wait(()=>__atc.footCombat.stats.shots===2);
  const chase=await snap('03-chase');
  assert.deepEqual(chase.models,['P12']);
  await page.mouse.move(923,310,{steps:6});
  await wait(()=>Math.abs(__atc.cam().camYaw-loan.heading)>1.3);
  await page.waitForTimeout(800);
  const outside=await snap('03b-outside');
  assert.deepEqual(outside.models,['P12']);
  await page.mouse.move(545,310,{steps:6});
  await key('c');
  await wait(()=>__atc.cam().cabin);
  await drag(164,159);
  await page.keyboard.down('a');
  await page.keyboard.down('Space');
  await wait(()=>__atc.player.driverAction.brake===2);
  await click();
  const brake=await snap('04-brake');
  assert.ok(brake.error<.00001 && brake.handbrake && brake.steer<0 && !brake.models.length);
  assert.equal(brake.shots,2);
  await page.keyboard.up('a');
  await page.mouse.up(right);
  await page.keyboard.up('Space');
  await wait(()=>!__atc.player.driverAction.brake && !__atc.player.driverAction.reach);
  const release=await snap('05-release');
  assert.ok(release.rightError<.00001 && release.lever<brake.lever);
  await key('c');
  await wait(()=>!__atc.cam().cabin);
  await key('c');
  await wait(()=>__atc.cam().cabin);
  await key('q');
  await wait(()=>__atc.footCombat.arms.ammo.rounds===12 && !__atc.player.driverAction.raise);
  await page.keyboard.press('f',{delay:700});
  await wait(()=>loan.ignition==='running');
  await page.keyboard.down('w');
  await wait(()=>loan.speed>.7);
  await page.keyboard.down('d');
  await page.mouse.down(right);
  await wait(()=>__atc.player.driverAction.raise===1 && Math.abs(loan.steer)>.06);
  await click();
  await wait(()=>__atc.footCombat.stats.shots===3);
  const turn=await snap('06-turn');
  await page.keyboard.up('w');
  await page.keyboard.up('d');
  await page.keyboard.down('Space');
  await wait(()=>__atc.player.driverAction.brake===2 && Math.abs(loan.speed)<.5);
  await page.keyboard.up('Space');
  await wait(()=>__atc.player.driverAction.raise===1);
  assert.equal(turn.rounds,11);
  assert.ok(turn.speed>0 && turn.steer>0 && turn.hit.destroyed);
  await key('3');
  await wait(()=>__atc.footCombat.arms.slot===2 && !__atc.footCombat.arms.draw);
  await page.mouse.down();
  await wait(()=>__atc.footCombat.stats.shots>=7);
  await page.mouse.up();
  const auto=await snap('07-auto');
  assert.deepEqual(auto.models,['S30']);
  assert.ok(auto.panes.some(([,n])=>n===3));
  assert.ok(!auto.hit || auto.hit.distance>1.5);
  assert.equal(auto.health,aim.health);
  await page.mouse.up(right);
  await key('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
  const exit=await snap('08-exit');
  assert.ok(!exit.driver && !exit.view.cabin && exit.rounds===auto.rounds);
  // Exercise an instant seat change in addition to the animated E route.
  await page.evaluate(()=>{
    check();
    const {game,vehicles,player}=__atc;
    const next=vehicles.add('fabia',loan.x+6,loan.z,loan.heading,0xad4721);
    next.y=loan.y;
    player.setInCar(next);
    game.car=next;
  });
  await wait(()=>__atc.player.driverAction?.car.kind==='fabia');
  await key('c');
  await wait(()=>__atc.cam().cabin);
  await page.mouse.down(right);
  await wait(()=>__atc.player.driverAction.raise===1);
  await drag(-348,0);
  await page.waitForTimeout(450);
  await click();
  await wait(count=>__atc.footCombat.stats.shots>count,auto.shots);
  const side=await snap('09-fabia');
  assert.deepEqual(side.models,['S30']);
  assert.equal(side.hit.part,'glass');
  assert.equal(side.health,aim.health);
  assert.ok(await page.evaluate(()=>!loan.mesh.getObjectByName('Parking brake') && !loan.mesh.getObjectByName('S30')));
  await drag(348,130);
  await wait(()=>Math.abs(__atc.cam().camYaw-__atc.game.car.heading)<.03 && __atc.cam().fpPitch<-.48);
  await click();
  await wait(count=>__atc.footCombat.stats.shots>count,side.shots);
  const metal=await snap('09b-metal');
  assert.ok(metal.hit?.material==='metal' && metal.hit.distance<1 && metal.health===aim.health);
  await page.mouse.up(right);
  await key('8');
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{code:'Digit1',key:'+'})));
  assert.equal(await page.evaluate(()=>__atc.footCombat.arms.slot),2);
  await key('1');
  await wait(()=>!__atc.footCombat.arms.slot && !__atc.player.driverAction.reach);
  await drag(142,16);
  await page.keyboard.down('Space');
  await wait(()=>__atc.player.driverAction.brake===2);
  const empty=await snap('10-unarmed');
  assert.ok(!empty.models.length && empty.error<.00001 && empty.shots===metal.shots);
  assert.match(await page.locator('#controls-hint').innerText(),/2–7/);
  await page.keyboard.up('Space');
  await wait(()=>!__atc.player.driverAction.reach);
  const rest=await snap('11-rest');
  assert.ok(rest.rightError<.00001 && !rest.handbrake);
  for (const row of log) if(row.view.cabin) assert.ok(row.leftError<.00001,row.name);
  assert.deepEqual(errors,[]);
  console.log('PASS');
} catch(error) {
  console.error(await page?.evaluate(()=>[window.__atc?.graphicsApi,document.getElementById('enter-label')?.textContent,
    window.__atc?.game?.car?.kind,window.__atc?.footCombat?.arms?.slot,window.__atc?.player?.driverAction?.raise,
    window.__atc?.footCombat?.stats?.shots]).catch(()=>null));
  if (await page?.evaluate(()=>!!check()).catch(()=>false)) await snap('error').catch(()=>{});
  throw error;
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
