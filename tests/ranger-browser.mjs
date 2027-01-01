// One offline Chrome guest. Use atc-heavy and supply an output directory.
// Stage the guest, an animal and a pump trigger. The hotel parking streamer
// must provide the pickup and the gear on its own.
import { createServer } from 'vite';
import { mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dir=process.argv[2];
const stag=process.argv.includes('--stag');
if(!dir || !process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy with an output directory');
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
let server,browser,page;
const report={species:stag?'stag':'roe',checks:[],errors:[]};
mkdirSync(dir,{recursive:true});
const wait=(fn,arg,timeout=24000)=>page.waitForFunction(fn,arg,{timeout});
const hint=s=>wait(s=>probe.hint().includes(s),s);
const key=k=>page.keyboard.press(k);
async function shot(name,view=null,hud=false) {
  const count=await page.evaluate(v=>{probe.check();probe.view=v;return probe.frames;},view);
  await wait(n=>probe.frames>n+4,count);
  const state=await page.evaluate(()=>probe.state());
  report.checks.push({name,...state});
  console.log(name,JSON.stringify(state));
  await page.screenshot({path:join(dir,name+'.jpg'),quality:94,timeout:18000,
    style:hud?undefined:'body > *:not(#atc-webgpu):not(script):not(style){visibility:hidden!important}#atc-webgpu{visibility:visible!important}'});
  await page.evaluate(()=>{probe.view=null;});
}

try {
  server=await createServer({server:{host:'127.0.0.1',port:54923,hmr:false,watch:null},logLevel:'error'});
  await server.listen();
  const url=server.resolvedUrls.local[0];
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page=await browser.newPage({serviceWorkers:'block',viewport:{width:1366,height:768}});
  const error=s=>{if(report.errors.length<6){report.errors.push(s);console.error(s);}};
  page.on('pageerror',e=>error(e.stack?.slice(0,480)));
  page.on('console',m=>{if(/Invalid ShaderModule|GPUValidation|WebGPU:|WGSL reader/.test(m.text())) error(m.text().slice(0,400));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(url) || r.request().method()!=='GET')return r.abort();
    if(u.startsWith(url+'account/')) return r.fulfill({json:{}});
    if(/\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return r.abort();
    return r.continue();
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{value:2});
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',preset:'medium',v:2,
      season:'summer',weather:'clear',resScale:1,volume:0,mouseLook:false,chatter:false,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,pos:{x:140109,z:97096,h:1.67}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded'});
  await page.locator('.atc-welcome:enabled').click({timeout:110000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click({timeout:185000});
  console.log('Continuing local guest save');
  await wait(()=>window.__atc?.graphicsApi==='webgpu' && !document.getElementById('enter-overlay') &&
    __atc.game.mode==='play',null,180000);
  report.api=await page.evaluate(async()=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice)) throw Error('Inactive WebGPU');
      if (__atc.net) throw Error('Expected offline guest');
      return device;
    }
    const device=check();
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {strapCount}=await import('/js/stores/tie-downs.js');
    const clock=await import('/js/worldclock.js');
    const {world,camera,player,game}=__atc;
    const p=window.probe={frames:0,check};
    p.time=t=>{clock.overrideTod(t);clock.overrideSky(t);};
    p.time(.58);
    p.hint=()=>document.getElementById('action-hint').textContent;
    p.state=()=>({api:__atc.graphicsApi,hint:p.hint(),count:strapCount(world.stores.bag),
      kit:!!p.car?.mesh.getObjectByName('trunk-tie-down-kit')?.visible,
      tied:!!p.car?.mesh.getObjectByName('cargo-tie-downs')?.visible,local:p.animal?.root.position.toArray(),
      pivot:p.car?.mesh.userData.rangerTailgate.rotation.x,xyz:[p.car?.x,p.car?.y,p.car?.z],
      offroad:p.car?.offroad,damage:p.car?.damage,seated:game.car?.kind,cam:!!__atc.cam().cabin,speed:p.car?.speed,lit:p.car?.mesh.userData.carState.lit,
      cargo:p.animal?.root.parent===p.car?.mesh.userData.body && p.animal?.root.visible,scale:p.animal?.root.scale.toArray()});
    p.local=(x,y,z)=>p.car.mesh.localToWorld(camera.position.clone().set(x,y,z));
    p.place=(x,z)=>{
      const v=p.local(x,0,z);
      Object.assign(player.pos,{x:v.x,z:v.z});
      Object.assign(player,{y:world.walkY(v.x,v.z),heading:p.car.heading,vy:0,speed:0,grounded:true});
    };
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      if(this.device!==device || frame.camera!==camera) return draw.call(this,frame);
      p.frames++;
      if(!p.view)return draw.call(this,frame);
      const [eye,at,angle]=p.view;
      const pos=camera.position.clone(),q=camera.quaternion.clone(),fov=camera.fov,visible=player.mesh.visible;
      camera.position.copy(p.local(...eye)); camera.lookAt(p.local(...at));
      camera.fov=angle;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      player.mesh.visible=false;
      try { return draw.call(this,frame); }
      finally {
        player.mesh.visible=visible;
        camera.position.copy(pos);camera.quaternion.copy(q);
        camera.fov=fov;camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
      }
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor,device.adapterInfo.architecture];
  });
  console.log('Active GPU',report.api);
  await wait(()=>probe.frames>12 && __atc.world.ready(__atc.player.pos),null,65000);
  report.parking=await page.evaluate(async()=>{
    const {hotelLot}=await import('/js/brezuvky/site.js');
    const {lotStalls}=await import('/js/parkinglots.js');
    const {mapFootprintClear}=await import('/js/parkspot.js');
    const {isLocked}=await import('/js/carlocks.js');
    const {world,player,parked}=__atc;
    const stalls=lotStalls(hotelLot);
    const c=probe.car=stalls[0].car;
    return {player:player.pos,visible:parked.includes(c),kind:c?.kind,colour:c?.color,cid:c?.cid,
      locked:c&&isLocked(c),stalls:stalls.map(s=>[s.car?.kind,s.clear,mapFootprintClear(world.city,s.x,s.z,s.h,5.72,2.03)])};
  });
  console.log('Parking',report.parking);
  assert.equal(report.parking.visible,true);
  assert.equal(report.parking.kind,'ranger');
  assert.equal(report.parking.locked,false);
  await page.evaluate(()=>probe.place(0,3.66));
  await hint('Otevřít čelo');
  const front=[[4.89,2.18,-6.6],[0,1.02,-.16],29];
  const rear=[[-4.7,2.4,6.45],[0,.91,.39],30];
  const open=[[1.97,3.46,5.89],[0,.99,1.84],31];
  await shot('01-Wildtrak',front);
  await shot('01a-maska',[[.21,1.37,-5.24],[0,.91,-2.14],34]);
  await shot('02-bok',[[-9.5,1.74,.19],[0,1,.19],23]);
  await shot('03-zadni-celo',rear);
  await key('e');
  await hint('Vzít popruhy');
  await wait(()=>probe.state().pivot===Math.PI/2 && probe.state().kit);
  await shot('04-korba',open);
  await shot('05-popruhy',null,true);
  await key('e');
  await wait(()=>probe.state().count===1 && !probe.state().kit);
  await hint('Zavřít čelo');
  await key('e');
  await wait(()=>probe.state().pivot===0);
  await page.evaluate(species=>{
    const {world}=__atc;
    probe.place(-2.16,2.69);
    const {x,z}=probe.local(-2.16,0,1.8);
    const a=probe.animal=world.wildlife.add({x,z,y:world.walkY(x,z),id:'ranger-qa',scale:1,species,heading:probe.car.heading});
    world.wildlife.hit(a,{x:0,z:0},999,'torso');
  },report.species);
  await hint('Vzít na ramena');
  await key('e');
  await hint('Odložit');
  await page.evaluate(()=>probe.place(0,3.66));
  await hint('Otevřít čelo');
  await key('e');
  await hint('Naložit');
  await key('e');
  await hint(stag?'Upnout':'Vyložit');
  await shot('06-naklad',open);
  assert.deepEqual(await page.evaluate(()=>probe.state().scale),[1,1,1]);
  if(stag) {
    const checkTie=async tied=>{
      await key('e');
      await hint(tied?'Uvolnit popruhy':'Upnout');
      const state=await page.evaluate(()=>probe.state());
      assert.equal(state.pivot,Math.PI/2);
      assert.equal(state.count,tied?0:1);
      assert.equal(state.tied,tied);
    };
    await checkTie(true);
    await shot('06a-upnuto',[[2.6,3.54,6.14],[0,1.22,1.9],32]);
    await shot('06b-celo',[[-3.72,2.4,4.27],[0,1.19,1.79],34]);
    await shot('06c-uvolnit',null,true);
    await checkTie(false);
    await shot('06d-uvolneno',null,true);
    await checkTie(true);
  } else {
    await key('f');
    await wait(()=>probe.state().pivot===0);
  }
  await shot('07-nalozeno',rear);
  await page.evaluate(()=>probe.place(-1.36,-.31));
  await page.waitForTimeout(700);
  await key('e');
  await wait(()=>__atc.game.car===probe.car && !__atc.player.doorAnim && !__atc.player.boarding);
  if(await page.evaluate(()=>probe.car.ignition==='off')) await page.keyboard.press('f',{delay:700});
  await wait(()=>probe.car.ignition==='running');
  await shot('08-denni-sviceni',front);
  if(!await page.evaluate(()=>__atc.cam().cabin)) await key('c');
  await wait(()=>__atc.cam().cabin);
  await shot('09-ridic');
  await key('c');
  await page.evaluate(()=>probe.time(.001));
  await page.waitForTimeout(1700);
  await shot('10-noc',front);
  await shot('11-noc-zadni',rear);
  await page.evaluate(()=>probe.time(.51));
  // Isolate the real U-hold path from distance to the nearest mapped pump.
  report.pump=await page.evaluate(async()=>{
    const {indexPumps,pumpAt}=await import('/js/pumps.js');
    const {world,fuel}=__atc;
    const c=probe.car,{x,z}=c;
    const fixture={t:'fuel',n:'Benzina',p:[x,z],cv:[x,z,0,1,6,6]};
    indexPumps([fixture]);
    if(pumpAt(world.city,x,z)!==fixture)throw Error('Missing fixture');
    return {fixture:true,before:fuel.levelOf(c),tank:fuel.tankOf(c.kind),type:fuel.fuelTypeOf(c.kind)};
  });
  assert.equal(report.pump.type,'nafta');
  await page.keyboard.down('u');
  try {await wait(l=>__atc.fuel.levelOf(probe.car)>l+.32,report.pump.before,8000);}
  finally {await page.keyboard.up('u');}
  report.pump.after=await page.evaluate(()=>__atc.fuel.levelOf(probe.car));
  console.log('Fuel',report.pump);
  assert.equal(await page.evaluate(()=>probe.car.ignition),'running');
  await page.evaluate(()=>{probe.origin=probe.local(0,0,0);});
  await page.keyboard.down('w');
  try {
    await wait(()=>Math.hypot(probe.car.x-probe.origin.x,probe.car.z-probe.origin.z)>8,null,15000);
  } finally {await page.keyboard.up('w');}
  await shot('12-jizda',null,true);
  if(stag) await shot('12a-popruhy',rear);
  await shot('13-teren',[[5.79,1.72,-6.08],[0,.93,-.33],30]);
  await page.keyboard.down('s');
  try {await wait(()=>Math.abs(probe.car.speed)<.28,null,5000);} finally {await page.keyboard.up('s');}
  assert.equal(await page.evaluate(()=>probe.state().cargo),true);
  if(stag) {
    const {local}=report.checks.find(c=>c.name==='07-nalozeno');
    for (const sample of [...report.checks.filter(c=>c.seated),await page.evaluate(()=>probe.state())]) {
      assert.ok(sample.cargo && sample.tied && !sample.count);
      assert.equal(sample.pivot,Math.PI/2);
      assert.deepEqual(sample.local,local);
    }
    await key('e');
    await wait(()=>!__atc.game.car && !__atc.player.exiting && !__atc.player.doorAnim);
    await page.evaluate(()=>probe.place(0,3.8));
    await hint('Uvolnit popruhy');
    await key('e');
    await hint('Vyložit úlovek');
    await key('f');
    await hint('Naložit');
    await shot('14-vylozeno',null,true);
    const state=report.checks.at(-1);
    assert.ok(!state.cargo && !state.tied && state.count===1);
    assert.deepEqual(state.scale,[1,1,1]);
    await key('f');
    await wait(()=>probe.state().pivot===0);
    await shot('15-zavreno',rear);
  }
  assert.ok(report.checks.some(c=>c.offroad>.5 && c.speed>2),'missing meadow drive');
  assert.deepEqual(report.errors,[]);
} catch(e) {
  console.error(await page?.evaluate(()=>({api:window.__atc?.graphicsApi,mode:window.__atc?.game.mode,
    panel:document.querySelector('.fp-status')?.textContent,
    hint:window.probe?.hint(),player:window.__atc?.player.pos,boot:document.getElementById('enter-label')?.textContent,
    seat:window.__atc?.game.car?.kind,ignition:window.probe?.car?.ignition,frames:window.probe?.frames})).catch(()=>null));
  if(report.api)await page?.screenshot({path:join(dir,'debug.jpg'),timeout:6000}).catch(()=>{});
  throw e;
} finally {
  writeFileSync(join(dir,'ranger.json'),JSON.stringify(report,null,2));
  try {await browser?.close();} finally {await server?.close();}
}
