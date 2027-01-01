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
const preset=process.env.PRESET || 'medium';
async function snap(name) {
  const state=await page.evaluate(()=>{
    check();
    const {game:{car},cam,camera,settings,traffic}=__atc;
    const lens=car?.mesh.getObjectByName('Driver lens 0');
    const points=[];
    if(lens) {
      const attr=lens.geometry.attributes.position;
      for(let i=0;i<attr.count;i++) {
        const p=camera.position.clone().fromBufferAttribute(attr,i).applyMatrix4(lens.matrixWorld).project(camera);
        points.push([p.x,p.y]);
      }
    }
    const axis=k=>points.map(p=>p[k]);
    const v=window.views,b=window.second;
    const relative=car && b && b.mesh.parent ? car.mesh.worldToLocal(b.mesh.position.clone()) : null;
    return {kind:car?.kind,pos:car&&[car.x,car.z,car.heading],speed:car?.speed,view:cam(),
      behind:relative && [relative.x,relative.z,b.speed,!!b.ai,b.mesh.userData.carState.lit],
      glass:lens && [Math.min(...axis(0)),Math.max(...axis(0)),Math.min(...axis(1)),Math.max(...axis(1))],
      traffic:traffic.cars.size,preset:settings.preset,frames:v.frames,passes:v.passes,rear:v.rear,draws:v.draws};
  });
  log.push({name,...state});
  console.log(name,JSON.stringify(state));
  await writeFile(join(dir,'webgpu.json'),JSON.stringify(log,null,2));
  await page.screenshot({path:join(dir,name+'.jpg'),quality:95});
  return state;
}
async function bench(visible) {
  const sample=await page.evaluate(async visible=>{
    check();
    loan.mesh.getObjectByName('Interior mirror').visible=visible;
    const v=window.views;
    for(let i=0;i<8;i++) await new Promise(requestAnimationFrame);
    const start=v.frames, passes=v.passes, t=performance.now();
    while(performance.now()-t<5000) await new Promise(requestAnimationFrame);
    const ms=performance.now()-t;
    const {width,height}=document.querySelector('#atc-webgpu');
    return {visible,frames:v.frames-start,ms,fps:(v.frames-start)*1000/ms,width,height,
      preset:__atc.settings.preset,passes:v.passes-passes,traffic:__atc.traffic.cars.size};
  },visible);
  assert.equal(sample.passes>0,visible);
  log.push(sample);
  console.log('fps',sample);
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
  await page.addInitScript(preset=>{
    localStorage.setItem('atc-settings',JSON.stringify({v:2,preset,graphicsApi:'webgpu',
      season:'summer',weather:'clear',resScale:preset==='auto'?undefined:1,mouseLook:false,volume:0,chatter:false,chatVoice:false}));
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
  },preset);
  await Promise.race([
    new Promise((_,reject)=>page.once('pageerror',reject)),
    page.goto(url + 'hra',{waitUntil:'domcontentloaded'}).then(()=>
      page.locator('.atc-welcome:enabled').click({timeout:135000})),
  ]);
  console.log('Free game');
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.55);clock.overrideSky(.55);
  });
  await page.getByRole('button',{name:'Pokračovat, kde jsem skončil',exact:true}).click({timeout:15000});
  await wait(()=>window.__atc?.game.mode==='play' && !document.getElementById('enter-overlay'),null,180000);
  console.log('Active GPU',await page.evaluate(()=>check()));
  const choice=await page.evaluate(async()=>(await import('/js/settings.js')).quality.choice);
  assert.equal(choice,preset);
  console.log('Quality choice',choice);
  await page.evaluate(async()=>{
    const {WindowPass}=await import("/js/webgpu/window-pass.js");
    const v=window.views={frames:0,passes:0};
    const render=WindowPass.prototype.render;
    WindowPass.prototype.render=function(encoder,world){
      const rear=world.draws.windows.active.find(view=>view.rear);
      v.frames++; v.rear=!!world.draws.windows.rear?.lens;
      if(rear) {v.passes++; v.draws=rear.draws.length;}
      return render.call(this,encoder,world);
    };
  });
  await page.evaluate(()=>{
    check();
    const {game,vehicles,player}=__atc;
    window.loan=vehicles.add('octavia',25,-122,Math.PI,0x2061aa);
    loan.y=player.y;
    player.setInCar(loan);
    game.car=loan;
  });
  await wait(()=>__atc.player.driverAction?.car===loan);
  await key('c');
  await wait(()=>__atc.cam().cabin);
  await wait(()=>loan.mesh.getObjectByName('Driver lens -1') && window.views.frames>3);
  await page.waitForTimeout(3800);
  await bench(true);
  if(process.env.COMPARE) {
    await bench(false);
    await bench(false);
    await bench(true);
  }
  const first=await snap('01-octavia');
  assert.ok(first.glass && first.rear && first.draws>0);
  await page.evaluate(()=>{
    check();
    const {vehicles,world,settings,traffic}=__atc;
    // Keep an unrelated collision from moving the parked test car during
    // the scripted pass. Both the benchmark and drive use normal traffic.
    const density=settings.traffic, race=traffic._race;
    settings.traffic=0;
    traffic.resetTrips();
    traffic._race=race;
    window.restoreDensity=()=>{settings.traffic=density};
    Object.assign(loan,{x:10,z:-176.8,heading:Math.PI/2,y:world.walkY(10,-176.8),speed:0,yaw:0});
    window.second=vehicles.add('bmw',loan.x+10,loan.z,loan.heading,0xef2413);
    second.y=loan.y;
    second._litT=Infinity;
  });
  await page.waitForTimeout(500);
  await snap('02-red');
  await page.evaluate(()=>{__atc.input.dragX-=355});
  await wait(()=>!views.rear);
  const side=await snap('03-side');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(()=>views.passes),side.passes);
  await page.evaluate(()=>{__atc.input.dragX+=355});
  await wait(()=>views.rear);
  await key('c');
  await wait(()=>!__atc.cam().cabin && !views.rear);
  await key('c');
  await wait(()=>__atc.cam().cabin && views.rear);
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.01);clock.overrideSky(.01);
  });
  await page.waitForTimeout(1700);
  await snap('04-night');
  await page.evaluate(()=>{__atc.settings.weather='rain'});
  await page.waitForTimeout(1600);
  await snap('05-wet');
  await page.evaluate(async()=>{
    const clock=await import('/js/worldclock.js');
    clock.overrideTod(.55);clock.overrideSky(.55);
    __atc.settings.weather='clear';
  });
  await page.waitForTimeout(1400);
  await passLeft();
  await key('e');
  await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
  for(const kind of ['fabia','roadster','picasso']){
    await page.evaluate(kind=>{
      check();
      const {game,vehicles,player}=__atc;
      const next=vehicles.add(kind,loan.x+({fabia:6,roadster:12,picasso:18})[kind],loan.z,loan.heading,0xad4721);
      next.y=loan.y;
      player.setInCar(next);
      game.car=next;
    },kind);
    await wait(kind=>__atc.player.driverAction?.car.kind===kind,kind);
    if(!await page.evaluate(()=>__atc.cam().cabin)) await key('c');
    await wait(()=>__atc.game.car.mesh.getObjectByName('Driver lens 0'));
    await page.waitForTimeout(750);
    const s=await snap(kind);
    assert.ok(s.rear && s.glass[1]<.6);
    await key('e');
    await wait(()=>!__atc.game.car && !__atc.player.inCar && !__atc.player.exiting && !__atc.player.doorAnim);
    assert.ok(await page.evaluate(()=>!views.rear && !__atc.cam().cabin));
  }
  await page.evaluate(()=>restoreDensity());
  await wait(()=>__atc.traffic.cars.size>0);
  await drive();
  assert.deepEqual(errors,[]);
} catch(e) {
  console.log(await page?.evaluate(()=>[window.__atc?.graphicsApi,document.getElementById('enter-label')?.textContent,
    window.__atc?.game?.car?.kind,window.__atc?.cam(),window.views]).catch(()=>null));
  throw e;
} finally {
  try { await browser?.close(); } finally { await server?.close(); }
}

