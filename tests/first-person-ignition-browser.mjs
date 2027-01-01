// Run via atc-heavy with PLAYWRIGHT_MODULE and optional CAPTURE_DIR.
// One offline guest. Only the parked cars and daylight are prepared. The
// normal E, C, F handlers, simulation, seat camera and WebGPU draw stay live.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';

if (!process.env.ATC_HEAVY_SLOT) throw Error('Run via atc-heavy');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const dir = process.env.CAPTURE_DIR;
const errors = [];
let server, browser, page;
const wait = (fn,timeout=30000) => page.waitForFunction(fn,null,{timeout});
const press = (key,delay=0) => page.keyboard.press(key,{delay});

try {
  if (dir) await mkdir(dir,{recursive:true});
  server = await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'});
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--mute-audio']});
  page = await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:'block'});
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.stack?.slice(0,420));});
  page.on('console',m=>{if (/GPUValidation|Invalid ShaderModule|WGSL reader/.test(m.text())) errors.push(m.text().slice(0,220));});
  await page.routeWebSocket('**/*',ws=>ws.close());
  await page.route('**/*',route=>{
    const req=route.request(), u=req.url();
    if (u.startsWith(url+'account/')) return route.fulfill({json:{}});
    if (!u.startsWith(url) || !['HEAD','GET'].includes(req.method()) ||
        /\/(api|local-assets|assets\/(music|radio|club-music))\//.test(u)) return route.abort();
    return route.continue();
  });
  await page.addInitScript(()=>{
    localStorage.setItem('atc-settings',JSON.stringify({graphicsApi:'webgpu',v:2,preset:'medium',
      season:'summer',weather:'clear',resScale:1,mouseLook:false,volume:.45,chatVoice:false}));
    localStorage.setItem('atc-look-free','1-m06-m06');
    localStorage.setItem('atc-save-free',JSON.stringify({v:3,money:2500,played:130,savedAt:10,
      freeCharacter:{name:'Marek',realistic:true},look:'1-m06-m06',pos:{x:92774,z:62109,h:-1.9}}));
  });
  await page.goto(url + 'hra',{waitUntil:'domcontentloaded',timeout:85000});
  await page.locator('.atc-welcome:enabled').click({timeout:135000});
  await page.locator('.fp-stage canvas[data-api=webgpu]').waitFor({timeout:160000});
  await page.getByRole('button',{name:/^Pokračovat, kde jsem skončil/}).click();
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),180000);
  console.log('GPU',await page.evaluate(async capture=>{
    function check() {
      const device=document.getElementById('atc-webgpu')?.getContext('webgpu')?.getConfiguration()?.device;
      if (__atc.graphicsApi!=='webgpu' || !(device instanceof GPUDevice) || __atc.net) throw Error('Offline WebGPU required');
      return device;
    }
    const device = check();
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.54);clock.overrideSky(.54);
    const {WorldRenderer}=await import('/js/webgpu/renderer.js');
    const {carAudioState}=await import('/js/caraudio.js');
    const {audioGraph}=await import('/js/audio.js');
    const {ctx,motors}=audioGraph();
    const meter=ctx.createAnalyser();
    meter.fftSize=2048;
    motors.connect(meter);
    const signal=new Float32Array(meter.fftSize);
    const {game,world,settings,traffic,player,vehicles,parked,fuel,camera}=__atc;
    await world.city.ensureTiles(92793,62098);
    settings.traffic=0;
    traffic.resetTrips();
    const p = window.probe = {check};
    p.park=(kind,i)=>{
      check();
      const h=Math.atan2(60,-6.11), x=92800-i*8, z=62083.7-i*.8;
      const c=p.car=vehicles.add(kind,x,z,h,0x264f7c);
      c.unlocked=true;c.ignition='off';
      c.y=world.surfaceY(x,z,player.y).y;
      fuel.fill(c,Infinity);
      parked.push(c);
      const px=x-1.66*Math.cos(h)-.38*Math.sin(h), pz=z+1.66*Math.sin(h)-.38*Math.cos(h);
      Object.assign(player.pos,{x:px,z:pz});
      Object.assign(player,{y:world.walkY(px,pz),heading:h-Math.PI/2,speed:0,vy:0,grounded:true});
      p.shots={};p.rows=[];p.motor=[];p.stage='';
    };
    const draw=WorldRenderer.prototype.render;
    WorldRenderer.prototype.render=function(frame) {
      const result=draw.call(this,frame);
      if (!p.stage || frame.camera!==camera || game.car!==p.car) return result;
      if (this.device!==check()) throw Error('WebGPU changed');
      const c=game.car, root=c.mesh.userData.cabin;
      const {stage,drivetrain,voices}=carAudioState(), body=c.mesh.userData.body;
      meter.getFloatTimeDomainData(signal);
      let sum=0;
      for (const sample of signal) sum+=sample*sample;
      p.motor.push({phase:p.stage,state:c.ignition,at:performance.now()-c.fireAt,
        stage,rpm:drivetrain?.rpm??0,mix:voices?.frameBuf[3]??0,rms:Math.sqrt(sum/signal.length),
        pitch:body.rotation.x-c._pitch,roll:body.rotation.z-c._roll-(c._crushR??0),
        speed:c.speed,flare:c.flare??0});
      const key=root?.getObjectByName('Ignition key'), plug=root?.getObjectByName('Ignition plug');
      const hand=root?.getObjectByName('Right hand');
      if (!hand || !key) return result;
      const pinch=hand.morphTargetInfluences[7], rim=hand.morphTargetInfluences[4]+hand.morphTargetInfluences[5];
      const gap=key.position.distanceTo(plug.position);
      const q=root.getObjectByName('Ignition housing').quaternion.clone().invert().multiply(plug.quaternion);
      const angle=2*Math.atan2(q.z,q.w);
      const state=c.ignition;
      const row={stage:p.stage,state,pinch,rim,gap,angle,key:key.position.toArray(),hand:hand.position.toArray(),
        at:performance.now(),fireAt:c.fireAt,speed:c.speed};
      p.rows.push(row);
      function shot(name) {
        if (name in p.shots) return;
        row.shot=name;
        p.shots[name]=capture ? this.canvas.toDataURL('image/jpeg',.94).split(',')[1] : '';
      }
      if (p.stage==='start') {
        if (state==='off' && pinch>.7 && gap>.23) shot.call(this,'01-pickup');
        else if (state==='off' && pinch>.98 && gap>.11 && gap<.22) shot.call(this,'02-lift');
        else if (gap>.037 && gap<.108) shot.call(this,'03-align');
        else if (gap<.037 && state==='cranking' && angle>1) shot.call(this,'04-insert');
        else if (state==='cranking' && angle<.24) shot.call(this,'05-turn');
        else if (state==='running' && pinch>.95 && angle>.60) shot.call(this,'06-spring');
        else if (state==='running' && rim>.08 && rim<.94) shot.call(this,'07-release');
        else if (state==='running' && rim>.99) shot.call(this,'08-running');
      } else if (p.stage==='stop' && state==='off') {
        if (pinch>.98 && gap>.08 && gap<.225) shot.call(this,'09-withdraw');
        if (rim>.99 && gap>.23) shot.call(this,'10-off');
      } else if (p.stage==='empty' && state==='off' && pinch>.95 && gap>.08) {
        shot.call(this,'failed-release');
      } else if (p.stage==='cancelled' && pinch>.5 && gap>.12) {
        shot.call(this,'cancelled-hold');
      }
      return result;
    };
    return [__atc.graphicsApi,device.constructor.name,device.adapterInfo.vendor];
  },!!dir));
  for (const [i,kind] of ['fabia','van','octavia'].entries()) {
    await page.evaluate(args=>probe.park(...args),[kind,i]);
    await wait(()=>__atc.world.ready(__atc.player.pos),90000);
    await press('e');
    await wait(()=>__atc.game.car===probe.car && __atc.player.driverAction?.car===probe.car && !__atc.player.doorAnim);
    await wait(()=>!__atc.player.driverAction.phone);
    if (!await page.evaluate(()=>__atc.cam().fpView)) await press('c');
    await wait(()=>__atc.cam().fpView && __atc.cam().cabin);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(()=>!!probe.car.mesh.userData.cabin.getObjectByName('Ignition key')),kind!=='octavia');
    console.log('Seated',kind);
    if (kind==='fabia') {
      await press('f',470);
      await page.evaluate(()=>{probe.stage='cancelled';});
      await page.waitForTimeout(550);
      assert.ok(await page.evaluate(()=>probe.car.ignition==='off' && probe.rows.at(-1)?.rim>.99));
      await page.evaluate(()=>{probe.stage='failure';});
      await press('f',870);
      await page.evaluate(()=>{
        probe.check();
        if (probe.car.ignition!=='cranking') throw Error('Starter was not engaged');
        probe.stage='empty';
        probe.car._fuel=0;
      });
      await wait(()=>probe.car.ignition==='off' && probe.rows.at(-1)?.rim>.99);
      await page.evaluate(()=>__atc.fuel.fill(probe.car,Infinity));
    }
    await page.evaluate(()=>{probe.stage='start';});
    await press('f',860);
    if (kind!=='octavia' && dir) await page.screenshot({path:join(dir,kind+'-hud.jpg'),quality:92});
    await wait(()=>probe.car.ignition==='running');
    await page.waitForTimeout(2180);
    await page.evaluate(()=>{probe.stage='stop';});
    await press('f',780);
    await wait(()=>probe.car.ignition==='off');
    await page.waitForTimeout(850);
    const {rows,shots,motor}=await page.evaluate(()=>{probe.check();probe.stage='';return {rows:probe.rows,shots:probe.shots,motor:probe.motor};});
    console.log(kind,rows.length,Object.keys(shots));
    if (dir) {
      await writeFile(join(dir,kind+'.json'),JSON.stringify(rows));
      await writeFile(join(dir,kind+'-motor.json'),JSON.stringify(motor));
      for (const [name,data] of Object.entries(shots))
        await writeFile(join(dir,kind+'-'+name+'.jpg'),Buffer.from(data,'base64'));
    }
    const run=motor.filter(r=>r.phase==='start' && r.state==='running');
    const crank=motor.filter(r=>r.phase==='start' && r.state==='cranking');
    const peak=run.reduce((a,b)=>a.rpm>b.rpm?a:b), idle=run.at(-1);
    const shake=rows=>Math.max(...rows.map(r=>Math.hypot(r.pitch,r.roll)));
    console.log('Engine',kind,{peak,idle,crank:shake(crank),catch:shake(run)});
    assert.ok(peak.stage==='ready' && peak.mix>idle.mix+300 && peak.rpm>idle.rpm+300);
    assert.ok(run.some(r=>r.rms>.001 && r.at<700));
    assert.ok(shake(crank)>.0005 && shake(run)>.001 && shake([idle])<1e-6);
    assert.ok(motor.every(r=>Math.abs(r.speed)<.035 && (r.state==='running' || r.flare===0)));
    assert.ok(motor.at(-1).rpm===0 && shake([motor.at(-1)])<1e-6);
    if (kind!=='octavia') {
      const start=rows.filter(r=>r.stage==='start');
      assert.ok(start.some(r=>r.pinch>.99 && r.gap>.05));
      assert.ok(start.some(r=>r.state==='cranking' && r.pinch>.99 && r.gap<.001 && r.angle<.24));
      assert.ok(rows.some(r=>r.state==='running' && r.rim>.99 && r.gap<.001));
      assert.ok(rows.at(-1).rim>.99 && rows.at(-1).gap>.23);
    } else assert.equal(rows.length,0);
    await press('e');
    await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.doorAnim && !__atc.player.exiting);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS WebGPU, driver camera, interrupted hold, key, return, shutdown and push-button');
} catch (error) {
  console.error(errors.slice(-4),await page?.evaluate(()=>window.probe && [probe.car?.kind,probe.car?.ignition,
    __atc.cam(),probe.rows?.at(-1),document.body.innerText.slice(-220)]).catch(()=>null));
  throw error;
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}