// Repeatable lane change in the real renderer. This path is staged
// separately from the autonomous follower below.
async function passLeft() {
  await page.evaluate(()=>{ second.x=loan.x+18; second.z=loan.z-2.9; });
  for(const [x,z,name] of [[2.9,14,'right'],[0,11,'centre'],[-3.1,8,'left'],[-3.1,4,'alongside'],[-3.1,-8,'passed']]) {
    await page.evaluate(async([lateral,back])=>{
      check();
      const {x,z}=second;
      const dx=loan.x+back-x,dz=loan.z-lateral-z;
      const duration=1000*Math.max(.8,Math.hypot(dx,dz)/5);
      const start=performance.now();
      let u=0;
      while(u<1) {
        await new Promise(requestAnimationFrame);
        u=Math.min(1,(performance.now()-start)/duration);
        second.x=x+u*dx;
        second.z=z+u*u*(3-2*u)*dz;
        second.heading=loan.heading+Math.atan2(6*u*(1-u)*dz,Math.max(3,-dx));
        second.speed=-dx*1000/duration;
      }
    },[x,z]);
    await page.waitForTimeout(160);
    const s=await snap('pass-'+name);
    assert.ok(s.rear && Math.abs(s.behind[0]-x)<.25 && Math.abs(s.behind[1]-z)<.25);
  }
  await page.evaluate(()=>__atc.vehicles.remove(second));
}

async function drive() {
  // Place the two cars once. The normal AI steers the follower on the
  // actual road while the player coasts under the regular vehicle physics.
  const street=await page.evaluate(async()=>{
    check();
    const {game,player,traffic:t,vehicles}=__atc;
    const {pedalTrapped}=await import('/js/traffic.js');
    const roads=t.edges.filter(e=>!e.mw && !e.road.br && e.road.w>=6 && e.len>85 &&
      Math.hypot(e.mx-player.pos.x,e.mz-player.pos.z)<300 &&
      Math.hypot(e.b.x-e.a.x,e.b.z-e.a.z)>e.len*.998)
      .sort((a,b)=>b.len-a.len);
    let seed=5;
    while(pedalTrapped(seed,0)) seed++;
    for (const e of roads) {
      if(t.kerbOf?.(e.road)===-e.offSign) continue;
      const now=t.now(),startS=12;
      const p=t._fixed({key:'0,0/-9257',kind:'bmw',seed,t0:now,tEnd:now+120,vK:1,
        route:[{e,base:-startS,turnIn:0,turnOut:0}],startS,len:e.len-startS,stops:[],color:0xee2514});
      p.stops=null;
      t._nomTo(p,now);
      const pose=t._nomPose(p,now);
      if([...vehicles.cars].some(c=>Math.hypot(c.x-pose.x,c.z-pose.z)<7 ||
        Math.hypot(c.x-pose.x-22*pose.dx,c.z-pose.z-22*pose.dz)<7)) continue;
      t._attach(p,now,pose);
      const b=p.car;
      if(!b) continue;
      window.second=b;
      b.speed=p.body.speed=13;
      const car=vehicles.add('octavia',b.x+22*pose.dx,b.z+22*pose.dz,b.heading,0x236ab2);
      car.y=b.y; car.speed=6; car.ignition='running';
      game.car=car;
      player.setInCar(car);
      return [e.road.n,e.len,car.x,car.z,b.x,b.z];
    }
    throw Error('No straight with space for both cars: '+roads.length);
  });
  console.log('Drive',street);
  await wait(()=>__atc.player.driverAction?.car===__atc.game.car);
  if(!await page.evaluate(()=>__atc.cam().cabin)) await key('c');
  await wait(()=>views.rear);
  await page.waitForTimeout(300);
  const a=await snap('06-follow');
  await page.waitForTimeout(950);
  const b=await snap('07-approach');
  await page.waitForTimeout(950);
  await snap('08-close');
  assert.ok(a.behind?.[3] && a.speed>0 && a.behind[2]>0 && b.behind[1]<a.behind[1]);
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  await wait(yaw=>Math.abs(__atc.game.car.heading-yaw)>.14,b.pos[2],5000);
  await page.keyboard.up('d');
  await page.keyboard.up('w');
  const turn=await snap('09-turn');
  assert.ok(turn.rear && Math.abs(turn.pos[2]-b.pos[2])>.12);
}
